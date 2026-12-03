import type { Board, RawJob } from '../../shared/types'
import { decodeEntities, htmlToText } from './util'
import { getPage, goneReason } from './icims'

const tag = (s: string, name: string): string => {
  const m = s.match(new RegExp(`<${name}>([\\s\\S]*?)</${name}>`))
  if (!m) return ''
  const v = m[1].trim()
  const c = v.match(/^<!\[CDATA\[([\s\S]*?)\]\]>$/)
  return c ? c[1] : decodeEntities(v)
}

/** Reads Personio's XML job feed (<workzag-jobs><position>...). `host` is e.g. acme.jobs.personio.de. */
export function parsePersonio(xml: string, b: Pick<Board, 'company' | 'id' | 'big'>, host = `${b.id}.jobs.personio.de`): RawJob[] {
  const out: RawJob[] = []
  for (const m of xml.matchAll(/<position>([\s\S]*?)<\/position>/g)) {
    const p = m[1]
    const id = tag(p, 'id')
    if (!id) continue
    const extra = [...(p.match(/<additionalOffices>([\s\S]*?)<\/additionalOffices>/)?.[1] || '').matchAll(/<office>([\s\S]*?)<\/office>/g)].map(x => decodeEntities(x[1].trim()))
    const offices = [tag(p, 'office'), ...extra].filter(Boolean)
    const body = [...p.matchAll(/<jobDescription>([\s\S]*?)<\/jobDescription>/g)].map(d => {
      const name = tag(d[1], 'name'), value = tag(d[1], 'value')
      return `${name ? `<h3>${name}</h3>` : ''}${value}`
    }).join('<br/>')
    const url = `https://${host}/job/${id}`
    const created = tag(p, 'createdAt')
    out.push({
      id: `personio:${b.id}:${id}`, source: 'personio' as const, company: b.company, title: tag(p, 'name'), location: offices.join('; '),
      url, applyUrl: `${url}#apply`, description: htmlToText(body), postedAt: created && !isNaN(Date.parse(created)) ? new Date(created).toISOString() : null, big: b.big
    })
  }
  return out
}

/** Personio career sites. id = the subdomain; the feed is at <id>.jobs.personio.de/xml (or .com for some accounts). */
export async function fetchPersonio(b: Board): Promise<RawJob[]> {
  let failure: Error | null = null
  for (const tld of ['de', 'com']) {
    const host = `${b.id}.jobs.personio.${tld}`
    try {
      const p = await getPage(`https://${host}/xml`, 'application/xml,text/xml')
      if (goneReason(p, host)) continue
      if (p.status < 200 || p.status >= 300) { failure ??= new Error(`${p.status} from ${host}`); continue }
      if (p.text.includes('<workzag-jobs')) return parsePersonio(p.text, b, host)
    } catch (e) { failure ??= e as Error }
  }
  // Both addresses missing (and no other trouble): the board is gone.
  throw failure ?? new Error(`gone: ${b.id}.jobs.personio.de and .com (no job feed)`)
}
