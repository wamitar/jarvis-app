// Three community-maintained lists of Canadian internships on GitHub. Curated boards and the SimplifyJobs list lean
// on large U.S. employers; these name the Canadian ones (engineering firms, banks, utilities, Canadian offices).
//   coawp     github.com/coawp-com/Canadian-Internships-2027 (all majors, tagged with the majors each listing suits)
//   frogg     github.com/seun-ipaye/frogg-canadian-internships (mostly tech, has open/closed status)
//   negarprh  github.com/negarprh/Canadian-Tech-Internships-2027 (tech, one markdown table)
// Like fetchSimplify, a listing that links to a careers system the app reads becomes the same job that system's own
// board would give (same id), so nothing is added twice; every job still goes through the normal filter.
import { createHash } from 'node:crypto'
import type { RawJob } from '../../shared/types'
import { activeRules, regionOf, titleInField } from '../filter'
import { parseKeywords, type FieldId } from '../../shared/fields'
import { UA } from './util'
import { RELEVANT, canonicalCompany, companyKey, isBigEmployer, placeUrl, placedId, type Placed } from './simplify'

const MAX_AGE_DAYS = 120
const BASE = 'https://raw.githubusercontent.com'
const LISTS = [
  { name: 'coawp', url: `${BASE}/coawp-com/Canadian-Internships-2027/main/listings.json` },
  { name: 'frogg', url: `${BASE}/seun-ipaye/frogg-canadian-internships/main/listings.json` },
  { name: 'negarprh', url: `${BASE}/negarprh/Canadian-Tech-Internships-2027/main/README.md` }
] as const

export interface ListOpts {
  relevant: (title: string) => boolean   // title passes the field's relevance check (or a keyword hit)
  majors: string[]                       // coawp majors that suit the field (any of them makes a listing relevant)
  now?: number                           // ms; for tests
}

// Which coawp "majors" tags suit each field. Other fields rely on the title alone.
const ENG = ['mechanical_engineering', 'other_engineering', 'any']
const SOFT = ['computer_science', 'software_engineering', 'computer_engineering', 'any']
const MAJORS: Partial<Record<FieldId, string[]>> = {
  mechanical: ENG, aerospace: ENG, industrial: ENG, chemical: [...ENG, 'chemistry'], biomedical: [...ENG, 'biology'],
  electrical: ['electrical_engineering', 'computer_engineering', 'any'], computer: [...SOFT, 'electrical_engineering'],
  software: SOFT, data: [...SOFT, 'mathematics'], civil: ['civil_engineering', 'other_engineering', 'any'],
  finance: ['business', 'any'], accounting: ['business', 'any'], business: ['business', 'any'], economics: ['business', 'social_sciences', 'any']
}

// ---- Turning a link into the job the app would otherwise get ----

/** Oracle Recruiting Cloud and BambooHR links (placeUrl does not cover them; the app has readers for both). */
function placeOther(raw: string): Placed | null {
  let u: URL
  try { u = new URL(raw) } catch { return null }
  const host = u.hostname.toLowerCase(), parts = u.pathname.split('/').filter(Boolean)
  // https://<host>/hcmUI/CandidateExperience/<lang>/sites/<site>/job/<Id>  (as built in fetchOracle, bigtech.ts)
  if (/^[a-z0-9-]+\.fa\.[a-z0-9-]+\.oraclecloud\.com$/.test(host) && parts[0] === 'hcmUI' && parts[1] === 'CandidateExperience' && parts[3] === 'sites' && parts[5] === 'job' && /^\d+$/.test(parts[6] || '') && /^[A-Za-z0-9_-]+$/.test(parts[4])) {
    const site = parts[4], Id = parts[6]
    return { ats: 'oracle', board: host.split('.')[0], jobId: Id, url: `https://${host}/hcmUI/CandidateExperience/en/sites/${site}/job/${Id}`,
      detailUrl: `https://${host}/hcmRestApi/resources/latest/recruitingCEJobRequisitionDetails?expand=all&onlyData=true&finder=ById;Id=%22${Id}%22,siteNumber=${site}` }
  }
  // https://<sub>.bamboohr.com/careers/<id>  (as built in fetchBambooHr, canada.ts)
  const sub = host.match(/^([a-z0-9-]+)\.bamboohr\.com$/)?.[1]
  if (sub && sub !== 'www' && parts[0] === 'careers' && /^\d+$/.test(parts[1] || '')) {
    const url = `https://${sub}.bamboohr.com/careers/${parts[1]}`
    return { ats: 'bamboohr', board: sub, jobId: parts[1], url, detailUrl: `${url}/detail` }
  }
  return null
}

