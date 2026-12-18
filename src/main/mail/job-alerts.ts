// Job alert emails other than LinkedIn's, read from the user's own Gmail (read-only). No job site is opened or scraped:
// the emails already name each job's title, company, place and link.
//
// Families:
//  - SAP SuccessFactors "jobs2web" alerts (*@noreply*.jobs2web.com): links to the employer's own career site. These get the
//    exact id and url that the SuccessFactors reader (sources/canada.ts) would give the same posting, so the copy found
//    on the board and the one from the email are one job, and it can be auto-applied.
//  - Phenom career alerts (opportunities@careeralerts.<employer>): title, requisition id and place; the link is Phenom's tracking redirect.
//  - Glassdoor and Indeed alerts: title, company, place and the site's own link, for the user to open. Source 'email'.
// A job whose company + title the other sources already found is left to that copy (as linkedin-alerts.ts does).
import { createHash } from 'node:crypto'
import type { RawJob } from '../../shared/types'
import { BOARDS } from '../companies'
import { canonicalCompany, companyKey, isBigEmployer } from '../sources/simplify'
import { getMessage, searchAllIds, type MailItem } from './gmail'

const codePoint = (n: number): string => (Number.isInteger(n) && n >= 0 && n <= 0x10FFFF && !(n >= 0xD800 && n <= 0xDFFF) ? String.fromCodePoint(n) : '')
export const decodeEntities = (s: string): string => s.replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#0?39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#x([0-9a-f]+);/gi, (_, h) => codePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (_, d) => codePoint(Number(d))).replace(/ /g, ' ')

const clean = (s: string): string => decodeEntities(s.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim()
const titleKey = (s: string): string => s.toLowerCase().replace(/\([^)]*\)/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim()
const hash = (s: string): string => createHash('sha1').update(s).digest('hex').slice(0, 10)
const slug = (company: string): string => companyKey(company).replace(/ /g, '-') || 'company'

export type AlertFamily = 'jobs2web' | 'phenom' | 'glassdoor' | 'indeed'

/** One job card out of an alert email, before it becomes a RawJob. */
export interface EmailJob { family: AlertFamily; id: string; source: 'successfactors' | 'email'; company: string; title: string; location: string; url: string; detailUrl?: string }

interface Anchor { href: string; attrs: string; inner: string; at: number }
function anchors(html: string): Anchor[] {
  const out: Anchor[] = []
  for (const m of html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)) {
    const h = m[1].match(/href\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i)
    const href = decodeEntities(h?.[1] ?? h?.[2] ?? h?.[3] ?? '')
    if (href) out.push({ href, attrs: m[1], inner: m[2], at: m.index || 0 })
  }
  return out
}
/** An element's text as separate lines (block ends and <br> split lines; comments and style are dropped). */
function lines(inner: string): string[] {
  const t = inner.replace(/<!--[\s\S]*?-->/g, '').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<\/(?:td|p|div|tr|table|li|h\d)>|<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, ' ')
  return decodeEntities(t).split('\n').map(l => l.replace(/\s+/g, ' ').trim()).filter(Boolean)
}

