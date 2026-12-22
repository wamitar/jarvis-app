import { useEffect, useState } from 'react'
import type { AppState, MailHighlightItem, RejectionCheck, ScheduledRun } from '../../../shared/api'
import type { Activity, AutoApplyResult, Job, JobStatus, LiveJob, LiveRun } from '../../../shared/types'
import { ai } from '../ai'
import { errText } from '../App'
import { AnswerQuestions } from '../components/AnswerQuestions'
import { GuessNotes } from '../components/GuessNotes'
import { Menu, MenuItem } from '../components/Menu'
import { Section, More } from '../components/Section'
import { FLAG_TAG_LABEL, flagTag } from '../../../shared/flags'
import { NEEDS_YOU, STATUS_LABEL } from '../labels'

type Tab = 'needs' | 'progress' | 'history'
const TAB_KEY = 'applicationsTab'
const TABS: [Tab, string][] = [['needs', NEEDS_YOU], ['progress', 'In progress'], ['history', 'History']]
const readTab = (): Tab => { try { const t = localStorage.getItem(TAB_KEY); if (t === 'needs' || t === 'progress' || t === 'history') return t } catch { /* ignore */ } return 'needs' }
let tabListener: ((t: Tab) => void) | null = null
/** Choose which tab the Applications page shows (works before the page is open, too). */
export function setApplicationsTab(t: Tab): void {
  try { localStorage.setItem(TAB_KEY, t) } catch { /* ignore */ }
  tabListener?.(t)
}

