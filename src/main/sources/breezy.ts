import type { Board, RawJob } from '../../shared/types'
import { htmlToText, pool } from './util'
import { getHtml, getPage, ldJobPosting, requireBoardPage } from './icims'

interface BzJob {
  id: string; friendly_id?: string; name?: string; url?: string; published_date?: string; type?: { name?: string }; department?: string
  location?: { name?: string; is_remote?: boolean; city?: string; country?: { name?: string } }
}

export function parseBreezy(data: BzJob[], b: Pick<Board, 'company' | 'id' | 'big'>): RawJob[] {
  return (Array.isArray(data) ? data : []).map(j => {
    const url = j.url || `https://${b.id}.breezy.hr/p/${j.friendly_id || j.id}`
    const loc = j.location?.name || [j.location?.city, j.location?.country?.name].filter(Boolean).join(', ') || (j.location?.is_remote ? 'Remote' : '')
    return {
      id: `breezy:${b.id}:${j.id}`, source: 'breezy' as const, company: b.company, title: (j.name || '').trim(), location: loc, url, applyUrl: url,
      description: [j.type?.name, j.department].filter(Boolean).join(' · '), postedAt: j.published_date && !isNaN(Date.parse(j.published_date)) ? new Date(j.published_date).toISOString() : null, big: b.big
    }
  })
}

const INTERNISH = /intern|co-?op|student|apprentic|trainee/i
const MAX_DETAILS = 15

/** Breezy HR career sites. id = the subdomain (company.breezy.hr). The list has no text; it is read from the posting page for intern-like postings. */
export async function fetchBreezy(b: Board): Promise<RawJob[]> {
  const host = `${b.id}.breezy.hr`
  const text = requireBoardPage(await getPage(`https://${host}/json`, 'application/json'), host)
  let data: BzJob[]
  try { data = JSON.parse(text) } catch { throw new Error(`gone: ${host} (answered a web page, not the job list)`) }
  const jobs = parseBreezy(data, b)
  await pool(jobs.filter(j => INTERNISH.test(j.title)).slice(0, MAX_DETAILS), 3, async j => {
    try {
      const page = await getHtml(j.url)
      const d = page && ldJobPosting(page)
      if (d && d.description) j.description = htmlToText(String(d.description))
    } catch { /* judged on the title */ }
  })
  return jobs
}
