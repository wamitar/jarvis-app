import type { Board, Coverage, Job, RawJob, RefreshProgress, RefreshResult, Settings } from '../shared/types'
import { emptyResume } from '../shared/types'
import { FIELD_REQUIRED, loadProfile } from './profile'
import * as db from './db'
import { checkJob, isInternTitle, regionOf, setHideCanada, setRulesFromProfile, textProblem, ukAllowed, usAllowed } from './filter'
import { allBoards, fetchAll, fetchDetail, FETCHERS_FOR_TEST, setDiscoveredBoards } from './sources'
import { canonicalCompany, isBigEmployer } from './sources/simplify'
import { boardKey, discoverFromUrls, isGoneError, isStaffing, nameKey, updateStrikes, type Strikes } from './sources/discover'
import { classifyCompanies, loadCompanySizes } from './sources/company-size'
import { fetchLinkedInAlerts, MAX_ALERT_AGE_DAYS } from './mail/linkedin-alerts'
import { fetchJobAlertEmails } from './mail/job-alerts'
import { readStatusMails, type MailHighlight } from './mail/status'
import { resolvePending } from './sources/linkedin-resolve'
import { recheckOpenJobs } from './sources/recheck'
import * as gmail from './mail/gmail'
import { pool, withTimeout } from './sources/util'
import { aiFound, aiName } from './ai/claude'
import { scoreJobs } from './match'
import { BOARDS, US_DEFENSE } from './companies'
import { isStopping, checkStop } from './activity'

export async function scorePending(settings: Settings, progress: (p: RefreshProgress) => void): Promise<number> {
  const resume = db.kvGet('resume', emptyResume())
  if (!resume.name && !resume.experience.length && !resume.projects.length) throw new Error('Add your resume first, on the Resume page.')
  const pending: Job[] = db.unscoredJobs()
  if (!pending.length) return 0
  progress({ stage: 'Scoring', detail: `Asking ${aiName()} to score the matches`, done: 0, total: pending.length })
  return scoreJobs(pending, resume, loadProfile(), settings.scoreModel, (scored, done, total) => {
    for (const s of scored) db.setScore(s.id, s.score, s.reasons, s.missing)
    progress({ stage: 'Scoring', detail: `Asking ${aiName()} to score the matches`, done, total })
  })
}

const MAX_NEW_BOARDS = 40
const MAX_DISCOVERED = 150
const DROPPED_FOR = 60 * 86400_000

/**
 * Discovery of employer boards, read in full from the next refresh on: employers the SimplifyJobs list showed a posting
 * for, and employers behind the links the app already holds (LinkedIn jobs resolved to the employer's site, stored jobs'
 * apply links; only for employers with no curated board). A discovered board that is gone (404/410) on 3 refreshes
 * spanning 3 days is dropped and not rediscovered for 60 days. At most 150 are kept (the oldest). Everything read from
 * a board still goes through the normal filters.
 */
