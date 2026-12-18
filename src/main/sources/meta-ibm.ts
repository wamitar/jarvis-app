// Meta and IBM run their own careers sites. Both are read through the public search call the site's own page makes:
// Meta's jobs page asks https://www.metacareers.com/graphql, IBM's asks https://www-api.ibm.com/search/api/v2.
// No login, no CAPTCHA, no browser needed (checked live 2026-12-18). Tesla is not here: tesla.com answers "Access Denied" to
// plain requests and to headless Chrome alike, and getting past that would mean disguising the reader, which this app does not do.
import type { Board, RawJob } from '../../shared/types'
import { UA, getJson, htmlToText } from './util'
import { searchTerms, type SearchTerms } from '../../shared/fields'
import { activeRules } from '../filter'

const terms = (): SearchTerms => { const r = activeRules(); return searchTerms(r.field || 'other', r.keywords) }

// ---------------------------------------------------------------------------------------------- Meta

interface MetaJob { id?: string; title?: string; locations?: string[]; teams?: string[]; sub_teams?: string[] }

/** Meta's search answers with every posting that matches a word, and "co-op" matches almost everything: keep student roles only. */
const STUDENT = /\b(intern|internship|co-?op|student|placement|apprentice)\b/i

export function parseMeta(data: { data?: { job_search?: MetaJob[] } }, b: Board): RawJob[] {
  const out: RawJob[] = []
  for (const j of data.data?.job_search || []) {
    const title = (j.title || '').trim()
    if (!j.id || !title) continue
    if (!STUDENT.test(title) && !(j.teams || []).some(t => /^internship/i.test(t))) continue
    const url = `https://www.metacareers.com/jobs/${j.id}`
    out.push({
      id: `meta:meta:${j.id}`, source: 'meta', company: b.company, title, location: (j.locations || []).join(' / '), url, applyUrl: url,
      // The list has no description; the teams stand in so the filter can tell a hardware role from a software one.
      description: [`Teams: ${(j.teams || []).join(', ')}`, `Sub-teams: ${(j.sub_teams || []).join(', ')}`].join('\n'), postedAt: null, big: b.big
    })
  }
  return out
}

// The user chose to allow a browser-style User-Agent for reading Meta's public job listings, but only as a second try:
// the app's own honest one is used first. Nothing else is disguised, and no CAPTCHA, login or proxy is involved.
const META_BROWSER_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) internship-hunter'
/** Which User-Agent the last successful Meta read used ('app' or 'browser'); for smoke tests. */
export let lastMetaUa = ''

async function readMeta(b: Board, ua: string): Promise<RawJob[]> {
  const headers = { ...UA, 'user-agent': ua }
  // The jobs page hands out a short-lived token (LSD) that the search call must echo back.
  const page = await fetch('https://www.metacareers.com/jobsearch/?q=intern', { headers, signal: AbortSignal.timeout(25_000) })
  if (!page.ok) throw new Error(`${page.status} from metacareers.com`)
  const lsd = (await page.text()).match(/"LSD",\[\],\{"token":"([^"]+)"/)?.[1]
  if (!lsd) throw new Error('Meta careers page layout changed (no token)')
  const seen = new Map<string, RawJob>()
  const queries = [...new Set(['intern', ...terms().amazon.filter(q => !/^co-?op$/i.test(q))])].slice(0, 6)
  for (const q of queries) {
    const body = new URLSearchParams({
      lsd, doc_id: '9114524511922157', fb_api_req_friendly_name: 'CareersJobSearchResultsDataQuery',
      variables: JSON.stringify({ search_input: { q, divisions: [], offices: [], roles: [], leadership_levels: [], saved_jobs: [], saved_searches: [], sub_teams: [], teams: [], is_leadership: false, is_remote_only: false, sort_by_new: false, results_per_page: null } })
    })
    const d = await getJson<{ data?: { job_search?: MetaJob[] }; errors?: { message?: string }[] }>('https://www.metacareers.com/graphql', {
      method: 'POST', headers: { ...headers, 'content-type': 'application/x-www-form-urlencoded', 'x-fb-lsd': lsd }, body: body.toString()
    })
    if (!d.data?.job_search) throw new Error(`Meta search call changed${d.errors?.[0]?.message ? `: ${d.errors[0].message.slice(0, 80)}` : ''}`)
    for (const j of parseMeta(d, b)) seen.set(j.id, j)
  }
  return [...seen.values()]
}

export async function fetchMeta(b: Board): Promise<RawJob[]> {
  try { const r = await readMeta(b, UA['user-agent']); lastMetaUa = 'app'; return r } catch (first) {
    try { const r = await readMeta(b, META_BROWSER_UA); lastMetaUa = 'browser'; return r } catch (second) {
      throw new Error(`Meta refuses the app's reader (${(first as Error).message}; then ${(second as Error).message})`)
    }
  }
}

// ---------------------------------------------------------------------------------------------- IBM

interface IbmHit { _id?: string; _source?: { url?: string; title?: string; description?: string; field_keyword_18?: string; field_keyword_19?: string; field_keyword_08?: string; field_keyword_17?: string } }

export function parseIbm(data: { hits?: { hits?: IbmHit[] } }, b: Board): RawJob[] {
  const out: RawJob[] = []
  for (const h of data.hits?.hits || []) {
    const s = h._source || {}
    const jobId = s.url?.match(/jobId=(\d+)/)?.[1]
    const title = (s.title || '').trim()
    if (!jobId || !title) continue
    if (!STUDENT.test(title) && !/intern|co-?op|student/i.test(s.field_keyword_18 || '')) continue
    out.push({
      id: `ibm:ibm:${jobId}`, source: 'ibm', company: b.company, title, location: s.field_keyword_19 || '', url: s.url!, applyUrl: s.url!,
      description: htmlToText([s.description, s.field_keyword_08 ? `Category: ${s.field_keyword_08}` : '', s.field_keyword_18 ? `Type: ${s.field_keyword_18}` : '', s.field_keyword_17 ? `Work mode: ${s.field_keyword_17}` : ''].filter(Boolean).join('<br/>')),
      postedAt: null, big: b.big
    })
  }
  return out
}

export async function fetchIbm(b: Board): Promise<RawJob[]> {
  const seen = new Map<string, RawJob>()
  for (const q of ['intern', 'co-op', 'student']) {
    for (let from = 0; from < 300; from += 100) {
      const d = await getJson<{ hits?: { total?: { value?: number }; hits?: IbmHit[] } }>('https://www-api.ibm.com/search/api/v2', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          appId: 'careers', scopes: ['careers2'], size: 100, from, lang: 'zz', localeSelector: {}, sm: { query: q, lang: 'en' },
          query: { bool: { must: [{ simple_query_string: { query: q, fields: ['keywords^1', 'body^1', 'url^2', 'description^2', 'h1s_content^2', 'title^2', 'h2s_content^2', 'h3s_content^2'] } }] } },
          _source: ['_id', 'title', 'url', 'description', 'language', 'field_keyword_17', 'field_keyword_08', 'field_keyword_18', 'field_keyword_19']
        })
      })
      const hits = d.hits?.hits || []
      for (const j of parseIbm(d, b)) seen.set(j.id, j)
      if (hits.length < 100 || from + hits.length >= (d.hits?.total?.value || 0)) break
    }
  }
  return [...seen.values()]
}
