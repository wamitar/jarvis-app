// Finds employer careers boards from posting links: any link to a posting (or board) on a careers system the app
// reads names the board it lives on. Pure functions only (no network, no database), so they are easy to test.
// The jobs read from a discovered board still go through the normal filters (filter.ts, company-size judging).
import type { Board } from '../../shared/types'

const mk = (company: string, ats: Board['ats'], id: string): Board => ({ company, ats: ats as Board['ats'], id, big: false })

const GENERIC = new Set(['www', 'app', 'api', 'careers', 'jobs', 'apply', 'support', 'help', 'static', 'cdn', 'assets', 'blog', 'status', 'mail', 'admin', 'login'])
const JOBVITE_RESERVED = new Set(['apply', 'search', 'jobs', 'job', 'careers', 'login', 'support'])

/** The board a posting or careers-page link belongs to, or null when it is not on a supported careers system. */
export function boardFromUrl(url: string, company: string): Board | null {
  try { return parseBoard(url, company) } catch { return null }
}

function parseBoard(url: string, company: string): Board | null {
  let u: URL
  try { u = new URL(url.trim()) } catch { return null }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null
  const host = u.hostname.toLowerCase()
  const parts = u.pathname.split('/').filter(Boolean)
  const name = company.trim()
  if (!name) return null
  let m: RegExpMatchArray | null

  // greenhouse: boards.greenhouse.io/<token>[/jobs/<id>], job-boards.greenhouse.io/<token>, embed/job_app?for=<token>
  if (/^(job-boards|boards)\.greenhouse\.io$/.test(host)) {
    let t = parts[0]
    if (t === 'embed') t = u.searchParams.get('for') || ''
    return t && /^[A-Za-z0-9_-]+$/.test(t) ? mk(name, 'greenhouse', t) : null
  }
  // lever: jobs.lever.co/<slug>[/<uuid>]
  if (host === 'jobs.lever.co') return parts[0] && /^[A-Za-z0-9_.-]+$/.test(parts[0]) ? mk(name, 'lever', parts[0]) : null
  // ashby: jobs.ashbyhq.com/<slug>[/<uuid>]
  if (host === 'jobs.ashbyhq.com') return parts[0] && /^[A-Za-z0-9_.-]+$/.test(parts[0]) ? mk(name, 'ashby', parts[0]) : null
  // smartrecruiters: jobs.smartrecruiters.com/<CompanyId>/..., careers.smartrecruiters.com/<CompanyId>, .../oneclick-ui/company/<CompanyId>
  if (host === 'jobs.smartrecruiters.com' || host === 'careers.smartrecruiters.com') {
    const id = parts[0] === 'oneclick-ui' && parts[1] === 'company' ? parts[2] : parts[0]
    return id && /^[A-Za-z0-9_.-]+$/.test(id) && id !== 'oneclick-ui' ? mk(name, 'smartrecruiters', id) : null
  }
  // workday: tenant.wdN.myworkdayjobs.com/[en-US/]Site/..., wdN.myworkdaysite.com/[en-US/]recruiting/tenant/Site
  let tenant = '', dc = '', rest: string[] = []
  if ((m = host.match(/^([a-z0-9-]+)\.(wd\d+)\.myworkdayjobs\.com$/))) { tenant = m[1]; dc = m[2]; rest = parts }
  else if ((m = host.match(/^(wd\d+)\.myworkdaysite\.com$/))) {
    dc = m[1]; rest = parts
    if (/^[a-z]{2}(-[A-Za-z]{2})?$/.test(rest[0] || '')) rest = rest.slice(1)
    if (rest[0] !== 'recruiting') return null
    tenant = rest[1] || ''; rest = rest.slice(2)
  }
  if (tenant) {
    if (/^[a-z]{2}([-_][A-Za-z]{2})?$/.test(rest[0] || '')) rest = rest.slice(1)
    const site = rest[0]
    // Not a site: Workday's own paths (sign-in, API, a posting link without a site).
    if (!site || ['job', 'wday', 'login', 'userhome', 'apply'].includes(site.toLowerCase()) || !/^[A-Za-z0-9_.-]+$/.test(site)) return null
    return mk(name, 'workday', `${tenant}|${dc}|${site}`)
  }
  // oracle: host/hcmUI/CandidateExperience/<lang>/sites/<SITE>/...
  if (/^[a-z0-9-]+\.fa\.[a-z0-9.-]+\.oraclecloud\.com$/.test(host)) {
    const i = parts.indexOf('sites')
    return i >= 0 && parts[i + 1] && /^[A-Za-z0-9_-]+$/.test(parts[i + 1]) ? mk(name, 'oracle', `${host}|${parts[i + 1]}`) : null
  }
  // workable: apply.workable.com/<account>[/j/<code>]
  if (host === 'apply.workable.com') return parts[0] && !['api', 'j'].includes(parts[0]) && /^[A-Za-z0-9_-]+$/.test(parts[0]) ? mk(name, 'workable', parts[0]) : null
  // jobvite: jobs.jobvite.com/<slug>/job/<id>, jobs.jobvite.com/careers/<slug>/...
  if (host === 'jobs.jobvite.com') {
    const s = parts[0] === 'careers' ? parts[1] : parts[0]
    return s && /^[A-Za-z0-9_.-]+$/.test(s) && !JOBVITE_RESERVED.has(s.toLowerCase()) ? mk(name, 'jobvite', s) : null
  }
  // icims: the careers host itself (careers-acme.icims.com)
  if (/^[a-z0-9-]+\.icims\.com$/.test(host)) return GENERIC.has(host.split('.')[0]) || host === 'icims.com' ? null : mk(name, 'icims', host)
  // subdomain-per-company systems
  const sub = (re: RegExp, ats: Board['ats']): Board | null => { const x = host.match(re); return x && !GENERIC.has(x[1]) ? mk(name, ats, x[1]) : null }
  return sub(/^([a-z0-9-]+)\.recruitee\.com$/, 'recruitee') || sub(/^([a-z0-9-]+)\.breezy\.hr$/, 'breezy')
    || sub(/^([a-z0-9-]+)\.jobs\.personio\.(?:de|com)$/, 'personio') || sub(/^([a-z0-9-]+)\.pinpointhq\.com$/, 'pinpoint')
    || (/^([a-z0-9-]+)\.bamboohr\.com$/.test(host) && parts[0] === 'careers' ? sub(/^([a-z0-9-]+)\.bamboohr\.com$/, 'bamboohr') : null)
}