const STATE: Record<LiveJob['state'], [string, string]> = {
  waiting: ['Waiting', ''], tailoring: ['Tailoring resume', 'accent'], working: ['Filling the application', 'accent'],
  applied: ['Submitted', 'good'], flagged: [NEEDS_YOU, 'flag'], dryrun: ['Dry run', ''], skipped: ['Not reached', '']
}
const when = (iso?: string): string => {
  if (!iso) return ''
  const d = new Date(iso), mins = Math.round((Date.now() - d.getTime()) / 60_000)
  if (mins < 1) return 'just now'
  if (mins < 60) return `${mins} min ago`
  if (mins < 24 * 60) return `${Math.round(mins / 60)} h ago`
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}
const took = (j: LiveJob): string => {
  if (!j.startedAt) return ''
  const s = Math.round(((j.endedAt ? new Date(j.endedAt).getTime() : Date.now()) - new Date(j.startedAt).getTime()) / 1000)
  return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60} s`
}
const day = (iso: string): string => { const d = new Date(iso); return isNaN(d.getTime()) ? '' : d.toLocaleDateString() }
const isCaptcha = (r?: AutoApplyResult): boolean => r?.outcome === 'flagged' && /^robot check\b/i.test(r.reason) // every robot-check / CAPTCHA flag starts this way

const MAIL_LABEL: Record<MailHighlightItem['kind'], string> = { offer: 'Offer', interview: 'Interview', assessment: 'Assessment', recruiter: 'Recruiter', closed: 'Position closed' }
const MAIL_RANK: Record<MailHighlightItem['kind'], number> = { offer: 0, interview: 1, assessment: 2, recruiter: 3, closed: 4 }
const MAIL_PILL: Record<MailHighlightItem['kind'], string> = { offer: 'good', interview: 'accent', assessment: 'accent', recruiter: '', closed: '' }

const ORDER: JobStatus[] = ['offer', 'interview', 'applied', 'tailored', 'saved', 'rejected']
const DONE: JobStatus[] = ['applied', 'interview', 'offer', 'rejected']

// Canadian provinces and territories for the History filter: code, name, and how a location names it
// ("Calgary, AB", "Surrey, British Columbia, Canada", or a big city alone, as "CAN - Ottawa, Canada" does).
const PROVINCES: [string, string, RegExp][] = [
  ['ON', 'Ontario', /,\s*ON\b|\bontario\b|\b(toronto|ottawa|mississauga|waterloo|kitchener|hamilton|brampton|markham)\b/i],
  ['QC', 'Quebec', /,\s*QC\b|\bqu[eé]bec\b|\b(montr[eé]al|laval|longueuil|gatineau|sherbrooke)\b/i],
  ['BC', 'British Columbia', /,\s*BC\b|\bbritish columbia\b|\b(vancouver|burnaby|surrey|richmond, bc|victoria, bc|kelowna)\b/i],
  ['AB', 'Alberta', /,\s*AB\b|\balberta\b|\b(calgary|edmonton|fort mcmurray|red deer)\b/i],
  ['MB', 'Manitoba', /,\s*MB\b|\bmanitoba\b|\bwinnipeg\b/i],
  ['SK', 'Saskatchewan', /,\s*SK\b|\bsaskatchewan\b|\b(saskatoon|regina)\b/i],
  ['NS', 'Nova Scotia', /,\s*NS\b|\bnova scotia\b|\bhalifax\b/i],
  ['NB', 'New Brunswick', /,\s*NB\b|\bnew brunswick\b|\b(moncton|fredericton|saint john)\b/i],
  ['NL', 'Newfoundland and Labrador', /,\s*NL\b|\bnewfoundland\b|\bst\.? john's\b/i],
  ['PE', 'Prince Edward Island', /,\s*PE\b|\bprince edward island\b|\bcharlottetown\b/i],
  ['YT', 'Yukon', /,\s*YT\b|\byukon\b|\bwhitehorse\b/i],
  ['NT', 'Northwest Territories', /,\s*NT\b|\bnorthwest territories\b|\byellowknife\b/i],
  ['NU', 'Nunavut', /,\s*NU\b|\bnunavut\b|\biqaluit\b/i]
]

/** The History filter's name for a place value, e.g. 'Alberta', 'All of Canada'. */
function placeLabel(place: string): string {
  if (place === 'canada') return 'All of Canada'
  if (place === 'outside') return 'Outside Canada'
  if (place === '?') return 'Canada, province not stated'
  return PROVINCES.find(([code]) => code === place)?.[1] || place
}

/** A Canadian job's province code (the first place named, for postings listing several), '?' when the location does not say, null outside Canada. */
function provinceOf(j: Job): string | null {
  if (j.region !== 'ontario' && j.region !== 'canada') return null
  if (j.region === 'ontario') return 'ON'
  let best: [number, string] | null = null
  for (const [code, , re] of PROVINCES) {
    const at = j.location.search(re)
    if (at >= 0 && (!best || at < best[0])) best = [at, code]
  }
  return best ? best[1] : '?'
}

// Kept outside the component so a running rejection check and its result survive leaving the page and coming back.
let running = false
let lastResult: RejectionCheck | null = null
let lastMsg: { text: string; stopped: boolean } | null = null

export function ApplicationsPage({ state, jobs, activity, reload, openJob, gmailEmail, autoApply }: { state: AppState; jobs: Job[]; activity: Activity; reload: () => Promise<void>; openJob: (id: string) => void; gmailEmail: string; autoApply: Record<string, AutoApplyResult> }) {
  const [tab, setTabState] = useState<Tab>(readTab)
  const setTab = (t: Tab): void => { try { localStorage.setItem(TAB_KEY, t) } catch { /* ignore */ } setTabState(t) }
  useEffect(() => { tabListener = setTabState; return () => { if (tabListener === setTabState) tabListener = null } }, [])

  const [run, setRun] = useState<LiveRun | null>(null)
  const [auto, setAuto] = useState<Record<string, AutoApplyResult>>(autoApply || state.autoApply || {})
  const [skipping, setSkipping] = useState('')
  const [sched, setSched] = useState<ScheduledRun | null>(null)
  const [, tick] = useState(0)
  const [mail, setMail] = useState<MailHighlightItem[]>([])
  useEffect(() => { window.api.getMailHighlights().then(setMail).catch(() => setMail([])) }, [state.lastRefresh])
  const dismissMail = (id: string): void => { setMail(m => m.filter(x => x.id !== id)); void window.api.dismissMailHighlight(id) }
  const mailRows = mail.filter(m => Date.now() - new Date(m.at).getTime() < 30 * 24 * 3600_000)
    .sort((a, b) => MAIL_RANK[a.kind] - MAIL_RANK[b.kind] || b.at.localeCompare(a.at))
  useEffect(() => {
    window.api.getLiveRun().then(r => { setRun(r); if (r?.running) setTab('progress') })
    const a = window.api.onLiveRun(setRun)
    const b = window.api.onAutoApply(r => setAuto(x => ({ ...x, [r.jobId]: r })))
    window.api.getScheduledRun().then(setSched)
    const c = window.api.onScheduledRun(r => { setSched(r); void reload() })
    const t = setInterval(() => tick(n => n + 1), 5000)   // keeps "x min ago" and timers fresh
    return () => { a(); b(); c(); clearInterval(t) }
  }, [])
  useEffect(() => { setAuto(autoApply || {}) }, [autoApply])

  // Rejection check (History tab menu)
  const [checking, setChecking] = useState(running)
  const [result, setResultState] = useState<RejectionCheck | null>(lastResult)
  const [msg, setMsgState] = useState<{ text: string; stopped: boolean } | null>(lastMsg)
  const [showUnmatched, setShowUnmatched] = useState(false)
  const setResult = (r: RejectionCheck | null): void => { lastResult = r; setResultState(r) }
  const setMsg = (m: { text: string; stopped: boolean } | null): void => { lastMsg = m; setMsgState(m) }
  const check = async (): Promise<void> => {
    running = true; setChecking(true); setResult(null); setMsg(null); setShowUnmatched(false)
    try { const r = await window.api.checkRejections(); lastResult = r; setResultState(r) } catch (e) { const t = errText(e); const m = { text: t, stopped: /^stopped\.?$/i.test(t.trim()) }; lastMsg = m; setMsgState(m) }
    finally { running = false; setChecking(false); await reload() }
  }
  // Coming back while a check is still running: the main process hands out the same run, so wait on it again.
  useEffect(() => { if (running) void check() }, [])
  const [exporting, setExporting] = useState(false)
  const [place, setPlace] = useState('all')   // History filter: all, canada, outside, or a province code ('?' = Canada, province unclear)
  const exportXlsx = async (): Promise<void> => {
    setExporting(true)
    // Exactly the jobs the History filter shows; the file name says which filter.
    const label = place === 'all' ? '' : placeLabel(place)
    try { const r = await window.api.exportTracker(rows.map(j => j.id), label); if (r) setMsg({ text: `Exported ${r.rows} ${r.rows === 1 ? 'job' : 'jobs'}${label ? ` (${label})` : ''} to ${r.path}`, stopped: true }) }
    catch (e) { setMsg({ text: errText(e), stopped: false }) } finally { setExporting(false) }
  }
  const summary = (r: RejectionCheck): string => {
    if (!r.rejections) return `Read ${r.searched} emails (${r.newEmails} new). No new rejection emails.`
    const parts = [`${r.marked.length} ${r.marked.length === 1 ? 'job' : 'jobs'} marked Rejected`]
    if (r.alreadyRejected) parts.push(`${r.alreadyRejected} already rejected`)
    if (r.unmatched.length) parts.push(`${r.unmatched.length} not matched to a job`)
    return `Read ${r.searched} emails (${r.newEmails} new): ${r.rejections} ${r.rejections === 1 ? 'rejection' : 'rejections'} — ${parts.join(', ')}.`
  }

  const byId = new Map(jobs.map(j => [j.id, j]))
  const applied = jobs.filter(j => DONE.includes(j.status))
    .sort((a, b) => (b.appliedAt || auto[b.id]?.at || '').localeCompare(a.appliedAt || auto[a.id]?.at || ''))
  const weekAgo = Date.now() - 7 * 24 * 3600_000
  const thisWeek = applied.filter(j => new Date(j.appliedAt || auto[j.id]?.at || 0).getTime() > weekAgo).length
  const byApp = applied.filter(j => auto[j.id]?.outcome === 'applied').length
  const captchaJob = (id: string): boolean => { const j = byId.get(id); return !!j && (j.status === 'saved' || j.status === 'tailored') && isCaptcha(auto[id]) }
  const needs = Object.values(auto).filter(r => r.outcome !== 'applied' && byId.has(r.jobId) && ![...DONE, 'hidden'].includes(byId.get(r.jobId)!.status))
    .sort((a, b) => (captchaJob(b.jobId) ? 1 : 0) - (captchaJob(a.jobId) ? 1 : 0) || b.at.localeCompare(a.at))   // CAPTCHA ones first
  const captchaCount = needs.filter(r => captchaJob(r.jobId)).length
  const current = run?.running ? run.jobs.find(j => j.state === 'tailoring' || j.state === 'working') : undefined
  const doneCount = run ? run.jobs.filter(j => !['waiting', 'tailoring', 'working'].includes(j.state)).length : 0
  const dropFlag = (id: string): void => setAuto(a => { const n = { ...a }; delete n[id]; return n })
  const clear = async (id: string): Promise<void> => { await window.api.clearAutoApplyFlag(id); dropFlag(id); await reload() }
  const clearAll = async (): Promise<void> => {
    if (!window.confirm(`Clear all ${needs.length} ${needs.length === 1 ? 'mark' : 'marks'}? Auto-apply will try these jobs again.`)) return
    await window.api.clearAllAutoApplyFlags(); setAuto(a => Object.fromEntries(Object.entries(a).filter(([, r]) => r.outcome === 'applied'))); await reload()
  }
  const tasks = activity.tasks.filter(t => !/^Waiting for (Claude|Codex)$/.test(t))
  const count = (s: JobStatus): number => jobs.filter(j => j.status === s).length
  const tracked = jobs.filter(j => ORDER.includes(j.status)).sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status) || (b.appliedAt || '').localeCompare(a.appliedAt || ''))
  const unclear = tracked.some(j => provinceOf(j) === '?')
  const inPlace = (code: string): number => tracked.filter(j => provinceOf(j) === code).length
  const rows = tracked.filter(j => {
    if (place === 'all') return true
    const p = provinceOf(j)
    return place === 'canada' ? p !== null : place === 'outside' ? p === null : p === place
  })
  const set = async (id: string, status: JobStatus): Promise<void> => { await window.api.updateJob(id, { status }); await reload() }

  return (
    <div className="page">
      <div className="head"><div><h1>Applications</h1>
        <p className="num">{count('applied')} applied · {count('interview')} interviewing · {count('offer')} offers · {count('tailored')} tailored · {needs.length} {NEEDS_YOU.toLowerCase()}{captchaCount > 0 && <span style={{ color: 'var(--bad)' }}> · {captchaCount} stopped by a CAPTCHA</span>}</p></div></div>

      <div className="tiles">
        <div className="tile"><b className="num">{applied.length}</b><span>Applied in total</span></div>
        <div className="tile"><b className="num">{byApp}</b><span>Submitted by the app</span></div>
        <div className="tile"><b className="num">{thisWeek}</b><span>Applied in the last 7 days</span></div>
        <div className={'tile' + (needs.length ? ' warn' : '')}><b className="num">{needs.length}</b><span>{NEEDS_YOU}</span></div>
      </div>

      {msg && <div className={'banner ' + (msg.stopped ? 'info' : 'bad')}><span>{msg.text}</span><button className="btn ghost sm" onClick={() => setMsg(null)}>Dismiss</button></div>}
      {result && <div className="banner good block">
        <div style={{ display: 'flex', gap: 12, justifyContent: 'space-between', alignItems: 'center' }}><span>{summary(result)}</span><button className="btn ghost sm" onClick={() => setResult(null)}>Dismiss</button></div>
        {result.marked.length > 0 && <><b className="small">Marked Rejected</b><ul className="plain small">{result.marked.map(m => (
          <li key={m.jobId}>{m.company} — <a onClick={() => openJob(m.jobId)}>{m.title}</a><div className="small">{m.subject} · {day(m.at)} · was {STATUS_LABEL[m.previous]}</div></li>
        ))}</ul></>}
        {result.unmatched.length > 0 && <div><button className="btn ghost sm" onClick={() => setShowUnmatched(v => !v)}>{showUnmatched ? 'Hide' : 'Show'} {result.unmatched.length} not matched to a job</button>
          {showUnmatched && <ul className="plain small">{result.unmatched.map((u, i) => (
            <li key={i}>{u.company || u.from} — {u.subject} · {day(u.at)}<div className="small">{u.why}</div></li>
          ))}</ul>}</div>}
        <p className="small">Emails already checked are remembered, so next time only new mail is read.</p>
      </div>}
      {mailRows.length > 0 && <Section title="From your email" hint="Status emails found in your Gmail.">
        <div className="runlist">{mailRows.map(m => (
          <div key={m.id} className="runrow">
            <span className={'pill ' + MAIL_PILL[m.kind]}>{MAIL_LABEL[m.kind]}</span>
            <div style={{ minWidth: 0 }}>
              <div className="ellipsis"><b>{m.company || m.from}</b>{m.company ? ` · ${m.from}` : ''}</div>
              <div className="muted small ellipsis">{m.subject} · {when(m.at)}</div>
            </div>
            <span className="rowx">
              {m.jobId && byId.has(m.jobId) && <button className="btn sm" onClick={() => openJob(m.jobId!)}>Open job</button>}
              <button className="btn ghost sm" onClick={() => dismissMail(m.id)}>Dismiss</button>
            </span>
          </div>))}</div>
      </Section>}
      <div className="tabs" role="tablist">
        {TABS.map(([id, label]) => <button key={id} role="tab" aria-selected={tab === id} className={'tab' + (tab === id ? ' active' : '')} onClick={() => setTab(id)}>{label}{id === 'needs' && needs.length > 0 ? ` (${needs.length})` : ''}</button>)}
      </div>

      {tab === 'needs' && (
        <Section title={NEEDS_YOU} hint="Finish these yourself, or fix the cause and clear them to retry."
          actions={needs.length > 0 && <button className="btn ghost sm" onClick={clearAll} title="Remove every mark so auto-apply tries these jobs again">Clear all</button>}>
          {!needs.length ? <p className="muted">Nothing waiting for you.</p> : <div className="runlist">{needs.map(r => { const j = byId.get(r.jobId)!; const cap = captchaJob(r.jobId); return (
            <div key={r.jobId} className="runrow">
              {cap ? <span className="pill flag" title={`${r.reason} · ${day(r.at)}`}>CAPTCHA: apply yourself</span>
                : <span className={'pill ' + (r.outcome === 'dryrun' ? '' : 'flag')}>{r.outcome === 'dryrun' ? 'Dry run' : flagTag(r) === 'other' ? NEEDS_YOU : FLAG_TAG_LABEL[flagTag(r)]}</span>}
              <div style={{ minWidth: 0 }}>
                <div className="ellipsis"><b>{j.company}</b> · <a onClick={() => openJob(j.id)}>{j.title}</a></div>
                <div className="muted small">{r.reason}{r.page && r.page !== 'Starting' ? ` (on ${r.page})` : ''} · {when(r.at)}</div>
                <GuessNotes notes={r.notes} />
                {r.questions && r.questions.length > 0 && <AnswerQuestions key={r.questions.join('|')} jobId={r.jobId} questions={r.questions} onSaved={async () => { dropFlag(r.jobId); await reload() }} />}
              </div>
              <span className="rowx">
                {cap && <button className="btn sm" onClick={() => void window.api.openExternal(j.applyUrl || j.url)}>Open application</button>}
                {r.shot && <button className="btn sm" onClick={() => window.api.showAutoApplyShot(r.jobId)}>Screenshot</button>}
                <button className="btn ghost sm" onClick={() => clear(r.jobId)} title="Remove the mark so auto-apply tries this job again">Clear</button>
              </span>
            </div>) })}</div>}
        </Section>
      )}

      {tab === 'progress' && (<>
        <Section title="Right now" hint="What the app is doing at this moment.">
          {current ? (<>
            <div className="now">
              <span className="lamp on" />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div><b>{current.company}</b> · <a onClick={() => openJob(current.jobId)}>{current.title}</a></div>
                <div className="muted small">Job {doneCount + 1} of {run!.jobs.length} · {current.state === 'tailoring' ? `${ai()} is tailoring the resume` : current.page || 'Opening the application'} · {took(current)}</div>
              </div>
              <span className="rowx"><button className="btn sm" disabled={skipping === current.jobId} onClick={() => { setSkipping(current.jobId); window.api.skipAutoApply(current.jobId).catch(() => setSkipping('')) }}>Skip</button></span>
            </div>
            {current.steps.length > 0 && <ol className="steps">{current.steps.slice(-8).map((s, i) => <li key={i}>{s}</li>)}</ol>}
          </>) : activity.working ? (
            <div className="now"><span className="lamp on" /><div>{tasks[tasks.length - 1] || 'Working'}{activity.tasks.some(t => /^Waiting for/.test(t)) ? ` (waiting for ${ai()})` : ''}</div></div>
          ) : (
            <div className="now"><span className="lamp" /><div className="muted">Idle.{run?.endedAt ? ` The last auto-apply run ended ${when(run.endedAt)}: ${run.jobs.filter(j => j.state === 'applied').length} submitted, ${run.jobs.filter(j => j.state === 'flagged').length} ${NEEDS_YOU.toLowerCase()}${run.jobs.some(j => j.state === 'skipped') ? `, ${run.jobs.filter(j => j.state === 'skipped').length} not reached` : ''}.` : ' Start auto-apply from the Jobs page and follow it here.'}</div></div>
          )}
          <div className="muted small" style={{ marginTop: 8 }}>Runs on its own at 9:00 and 21:00.{sched
            ? sched.endedAt
              ? ` Last scheduled run ${when(sched.endedAt)}: ${sched.error ? sched.error : `${sched.refresh?.added ?? 0} new jobs, ${sched.applied ?? 0} submitted, ${sched.flagged ?? 0} ${NEEDS_YOU.toLowerCase()}${sched.refreshError || sched.scoreError || sched.applyError ? ` (problem: ${sched.refreshError || sched.scoreError || sched.applyError})` : ''}.`}`
              : ` A scheduled run started ${when(sched.startedAt)} and is still going.`
            : ' No scheduled run yet.'}</div>
          <More summary="What does a scheduled run do?"><p className="muted small">It gets new jobs, scores them, and auto-applies to every job not yet tried.</p></More>
        </Section>

        {run && run.jobs.length > 0 && (
          <Section title={run.running ? 'This run' : 'Last run'} hint={`Started ${when(run.startedAt)} · ${doneCount} of ${run.jobs.length} done`}>
            <div className="runlist">{run.jobs.map(j => (
              <div key={j.jobId} className={'runrow' + (j === current ? ' on' : '')}>
                <span className={'pill ' + STATE[j.state][1]}>{j.reason === 'Skipped by you' ? 'Skipped' : STATE[j.state][0]}</span>
                <div style={{ minWidth: 0 }}>
                  <div className="ellipsis"><b>{j.company}</b> · <a onClick={() => openJob(j.jobId)}>{j.title}</a></div>
                  {(j.reason || (j.page && j.state !== 'waiting')) && <div className="muted small ellipsis">{j.reason ? `${j.reason}${j.page ? ` (on ${j.page})` : ''}` : j.page}</div>}
                </div>
                <span className="muted small num">{took(j)}</span>
              </div>
            ))}</div>
          </Section>
        )}
      </>)}

      {tab === 'history' && (<>
        <Section title="History" hint="Every job you saved, tailored or applied to."
          actions={<Menu label={checking ? 'Working…' : 'More'}>
            <MenuItem onClick={check} disabled={checking || !gmailEmail} title={gmailEmail ? 'Reads your Gmail (read-only) for rejection emails; only new mail is read each time' : 'Connect Gmail in Settings › Connections'}>{checking ? 'Checking email…' : 'Check email for rejections'}</MenuItem>
          </Menu>}>
          {tracked.length > 0 && <div className="filters" style={{ marginBottom: 10 }}>
            <select value={place} onChange={e => setPlace(e.target.value)} title="Show jobs in one Canadian province or territory">
              <option value="all">Everywhere ({tracked.length})</option>
              <option value="canada">All of Canada ({tracked.filter(j => provinceOf(j) !== null).length})</option>
              {PROVINCES.map(([code, name]) => <option key={code} value={code}>{name} ({inPlace(code)})</option>)}
              {unclear && <option value="?">Canada, province not stated ({inPlace('?')})</option>}
              <option value="outside">Outside Canada ({tracked.filter(j => provinceOf(j) === null).length})</option>
            </select>
            <button className="btn ghost sm" onClick={exportXlsx} disabled={exporting || !rows.length} title="Saves the jobs shown below, with the current filter, as an Excel file">{exporting ? 'Exporting…' : `Export to Excel (${rows.length})`}</button>
          </div>}
          {!tracked.length ? <div className="empty"><h2>Nothing here yet</h2><p>Jobs you save, tailor or apply to show up here.</p></div>
          : !rows.length ? <div className="empty"><h2>No jobs here</h2><p>None of your tracked jobs are in this place. <a onClick={() => setPlace('all')}>Show everywhere</a></p></div> : (
            <table>
              <thead><tr><th>Role</th><th>Company</th><th>Location</th><th>Match</th><th>Applied</th><th>Status</th></tr></thead>
              <tbody>{rows.map(j => (
                <tr key={j.id}>
                  <td><a onClick={() => openJob(j.id)}>{j.title}</a>{j.notes && <div className="muted small">{j.notes}</div>}
                    {DONE.includes(j.status) && <div className="muted small">{auto[j.id]?.outcome === 'applied' ? 'Submitted by the app' : 'Marked applied by you'}</div>}
                    {auto[j.id]?.notes?.length ? <More summary="Answers the app guessed"><GuessNotes notes={auto[j.id]?.notes} /></More> : null}
                    {captchaJob(j.id) && <div className="rowx" style={{ marginTop: 4 }}>
                      <span className="pill flag" title={`${auto[j.id].reason} · ${day(auto[j.id].at)}`}>CAPTCHA: apply yourself</span>
                    </div>}</td>
                  <td>{j.company}</td><td className="muted">{j.location}</td><td className="num">{j.score ?? '–'}</td>
                  <td className="muted num">{j.appliedAt ? new Date(j.appliedAt).toLocaleDateString() : '–'}</td>
                  <td><select value={j.status} onChange={e => set(j.id, e.target.value as JobStatus)}>
                    {(['saved', 'tailored', 'applied', 'interview', 'offer', 'rejected', 'hidden'] as JobStatus[]).map(s => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
                  </select></td>
                </tr>
              ))}</tbody>
            </table>
          )}
        </Section>
      </>)}
    </div>
  )
}
