import type { Board, RawJob } from '../../shared/types'
import { htmlToText } from './util'
import { getPage, requireBoardPage } from './icims'

interface RtOffer {
  id: number; title?: string; slug?: string; location?: string; city?: string; country?: string; description?: string; requirements?: string
  careers_url?: string; careers_apply_url?: string; published_at?: string; status?: string; remote?: boolean
}

export function parseRecruitee(data: { offers?: RtOffer[] }, b: Pick<Board, 'company' | 'id' | 'big'>): RawJob[] {
  return (data.offers || []).filter(o => o.slug && (!o.status || o.status === 'published')).map(o => {
    const url = o.careers_url || `https://${b.id}.recruitee.com/o/${o.slug}`
    const iso = o.published_at ? o.published_at.replace(' UTC', 'Z').replace(' ', 'T') : ''
    return {
      id: `recruitee:${b.id}:${o.id}`, source: 'recruitee' as const, company: b.company, title: (o.title || '').trim(),
      location: o.location || [o.city, o.country].filter(Boolean).join(', ') || (o.remote ? 'Remote' : ''), url, applyUrl: o.careers_apply_url || url,
      description: htmlToText([o.description, o.requirements].filter(Boolean).join('<br/>')), postedAt: iso && !isNaN(Date.parse(iso)) ? new Date(iso).toISOString() : null, big: b.big
    }
  })
}

/** Recruitee career sites. id = the subdomain (company.recruitee.com). The public list already carries the full text. */
export async function fetchRecruitee(b: Board): Promise<RawJob[]> {
  const host = `${b.id}.recruitee.com`
  const text = requireBoardPage(await getPage(`https://${host}/api/offers/`, 'application/json'), host)
  let data: { offers?: RtOffer[] }
  try { data = JSON.parse(text) } catch { throw new Error(`gone: ${host} (answered a web page, not the offers list)`) }
  return parseRecruitee(data, b)
}
