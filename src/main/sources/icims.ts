import type { Board, RawJob } from '../../shared/types'
import { RateLimited, UA, decodeEntities, htmlToText, pool, siteFetch } from './util'

export interface Page { status: number; url: string; text: string }

/** Fetches a page and keeps its status and final address (after redirects), whatever the status. */
export async function getPage(url: string, accept = 'text/html'): Promise<Page> {
  const r = await siteFetch(url, { headers: { accept, ...UA }, signal: AbortSignal.timeout(25_000) })
  if (r.status === 429) throw new RateLimited(`429 from ${new URL(url).host} (the site is limiting requests; tried again on a later refresh)`)
  return { status: r.status, url: r.url || url, text: await r.text() }
}

/** Text of a page, or null when it did not answer 2xx. */
export async function getHtml(url: string): Promise<string | null> {
  const p = await getPage(url)
  return p.status >= 200 && p.status < 300 ? p.text : null
}

/**
 * Why a board's list page or feed shows that the board no longer exists, or null when it looks alive:
 * 404/410, a redirect to another host, or (when pathHas is given) to a page that is not the board's.
 * Timeouts, 403 and 5xx are not "gone".
 */
export function goneReason(p: { status: number; url: string }, host: string, pathHas?: string): string | null {
  if (p.status === 404 || p.status === 410) return `${p.status} at ${host}`
  let u: URL
  try { u = new URL(p.url) } catch { return null }
  if (u.host.toLowerCase() !== host.toLowerCase()) return `redirected to ${u.host}${u.pathname}`
  if (pathHas && !u.pathname.toLowerCase().includes(pathHas.toLowerCase())) return `redirected to ${u.host}${u.pathname}`
  return null
}

/** Throws `gone: ...` for a vanished board, a plain error for other failures, and returns the text otherwise. */
export function requireBoardPage(p: Page, host: string, pathHas?: string): string {
  const gone = goneReason(p, host, pathHas)
  if (gone) throw new Error(`gone: ${host} (${gone})`)
  if (p.status < 200 || p.status >= 300) throw new Error(`${p.status} from ${host}`)
  return p.text
}

/** The schema.org JobPosting that iCIMS, Jobvite and Breezy put in a posting page (<script type="application/ld+json">). */
export function ldJobPosting(html: string): Record<string, unknown> | null {
  for (const m of html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      // Raw newlines/tabs inside JSON strings are invalid JSON; as control characters they are simply blanked.
      const d = JSON.parse(m[1].replace(/[\u0000-\u001f]/g, ' ')) as unknown
      const items = (Array.isArray(d) ? d : [d]).flatMap(x => { const g = (x as { '@graph'?: unknown })?.['@graph']; return Array.isArray(g) ? g : [x] }) as Record<string, unknown>[]
      const hit = items.find(x => x && (Array.isArray(x['@type']) ? x['@type'].includes('JobPosting') : x['@type'] === 'JobPosting'))
      if (hit) return hit
    } catch { /* not JSON */ }
  }
  return null
}

export function ldLocation(d: Record<string, unknown>): string {
  const locs = ([] as unknown[]).concat(d.jobLocation ?? [])
  const first = locs[0] as { address?: Record<string, string> } | undefined
  const a = first?.address
  return a ? [a.addressLocality, a.addressRegion, a.addressCountry].filter(Boolean).join(', ') : ''
}

export interface IcimsCard { jobId: string; title: string; url: string; location: string; type: string }

const text = (s: string): string => decodeEntities(s.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim()

/** Reads the result cards of an iCIMS search page (in_iframe=1). */
export function parseIcimsList(html: string): IcimsCard[] {
  const out: IcimsCard[] = []
  for (const m of html.matchAll(/<li class="iCIMS_JobCardItem">([\s\S]*?)<\/li>/g)) {
    const card = m[1]
    const a = card.match(/<a href="([^"]*\/jobs\/(\d+)\/[^"]*)"[^>]*>[\s\S]*?<h3[^>]*>([\s\S]*?)<\/h3>/)
    if (!a) continue
    const loc = card.match(/Job Locations<\/span>\s*<span[^>]*>([\s\S]*?)<\/span>/)
    const type = card.match(/Job Type<\/dt>\s*<dd[^>]*><span[^>]*>([\s\S]*?)<\/span>/)
    out.push({ jobId: a[2], title: text(a[3]), url: decodeEntities(a[1]).replace(/[?&]in_iframe=1/, ''), location: loc ? text(loc[1]) : '', type: type ? text(type[1]) : '' })
  }
  return out
}

export function parseIcimsDetail(html: string): { description: string; location: string; postedAt: string | null } | null {
  const d = ldJobPosting(html)
  if (!d) return null
  return { description: htmlToText(String(d.description || '')), location: ldLocation(d), postedAt: typeof d.datePosted === 'string' ? d.datePosted : null }
}

const MAX_PAGES = 3
const MAX_DETAILS = 15

/** iCIMS careers sites. id = the careers host, e.g. careers-novelis.icims.com. Searched by keyword (intern, co-op); the list carries no text. */
export async function fetchIcims(b: Board): Promise<RawJob[]> {
  const host = b.id.replace(/^https?:\/\//, '').replace(/\/.*$/, '')
  const cards = new Map<string, IcimsCard>()
  let failed = 0
  let lastStatus = 0
  const queries = b.queries ?? ['intern', 'co-op']
  for (const q of queries) {
    for (let page = 0; page < MAX_PAGES; page++) {
      const url = new URL(`https://${host}/jobs/search`)
      url.searchParams.set('ss', '1'); url.searchParams.set('searchKeyword', q); url.searchParams.set('in_iframe', '1')
      if (page) url.searchParams.set('pr', String(page))
      const p = await getPage(url.toString())
      const gone = goneReason(p, host)
      if (gone) throw new Error(`gone: ${host} (${gone})`)
      if (p.status < 200 || p.status >= 300) { if (!page) { failed++; lastStatus = p.status } break }
      const fresh = parseIcimsList(p.text).filter(c => !cards.has(c.jobId))
      for (const c of fresh) cards.set(c.jobId, c)
      if (!fresh.length) break
      await new Promise(r => setTimeout(r, 400))
    }
    await new Promise(r => setTimeout(r, 400))
  }
  if (failed === queries.length) throw new Error(`could not read the iCIMS search at ${host} (HTTP ${lastStatus})`)
  const list = [...cards.values()]
  const detail = new Map<string, NonNullable<ReturnType<typeof parseIcimsDetail>>>()
  await pool(list.slice(0, MAX_DETAILS), 3, async c => {
    try { const u = new URL(c.url); u.searchParams.set('in_iframe', '1'); const html = await getHtml(u.toString()); const d = html && parseIcimsDetail(html); if (d) detail.set(c.jobId, d) } catch { /* judged on the title */ }
  })
  return list.map(c => {
    const d = detail.get(c.jobId)
    return {
      id: `icims:${host}:${c.jobId}`, source: 'icims' as const, company: b.company, title: c.title, location: d?.location || c.location,
      url: c.url, applyUrl: c.url, description: d?.description || '', postedAt: d?.postedAt ?? null, big: b.big
    }
  })
}