/** Same posting, same string: tracking params, #fragment, host case and a trailing slash are dropped (other params stay). */
function cleanUrl(raw: string): string {
  let u: URL
  try { u = new URL(raw.trim()) } catch { return raw.trim() }
  for (const k of [...u.searchParams.keys()]) if (/^utm_/i.test(k) || /^(ref|gh_src)$/i.test(k)) u.searchParams.delete(k)
  u.hash = ''
  if (u.pathname.length > 1) u.pathname = u.pathname.replace(/\/+$/, '') || '/'
  return u.toString()   // URL already lowercases the host
}
const shortHash = (s: string): string => createHash('sha1').update(s).digest('hex').slice(0, 10)

/** "Thornhill, ON" is Ontario to the region rules; a bare "Remote" or "Calgary" gets ", Canada" so it is still seen as Canadian. */
function canadian(loc: string): string {
  const l = loc.trim()
  if (!l) return 'Canada'
  const r = regionOf(l)
  return r === 'ontario' || r === 'canada' || /canada/i.test(l) ? l : `${l}, Canada`
}

interface Item { company: string; title: string; locations: string[]; link: string; postedMs: number | null }

/** One list entry -> job, or null (no link, too old, not relevant). */
function toJob(x: Item, ok: boolean, opts: ListOpts): RawJob | null {
  const now = opts.now ?? Date.now()
  if (!ok || !x.link || !x.title.trim() || !x.company.trim()) return null
  if (x.postedMs !== null && x.postedMs < now - MAX_AGE_DAYS * 86400_000) return null
  const placed: Placed | null = placeUrl(x.link) || placeOther(x.link)
  const company = canonicalCompany(x.company)
  const url = placed?.url || cleanUrl(x.link)
  const source = placed?.ats || 'ghlist'
  const id = placed ? placedId(placed) : `ghlist:${companyKey(company).replace(/ /g, '-')}:${shortHash(url)}`
  return {
    id, source, company, title: x.title.trim(), location: x.locations.filter(Boolean).map(canadian).join('; ') || 'Canada', url, applyUrl: url,
    // No description in the lists: it is read from the posting itself before the job is kept (see fetchDetail).
    description: '', postedAt: x.postedMs !== null ? new Date(x.postedMs).toISOString() : null, big: isBigEmployer(company), detailUrl: placed?.detailUrl
  }
}

const day = (s: unknown): number | null => { const t = typeof s === 'string' && /^\d{4}-\d{2}-\d{2}/.test(s) ? Date.parse(s.slice(0, 10) + 'T12:00:00Z') : NaN; return Number.isNaN(t) ? null : t }

// ---- The three formats ----

interface CoawpRow { company?: string; title?: string; locations?: string[]; majors?: string[]; posted?: string; apply_url?: string }
/** coawp listings.json (no open/closed flag: the list drops filled postings). */
export function parseCoawp(json: unknown, opts: ListOpts): RawJob[] {
  return (Array.isArray(json) ? (json as CoawpRow[]) : []).map(x => {
    const title = x.title || ''
    return toJob({ company: x.company || '', title, locations: x.locations || [], link: x.apply_url || '', postedMs: day(x.posted) },
      opts.relevant(title) || (x.majors || []).some(m => opts.majors.includes(m)), opts)
  }).filter((j): j is RawJob => !!j)
}