/** The sender's display name ("ATI Inc." from `"ATI Inc." <a@b.com>`), or ''. */
export const senderName = (from: string): string => from.replace(/<[^>]*>/, '').replace(/^["'\s]+|["'\s]+$/g, '').trim()
const senderHost = (from: string): string => (from.match(/@([a-z0-9.-]+)/i)?.[1] || '').toLowerCase()

export function alertFamily(from: string, subject: string, html: string): AlertFamily | null {
  if (/@noreply\d*\.jobs2web\.com/i.test(from)) return 'jobs2web'
  if (/@careeralerts\./i.test(from) || /js-job-id/.test(html)) return 'phenom'
  if (/@(?:[a-z0-9-]+\.)*glassdoor\.[a-z.]+/i.test(from) && /glassdoor\.[a-z.]+\/partner\/jobListing/i.test(html)) return 'glassdoor'
  // Indeed also sends application updates and messages from the same addresses: only mails with job cards count.
  if (/@(?:[a-z0-9-]+\.)*indeed\.com/i.test(from) && !/application|message from|interview|assessment|verify|password/i.test(subject) && /indeed\.com\/(?:rc\/clk|m\/viewjob|viewjob|pagead\/clk)[^"']*[?&]jk=[0-9a-f]{8,}/i.test(html)) return 'indeed'
  return null
}

// ---- jobs2web (SuccessFactors) ----

/** Place and title from a link text such as "Finance Co-Op Student - 9002, CA" or "Electrical Maintenance Manager - Bowmanville, ON, CA, L1C 7B5". */
export function splitSfTitle(text: string): { title: string; location: string } {
  const tail = text.match(/,\s*(?:([A-Z]{2}),\s*)?(CA|US)(?:,\s*[A-Z0-9][A-Z0-9 -]*)?$/)
  if (!tail || tail.index === undefined) return { title: text.trim(), location: '' }
  const base = text.slice(0, tail.index).trim(), prov = tail[1] || '', country = tail[2] === 'CA' ? 'Canada' : 'USA'
  const city = prov ? base.match(/\s-\s+([^-]+)$/) : null
  if (city && !/\d/.test(city[1])) return { title: base.slice(0, city.index).trim(), location: `${city[1].trim()}, ${prov}, ${country}` }
  return { title: base, location: prov ? `${prov}, ${country}` : country }
}

function sfCompany(host: string, text: string, from: string): string {
  const board = BOARDS.find(b => b.ats === 'successfactors' && b.id.toLowerCase() === host)
  if (board) return board.company
  const cloud = host.match(/^([a-z0-9-]+)\.jobs\.hr\.cloud\.sap$/)
  if (cloud) return cloud[1].replace(/\b\w/g, c => c.toUpperCase())
  const community = clean(text).match(/joined the (.+?) Talent Community/i)
  if (community) return community[1].trim()
  const label = host.replace(/^(?:careers?|jobs?|www)\./, '').split('.')[0]
  return label ? label.replace(/\b\w/g, c => c.toUpperCase()) : senderName(from)
}

export function parseJobs2web(html: string, from = ''): EmailJob[] {
  const out = new Map<string, EmailJob>()
  const intro = html.split(/class=["']agentjoblink["']/i)[0]
  for (const a of anchors(html)) {
    if (!/class\s*=\s*["']agentjoblink["']/i.test(a.attrs)) continue
    let u: URL
    try { u = new URL(a.href) } catch { continue }
    const m = u.pathname.match(/^\/job\/[^/]+\/([^/]+)\/?$/)
    if (!m) continue
    const host = u.hostname.toLowerCase()
    const text = clean(a.inner)
    if (!text) continue
    const { title, location } = splitSfTitle(text)
    // The same shape fetchSuccessFactors uses: id successfactors:<host>:<last path segment>, url https://<host><path>.
    const url = `https://${host}${u.pathname.endsWith('/') ? u.pathname : u.pathname + '/'}`
    const id = `successfactors:${host}:${m[1]}`
    if (!out.has(id)) out.set(id, { family: 'jobs2web', id, source: 'successfactors', company: sfCompany(host, intro, from), title, location, url, detailUrl: url })
  }
  return [...out.values()]
}

// ---- Phenom ----

export function parsePhenom(html: string, from = ''): EmailJob[] {
  const as = anchors(html)
  const out = new Map<string, EmailJob>()
  const display = senderName(from).replace(/\.$/, '')
  const host = senderHost(from)
  const company = canonicalCompany(display || (host.split('.').slice(-2, -1)[0] || ''))
  for (const m of html.matchAll(/class=['"]js-job-id['"][^>]*>([^<]*)</gi)) {
    const req = clean(m[1])
    const pos = m.index || 0
    const loc = html.slice(pos).match(/class=['"]js-job-location['"][^>]*>([^<]*)</i)
    // The job's own link is the last title link before its id line ("Apply" buttons and "view more" are not titles).
    const link = [...as].reverse().find(a => a.at < pos && !/^(apply( now)?|view more\.*|view all jobs)$/i.test(clean(a.inner)) && clean(a.inner))
    if (!req || !link) continue
    const title = clean(link.inner)
    if (!title || title.length > 150) continue
    const id = `email:${slug(company)}:${req.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`
    if (!out.has(id)) out.set(id, { family: 'phenom', id, source: 'email', company, title, location: clean(loc?.[1] || '').replace(/\s*,\s*/g, ', '), url: link.href })
  }
  return [...out.values()]
}

// ---- Glassdoor ----

const TAIL = /^(?:[$€£]|US\$|C\$|CA\$)|employer est|glassdoor est|^easy apply$|^\d+\s*[dhw]\+?$|^(?:just posted|today|new)$|^\d+\s*(?:day|hour|week)s?\b/i

export function parseGlassdoor(html: string): EmailJob[] {
  const out = new Map<string, EmailJob>()
  for (const a of anchors(html)) {
    if (!/glassdoor\.[a-z.]+\/partner\/jobListing\.htm/i.test(a.href)) continue
    const ls = lines(a.inner)
    const card: string[] = []
    for (const l of ls) { if (card.length < 3 && !TAIL.test(l)) card.push(l); else if (card.length >= 3) break }
    if (card.length < 3) continue
    const company = canonicalCompany(card[0].replace(/\s+\d(?:\.\d)?\s*★\s*$/, '').trim())
    const [, title, location] = card
    if (!company || !title || title.length > 150 || company.length > 100) continue
    const jl = a.href.match(/[?&]jobListingId=(\d+)/)?.[1]
    const id = `email:glassdoor:${slug(company)}:${jl || hash(`${company}|${title}|${location}`)}`
    if (!out.has(id)) out.set(id, { family: 'glassdoor', id, source: 'email', company, title, location, url: a.href })
  }
  return [...out.values()]
}

// ---- Indeed (format not seen in the user's inbox at the time of writing: a best-effort reading of job cards) ----

export function parseIndeed(html: string): EmailJob[] {
  const out = new Map<string, EmailJob>()
  for (const a of anchors(html)) {
    const jk = a.href.match(/indeed\.com\/(?:rc\/clk|m\/viewjob|viewjob|pagead\/clk)[^"']*[?&]jk=([0-9a-f]{8,})/i)?.[1]
    if (!jk || out.has(jk)) continue
    const ls = lines(a.inner).filter(l => !TAIL.test(l) && !/^(apply now|easily apply|view job|new)$/i.test(l))
    if (ls.length < 2) continue
    const [title, company, location] = ls
    if (title.length > 150 || company.length > 100) continue
    const c = canonicalCompany(company.replace(/\s+\d(?:\.\d)?\s*★?\s*$/, '').trim())
    out.set(jk, { family: 'indeed', id: `email:indeed:${slug(c)}:${jk}`, source: 'email', company: c, title, location: location || '', url: `https://www.indeed.com/viewjob?jk=${jk}` })
  }
  return [...out.values()]
}

/** Every job in one alert email (no matter which family), or [] when it is not a job alert this reader knows. */
export function parseJobAlert(mail: Pick<MailItem, 'from' | 'subject' | 'html' | 'text'>): EmailJob[] {
  const html = mail.html || ''
  const fam = alertFamily(mail.from, mail.subject, html)
  if (fam === 'jobs2web') return parseJobs2web(html, mail.from)
  if (fam === 'phenom') return parsePhenom(html, mail.from)
  if (fam === 'glassdoor') return parseGlassdoor(html)
  if (fam === 'indeed') return parseIndeed(html)
  return []
}

export function toRawJob(j: EmailJob, at: number): RawJob {
  const note = j.source === 'successfactors' ? '' : `${j.title}\n${j.company}\n${j.location}\n\nFrom your ${j.family === 'phenom' ? 'career alert' : j.family === 'glassdoor' ? 'Glassdoor job alert' : 'Indeed job alert'} email. The app does not open ${j.family === 'glassdoor' ? 'Glassdoor' : j.family === 'indeed' ? 'Indeed' : 'the link'} to read the posting: open the link to read it and apply.`
  return {
    id: j.id, source: j.source, company: j.company, title: j.title, location: j.location, url: j.url, applyUrl: j.url,
    // A SuccessFactors posting is read from its own page like a board-found one (empty description + detailUrl).
    description: note, postedAt: at ? new Date(at).toISOString() : null, big: isBigEmployer(j.company), detailUrl: j.detailUrl
  }
}

export const MAX_ALERT_AGE_DAYS = 30
const SENDERS = 'jobs2web.com OR careeralerts.atimaterials.com OR careeralerts.careers.hpe.com OR noreply@glassdoor.com OR noreply@indeed.com OR alert@indeed.com'
const EXTRA = 'subject:("new job for you" OR "new jobs posted from" OR "Jobs Alert")'

export interface JobAlertRead { jobs: RawJob[]; processed: string[]; complete: boolean; mails: number; capped: boolean; byFamily: Record<string, number> }
export interface JobAlertOptions { seen?: Set<string>; stop?: () => boolean; budgetMs?: number; pauseMs?: number; cap?: number; progress?: (done: number, total: number) => void }

/**
 * Jobs from the non-LinkedIn alert emails received since `since` (ms; null = the last MAX_ALERT_AGE_DAYS days).
 * `have` = jobs already found by the other sources in this refresh or stored: one with the same id, or the same company
 * and title, is skipped, so a careers-site copy always wins. Newest mails first; ids in `opts.seen` are not fetched again.
 */
export async function fetchJobAlertEmails(have: { id?: string; company: string; title: string }[], since: number | null, opts: JobAlertOptions = {}): Promise<JobAlertRead> {
  const floor = Date.now() - MAX_ALERT_AGE_DAYS * 86400_000
  const q = `(from:(${SENDERS}) OR ${EXTRA}) after:${Math.floor(Math.max(since ?? 0, floor) / 1000)}`
  const cap = opts.cap ?? 1500
  const all = await searchAllIds(q, cap + 1)
  const ids = all.slice(0, cap).filter(id => !opts.seen?.has(id))
  const res: JobAlertRead = { jobs: [], processed: [], complete: true, mails: 0, capped: all.length > cap, byFamily: {} }
  const knownIds = new Set(have.map(j => j.id).filter(Boolean) as string[])
  const known = new Set(have.map(j => `${companyKey(j.company)}|${titleKey(j.title)}`))
  const out = new Map<string, RawJob>()
  const deadline = Date.now() + (opts.budgetMs ?? 180_000)
  let failures = 0
  for (const id of ids) {
    if (opts.stop?.() || Date.now() > deadline) { res.complete = false; break }
    let mail: MailItem
    try { mail = await getMessage(id) } catch (e) {
      if (++failures > 15) throw e
      continue
    }
    await new Promise(r => setTimeout(r, opts.pauseMs ?? 120))
    res.mails++; res.processed.push(id); opts.progress?.(res.processed.length, ids.length)
    if (mail.at && mail.at < floor) continue
    let cards: EmailJob[] = []
    try { cards = parseJobAlert(mail) } catch { cards = [] } // one malformed mail is skipped, never fails the read
    for (const c of cards) {
      if (out.has(c.id) || knownIds.has(c.id)) continue
      if (known.has(`${companyKey(c.company)}|${titleKey(c.title)}`)) continue
      out.set(c.id, toRawJob(c, mail.at))
      res.byFamily[c.family] = (res.byFamily[c.family] || 0) + 1
    }
  }
  res.jobs = [...out.values()]
  return res
}
