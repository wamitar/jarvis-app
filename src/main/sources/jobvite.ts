import type { Board, RawJob } from '../../shared/types'
import { decodeEntities, htmlToText, pool } from './util'
import { getPage, requireBoardPage, ldJobPosting, ldLocation } from './icims'

export interface JobviteRow { code: string; title: string; location: string; category: string }

const flat = (s: string): string => decodeEntities(s.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim().replace(/\s+,/g, ',')

/** Reads the job list page (jobs.jobvite.com/<id>/jobs): one table per category, one row per posting. */
export function parseJobviteList(html: string, id: string): JobviteRow[] {
  const out: JobviteRow[] = []
  const parts = html.split(/<h3 class="h2">/i)
  for (const part of parts.slice(1)) {
    const category = flat(part.slice(0, part.indexOf('</h3>')))
    for (const m of part.matchAll(/<td class="jv-job-list-name">\s*<a href="([^"]*\/job\/([A-Za-z0-9]+))"[^>]*>([\s\S]*?)<\/a>[\s\S]*?<td class="jv-job-list-location">([\s\S]*?)<\/td>/g)) {
      if (!m[1].includes(`/${id}/`) && !m[1].startsWith('/')) continue
      out.push({ code: m[2], title: flat(m[3]), location: flat(m[4]), category })
    }
  }
  return out
}

const INTERNISH = /intern|co-?op|student|apprentic|trainee/i
const MAX_DETAILS = 15

/** Jobvite career sites. id = the company slug (jobs.jobvite.com/<id>). The list has titles and places; text is read for the intern-like postings. */
export async function fetchJobvite(b: Board): Promise<RawJob[]> {
  const html = requireBoardPage(await getPage(`https://jobs.jobvite.com/${encodeURIComponent(b.id)}/jobs`), 'jobs.jobvite.com', `/${b.id}/`)
  const rows = parseJobviteList(html, b.id)
  const want = rows.filter(r => INTERNISH.test(r.title) || INTERNISH.test(r.category)).slice(0, MAX_DETAILS)
  const detail = new Map<string, { description: string; location: string; postedAt: string | null }>()
  // One host serves every Jobvite board, so postings are read one at a time with a pause.
  await pool(want, 1, async r => {
    try {
      await new Promise(res => setTimeout(res, 300))
      const p = await getPage(`https://jobs.jobvite.com/${encodeURIComponent(b.id)}/job/${r.code}`)
      const page = p.status >= 200 && p.status < 300 ? p.text : null
      const d = page && ldJobPosting(page)
      if (d) detail.set(r.code, { description: htmlToText(String(d.description || '')), location: ldLocation(d), postedAt: typeof d.datePosted === 'string' ? d.datePosted : null })
    } catch { /* judged on the title */ }
  })
  return rows.map(r => {
    const d = detail.get(r.code)
    const url = `https://jobs.jobvite.com/${b.id}/job/${r.code}`
    return {
      id: `jobvite:${b.id}:${r.code}`, source: 'jobvite' as const, company: b.company, title: r.title,
      location: d?.location || (/^\d+ locations?$/i.test(r.location) ? '' : r.location), url, applyUrl: `${url}/apply`,
      description: d?.description || '', postedAt: d?.postedAt ?? null, big: b.big
    }
  })
}