interface FroggRow { company?: string; role?: string; location?: string; link?: string; date_posted?: string; status?: string }
/** frogg listings.json; only status "open". */
export function parseFrogg(json: unknown, opts: ListOpts): RawJob[] {
  return (Array.isArray(json) ? (json as FroggRow[]) : []).filter(x => x.status === 'open').map(x =>
    toJob({ company: x.company || '', title: x.role || '', locations: x.location ? [x.location] : [], link: x.link || '', postedMs: day(x.date_posted) }, opts.relevant(x.role || ''), opts)
  ).filter((j): j is RawJob => !!j)
}

// Cells are split on "|" that is not escaped ("Intelcom \| Dragonfly").
const cells = (line: string): string[] => line.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map(c => c.trim().replace(/\\\|/g, '|'))
const MONTH_DATE = /^([A-Z][a-z]{2,8})\.? (\d{1,2}), (\d{4})$/
/** negarprh README table: | Company | Role | Location | Apply | Date Posted |. "↳" repeats the company above; closed rows have "Closed🔒" instead of a link. */
export function parseNegarReadme(markdown: string, opts: ListOpts): RawJob[] {
  const out: RawJob[] = []
  let company = ''
  for (const line of markdown.split('\n')) {
    if (!line.trimStart().startsWith('|')) continue
    const c = cells(line)
    if (c.length < 5 || /^(company|-+:?)/i.test(c[0]) || /^:?-+:?$/.test(c[0])) continue
    if (c[0] && c[0] !== '↳') company = c[0].replace(/\*\*/g, '').replace(/^\[([^\]]*)\]\([^)]*\)$/, '$1').trim()
    // The badge image is the first link in the cell; the apply link is the last one.
    const link = [...c[3].matchAll(/\]\((https?:\/\/[^)\s]+)\)/g)].map(m => m[1]).filter(u => !/img\.shields\.io/.test(u)).pop() || c[3].match(/^<?(https?:\/\/[^>\s]+)>?$/)?.[1]
    if (!link || /closed|🔒/i.test(c[3].replace(/\]\([^)]*\)/g, ''))) continue
    const m = c[4].match(MONTH_DATE)
    const t = m ? Date.parse(`${m[1]} ${m[2]}, ${m[3]} 12:00 UTC`) : NaN
    const j = toJob({ company, title: c[1], locations: [c[2]], link, postedMs: Number.isNaN(t) ? null : t }, opts.relevant(c[1]), opts)
    if (j) out.push(j)
  }
  return out
}

// ---- Fetching ----

const cache = new Map<string, { etag: string; body: string }>()
async function download(url: string): Promise<string> {
  const had = cache.get(url)
  const r = await fetch(url, { headers: { ...UA, ...(had?.etag ? { 'if-none-match': had.etag } : {}) }, signal: AbortSignal.timeout(60_000) })
  if (r.status === 304 && had) return had.body
  if (!r.ok) throw new Error(`${r.status} from GitHub`)
  const body = await r.text()
  cache.set(url, { etag: r.headers.get('etag') || '', body })
  return body
}

/** Reads the three lists. `have` = ids the curated boards already found. A list that fails is reported in `errors`; the others still count. */
export async function fetchCanadaLists(have: Set<string>): Promise<{ jobs: RawJob[]; errors: string[] }> {
  const { field, keywords } = activeRules()
  const kw = parseKeywords(keywords)
  const opts: ListOpts = {
    relevant: t => (field === 'mechanical' ? RELEVANT.test(t) : titleInField(t)) || kw.some(k => t.toLowerCase().includes(k)),
    majors: MAJORS[field || 'other'] || []
  }
  const parse = { coawp: (b: string) => parseCoawp(JSON.parse(b), opts), frogg: (b: string) => parseFrogg(JSON.parse(b), opts), negarprh: (b: string) => parseNegarReadme(b, opts) }
  const results = await Promise.all(LISTS.map(async l => {
    try { return { jobs: parse[l.name](await download(l.url)), error: '' } } catch (e) { return { jobs: [] as RawJob[], error: `${l.name}: ${(e as Error).message}` } }
  }))
  const out = new Map<string, RawJob>()   // lists in order: the first to name a posting wins
  for (const r of results) for (const j of r.jobs) if (!have.has(j.id) && !out.has(j.id)) out.set(j.id, j)
  return { jobs: [...out.values()], errors: results.map(r => r.error).filter(Boolean) }
}