function discoverAndPrune(jobs: RawJob[], errors: string[], have: Board[], settings: Settings, startedAt: number, workdayReadAt: Record<string, number>): void {
  const stored = db.kvGet<Board[]>('discoveredBoards', [])
  const rawFails = db.kvGet<Record<string, unknown>>('discoveredFails', {})
  const fails: Record<string, Strikes> = {}
  for (const [k, v] of Object.entries(rawFails)) if (v && typeof v === 'object') fails[k] = v as Strikes
  const dropped = db.kvGet<Record<string, number>>('discoveredDropped', {})
  const today = new Date().toISOString().slice(0, 10)
  const perCompany = new Map<string, number>()
  for (const b of have) perCompany.set(b.company, (perCompany.get(b.company) || 0) + 1)
  // Errors read "<company>: <message>"; match the known company name, longest first, since names may contain ": ".
  const names = [...perCompany.keys()].sort((x, y) => y.length - x.length)
  const failed = new Map<string, string[]>()
  for (const e of errors) { const n = names.find(c => e.startsWith(`${c}: `)); if (n) failed.set(n, [...(failed.get(n) || []), e.slice(n.length + 2)]) }
  const stopping = isStopping()
  const keep: Board[] = []
  for (const b of stored) {
    const k = boardKey(b)
    let outcome: 'gone' | 'ok' | 'skip' = 'skip'
    // Errors are reported by company, so only a company with just this one board can be judged.
    if (!stopping && perCompany.get(b.company) === 1) {
      const errs = failed.get(b.company) || []
      if (errs.some(isGoneError)) outcome = 'gone'
      else if (!errs.length && (b.ats !== 'workday' || (workdayReadAt[`${b.ats}:${b.id}`] || 0) >= startedAt)) outcome = 'ok'
    }
    const r = updateStrikes(fails[k], outcome, today)
    if (r.strikes) fails[k] = r.strikes; else delete fails[k]
    if (r.drop) { dropped[k] = Date.now(); delete fails[k]; continue }
    keep.push(b)
  }
  for (const k of Object.keys(dropped)) if (Date.now() - dropped[k] > DROPPED_FOR) delete dropped[k]

  const curated = new Set([...BOARDS, ...settings.customBoards].map(b => nameKey(b.company)))
  const candidates: { url: string; company: string }[] = jobs.map(j => ({ url: j.url, company: j.company }))
  try {
    const all = db.listJobs()
    const company = new Map(all.map(j => [j.id, j.company]))
    const own: { url: string; company: string }[] = []
    for (const [id, r] of Object.entries(db.kvGet<Record<string, { url: string | null }>>('linkedinEmployer', {})))
      if (r?.url && company.get(id)) own.push({ url: r.url, company: company.get(id)! })
    for (const j of all) if (j.applyUrl) own.push({ url: j.applyUrl, company: j.company })
    candidates.push(...own.filter(c => !curated.has(nameKey(c.company))))
  } catch { /* discovery from stored jobs is optional */ }

  const room = Math.max(0, Math.min(MAX_NEW_BOARDS, MAX_DISCOVERED - keep.length))
  // Only systems the app can read; new ones are picked up as their readers are added.
  const usable = candidates.filter(c => c.company && c.company !== '?' && !isStaffing(c.company))
  const found = room ? discoverFromUrls(usable, [...have, ...Object.keys(dropped).map(k => { const i = k.indexOf(':'); return { ats: k.slice(0, i), id: k.slice(i + 1) } as Board })])
    .filter(b => b.ats in FETCHERS_FOR_TEST).slice(0, room)
    .map(b => ({ ...b, big: isBigEmployer(b.company) })) : []
  db.kvSet('discoveredFails', fails)
  db.kvSet('discoveredDropped', dropped)
  if (found.length || keep.length !== stored.length) db.kvSet('discoveredBoards', [...keep, ...found])
}