export const boardKey = (b: Pick<Board, 'ats' | 'id'>): string => `${b.ats}:${b.id}`.toLowerCase()

/**
 * Boards for the candidate links that the app does not have yet. Deduped against `existing` and against each
 * other (same ats and id, ignoring case); the first company name given for a board wins.
 */
export function discoverFromUrls(candidates: { url: string; company: string }[], existing: Board[]): Board[] {
  const seen = new Set(existing.map(boardKey))
  const out: Board[] = []
  for (const c of candidates) {
    const b = boardFromUrl(c.url || '', c.company || '')
    if (!b || seen.has(boardKey(b))) continue
    seen.add(boardKey(b)); out.push(b)
  }
  return out
}

// ---- Which employers are worth a board of their own ----

const NAME_SUFFIX = /\b(inc|incorporated|ltd|limited|llc|corp|corporation|co|company|plc|gmbh|ag|sa|lp|the)\b/g
/** A company name reduced to letters and digits, without suffixes like Inc or Ltd, for comparing names. */
export const nameKey = (s: string): string => s.toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9 ]+/g, ' ').replace(NAME_SUFFIX, ' ').replace(/\s+/g, ' ').trim()

const STAFFING = /\b(randstad|adecco|kelly (services|temporary)|kelly\b|aerotek|robert half|manpower(group)?|hays|insight global|teksystems|kforce|allegis|spherion|express employment|actalent)\b/i
/** Staffing and recruiting agencies post for other employers, so their boards say nothing about one employer. */
export const isStaffing = (company: string): boolean => STAFFING.test(company)

// ---- Dropping discovered boards that are gone ----

/** A read error that means the board no longer exists (404/410, or a reader's "gone: host"). */
export const isGoneError = (msg: string): boolean => /\b(404|410)\b/.test(msg) || /^gone:/i.test(msg.trim())

export interface Strikes { n: number; first: string; last: string }
export const DROP_AFTER_STRIKES = 3
export const DROP_AFTER_DAYS = 3

/**
 * Updates a board's "not found" record after a refresh. outcome: 'gone' (read said not found), 'ok' (read without
 * error), 'skip' (not actually read, e.g. stopped or Workday busy: nothing changes). One strike per calendar day;
 * dropped after 3 strikes spanning at least 3 days. today is "YYYY-MM-DD".
 */
export function updateStrikes(prev: Strikes | undefined, outcome: 'gone' | 'ok' | 'skip', today: string): { strikes: Strikes | undefined; drop: boolean } {
  if (outcome === 'skip') return { strikes: prev, drop: false }
  if (outcome === 'ok') return { strikes: undefined, drop: false }
  const s: Strikes = !prev ? { n: 1, first: today, last: today } : prev.last === today ? prev : { n: prev.n + 1, first: prev.first, last: today }
  const days = (Date.parse(today) - Date.parse(s.first)) / 86400_000
  return { strikes: s, drop: s.n >= DROP_AFTER_STRIKES && days >= DROP_AFTER_DAYS }
}