export async function refreshJobs(settings: Settings, progress: (p: RefreshProgress) => void, recheckRejected = false): Promise<RefreshResult> {
  const result: RefreshResult = { fetched: 0, passed: 0, added: 0, scored: 0, removed: 0, closed: 0, errors: [] }
  const profile = loadProfile()
  // The search follows the field, so it is never guessed: no field, no refresh.
  if (!profile.field) throw new Error(FIELD_REQUIRED)
  setRulesFromProfile(profile)
  setHideCanada(!!settings.hideCanada)   // new jobs in Canada are not added while the option is on (stored ones are only hidden in the list)
  loadCompanySizes()
  // A discovered board is large when the app now counts its employer as large (KNOWN, curated, or judged by the AI).
  setDiscoveredBoards(db.kvGet<Board[]>('discoveredBoards', []).map(b => ({ ...b, big: b.big || isBigEmployer(b.company) })))
  const startedAt = Date.now()
  const workdayReadAt = db.kvGet<Record<string, number>>('workdayReadAt', {})
  const { jobs, errors, skipped } = await fetchAll(settings, (done, total, label) => progress({ stage: 'Fetching', detail: label, done, total }), workdayReadAt)
  db.kvSet('workdayReadAt', workdayReadAt)
  try { discoverAndPrune(jobs, errors, allBoards(settings), settings, startedAt, workdayReadAt) } catch (e) { console.error('board discovery failed', e) }
  let commitLinkedIn: (() => void) | null = null
  // LinkedIn job alerts the user receives by email (read-only Gmail). LinkedIn itself is never opened.
  if (settings.useLinkedInAlerts !== false && gmail.connected()) {
    progress({ stage: 'Fetching', detail: 'LinkedIn job alerts (Gmail)', done: 0, total: 1 })
    try {
      // Once (until it completes): every alert mail there is. After that: since the last read, with a day of overlap.
      // Message ids already read are remembered, so overlapping or resumed reads do not fetch them again.
      const backfill = !db.kvGet<boolean>('linkedinBackfill', false)
      const since = db.kvGet<string | null>('linkedinAlertsRead', null)
      const startedAt = new Date().toISOString()
      const seenList = db.kvGet<string[]>('linkedinSeenMsgs', [])
      const r = await withTimeout(fetchLinkedInAlerts([...jobs, ...db.listJobs()], backfill || !since ? null : Date.parse(since) - 86400_000, {
        seen: new Set(seenList), stop: isStopping, budgetMs: backfill ? 600_000 : 180_000,
        progress: (d, n) => progress({ stage: 'Fetching', detail: `LinkedIn job alerts (Gmail) ${d}/${n}`, done: d, total: n })
      }), (backfill ? 600_000 : 180_000) + 60_000, 'LinkedIn alerts')
      // Alert jobs at companies missing from the hand-made employer list: the AI judges once whether each is a large
      // employer or a larger hardware startup (cached 90 days), before the filter runs. Jobs whose company could not be
      // judged (no AI, failed batch) wait in 'linkedinUnjudged' and are retried next refresh.
      const queued = db.kvGet<RawJob[]>('linkedinUnjudged', [])
      const have = new Set(r.jobs.map(j => j.id))
      const all = [...r.jobs, ...queued.filter(j => !have.has(j.id))]
      let failed = new Set<string>()
      if (aiFound()) {
        try {
          const c = await classifyCompanies([...new Set(all.filter(j => !j.big).map(j => j.company))], settings.scoreModel)
          failed = new Set(c.failed.map(n => n.toLowerCase()))
        } catch (e) {
          if (isStopping()) throw e
          errors.push(`LinkedIn employers: ${(e as Error).message.slice(0, 160)}`)
          failed = new Set(all.map(j => canonicalCompany(j.company).toLowerCase()))
        }
        for (const j of all) j.big = isBigEmployer(j.company)
      } else failed = new Set(all.map(j => canonicalCompany(j.company).toLowerCase()))
      const unjudged = all.filter(j => !j.big && failed.has(canonicalCompany(j.company).toLowerCase()))
      const unjudgedIds = new Set(unjudged.map(j => j.id))
      jobs.push(...all.filter(j => !unjudgedIds.has(j.id)))
      if (r.capped) errors.push('LinkedIn alerts: more than 3000 alert emails; the oldest were not read')
      // Committed only after the jobs below were inserted, so a stop or crash in between loses nothing.
      commitLinkedIn = () => {
        db.kvSet('linkedinSeenMsgs', [...seenList, ...r.processed].slice(-20000))
        db.kvSet('linkedinUnjudged', unjudged.slice(-2000))
        // A read that ran out of time keeps what it found and carries on from there next refresh.
        if (r.complete) { db.kvSet('linkedinAlertsRead', startedAt); if (backfill) db.kvSet('linkedinBackfill', true) }
        else errors.push(`LinkedIn alerts: read ${r.mails} mails so far, the rest is read next refresh`)
      }
    } catch (e) { errors.push(`LinkedIn alerts: ${(e as Error).message}`) }
  }
  // Other job alert emails (SuccessFactors jobs2web, Phenom, Glassdoor, Indeed) and application status emails: same
  // safeguards as the LinkedIn step (time cap, max age, remembered message ids, errors listed, never fatal).
  let commitJobAlerts: (() => void) | null = null
  if (settings.useLinkedInAlerts !== false && gmail.connected()) {
    progress({ stage: 'Fetching', detail: 'Job alert emails (Gmail)', done: 0, total: 1 })
    try {
      const since = db.kvGet<string | null>('jobAlertsRead', null)
      const startedAt = new Date().toISOString()
      const seenList = db.kvGet<string[]>('jobAlertSeenMsgs', [])
      const r = await withTimeout(fetchJobAlertEmails([...jobs, ...db.listJobs()], since ? Date.parse(since) - 86400_000 : null, {
        seen: new Set(seenList), stop: isStopping, budgetMs: 180_000,
        progress: (d, n) => progress({ stage: 'Fetching', detail: `Job alert emails (Gmail) ${d}/${n}`, done: d, total: n })
      }), 240_000, 'Job alert emails')
      jobs.push(...r.jobs)
      if (r.capped) errors.push('Job alert emails: more than 1500 alert emails; the oldest were not read')
      commitJobAlerts = () => {
        db.kvSet('jobAlertSeenMsgs', [...seenList, ...r.processed].slice(-20000))
        if (r.complete) db.kvSet('jobAlertsRead', startedAt)
        else errors.push(`Job alert emails: read ${r.mails} mails so far, the rest is read next refresh`)
      }
    } catch (e) { errors.push(`Job alert emails: ${(e as Error).message}`) }
  }
  result.fetched = jobs.length
  result.errors = errors

  // Postings read and turned down in the last two weeks are not read again (most of a refresh's time otherwise),
  // unless the user asked to recheck them (Jobs › Recheck filtered-out jobs, after changing what they want).
  const REREAD_AFTER = 14 * 86400_000
  const now = Date.now()
  const rejected = Object.fromEntries(Object.entries(recheckRejected ? {} : db.kvGet<Record<string, number>>('rejectedPostings', {})).filter(([, at]) => now - at < REREAD_AFTER))
  const fresh = jobs.filter(j => !rejected[j.id] && !db.hasJob(j))
  const direct: { j: RawJob; region: Job['region'] }[] = []
  const needDetail: RawJob[] = []
  for (const j of fresh) {
    const v = checkJob(j)
    if (!v.keep) continue
    if (v.needBody) needDetail.push(j); else direct.push({ j, region: v.region })
  }
  let done = 0
  await pool(needDetail, 4, async j => {
    if (isStopping()) return
    try {
      const d = await withTimeout(fetchDetail(j), 30_000, 'reading the posting')
      const full: RawJob = { ...j, description: d.description, location: d.location || j.location }
      const v = checkJob(full)
      // After the detail fetch there is nothing more to learn, so a still-vague location at a large employer is accepted.
      // A lesser-known employer whose location is still vague cannot be placed in one of the four US areas, so it is dropped.
      const stillVague = regionOf(full.location) === 'unknown'
      if (v.keep && full.description && !(stillVague && !usAllowed(full.company, full.location))) direct.push({ j: full, region: stillVague ? 'usa' : v.region })
      else rejected[j.id] = now
    } catch (e) { if (result.errors.length < 30) result.errors.push(`${j.company} posting: ${(e as Error).message}`) }
    progress({ stage: 'Reading postings', detail: j.company, done: ++done, total: needDetail.length })
  })
  db.kvSet('rejectedPostings', rejected)
  checkStop()
  result.passed = direct.length
  for (const { j, region } of direct) if (db.insertJob(j, region)) result.added++
  commitLinkedIn?.()
  commitJobAlerts?.()
  // Application status emails: confirmations mark the matching stored job Applied; interview, assessment, offer, recruiter
  // and "position closed" mails are kept in 'mailHighlights' for the UI. Rejections are read by rejections.ts.
  if (gmail.connected()) {
    try {
      const since = db.kvGet<string | null>('statusMailsRead', null)
      const startedAt = new Date().toISOString()
      const seenList = db.kvGet<string[]>('statusSeenMsgs', [])
      const r = await withTimeout(readStatusMails(db.listJobs(), since ? Date.parse(since) - 86400_000 : null, { seen: new Set(seenList), stop: isStopping, budgetMs: 120_000 }), 180_000, 'Status emails')
      for (const a of r.applied) {
        const j = db.getJob(a.jobId)
        if (!j || !['new', 'saved', 'tailored'].includes(j.status)) continue
        db.updateJob(a.jobId, { status: 'applied', notes: j.notes ? `${j.notes}\n${a.note}` : a.note })
      }
      if (r.highlights.length) {
        const have = db.kvGet<MailHighlight[]>('mailHighlights', [])
        const ids = new Set(have.map(h => h.id))
        db.kvSet('mailHighlights', [...r.highlights.filter(h => !ids.has(h.id)), ...have].sort((x, y) => y.at.localeCompare(x.at)).slice(0, 200))
      }
      db.kvSet('statusSeenMsgs', [...seenList, ...r.processed].slice(-20000))
      if (r.complete) db.kvSet('statusMailsRead', startedAt)
      else result.errors.push(`Status emails: read ${r.mails} mails so far, the rest is read next refresh`)
    } catch (e) { result.errors.push(`Status emails: ${(e as Error).message}`) }
  }

  // LinkedIn-alert jobs: found on the employer's own site (the AI searches the web), so they carry the full posting
  // and can be auto-applied there. At most 40 per refresh; a miss is tried again after three days.
  if (settings.useLinkedInAlerts !== false && aiFound()) {
    try {
      await resolvePending(40, (d, n) => progress({ stage: 'Fetching', detail: 'LinkedIn jobs on employer sites', done: d, total: n }), isStopping)
    } catch (e) { result.errors.push(`LinkedIn jobs on employer sites: ${(e as Error).message.slice(0, 160)}`) }
  }

  // Closed postings leave the list: LinkedIn alerts too old to still be open, and stored jobs whose posting now says closed.
  result.closed = db.hideStaleLinkedIn(new Date(Date.now() - MAX_ALERT_AGE_DAYS * 86400_000).toISOString())
  try {
    result.closed += await recheckOpenJobs(80, isStopping, (d, n) => progress({ stage: 'Fetching', detail: 'Checking saved jobs are still open', done: d, total: n }))
  } catch (e) { result.errors.push(`Checking jobs are still open: ${(e as Error).message.slice(0, 160)}`) }

  result.removed = db.pruneJobs(r => (r.region !== 'usa' || (usAllowed(r.company, r.location) && !US_DEFENSE.has(r.company))) && (r.region !== 'uk' || ukAllowed(r.company)) && !(r.description && textProblem(r.title, r.description, r.region, r.company)))

  // Per-company record of this run, so the user can see a company was searched even when nothing matched.
  const stored = db.countByCompany()
  const cov = new Map<string, Coverage>(allBoards(settings).map(b => [b.company, { company: b.company, read: 0, interns: 0, matched: stored[b.company] || 0 }]))
  for (const j of jobs) { const c = cov.get(j.company); if (c) { c.read++; if (isInternTitle(j.title)) c.interns++ } }
  for (const e of errors) { const c = cov.get(e.split(': ')[0]); if (c) c.error = e.slice(e.indexOf(': ') + 2) }
  for (const s of skipped) { const c = cov.get(s.company); if (c && !c.read) { c.skipped = s.note; c.lastRead = (c.lastRead || 0) + s.lastRead } }
  db.kvSet('coverage', [...cov.values()])
  db.kvSet('lastRefresh', new Date().toISOString())
  return result
}
