// Checks the ATS readers (iCIMS, Jobvite, Recruitee, Breezy, Personio) against saved sample payloads. No network.
// Run: node --no-warnings --import ./scripts/resolve-ts.mjs scripts/test-ats-readers.ts
import { readFileSync } from 'node:fs'
import { parseIcimsList, parseIcimsDetail, fetchIcims, goneReason } from '../src/main/sources/icims.ts'
import { fetchJobvite } from '../src/main/sources/jobvite.ts'
import { fetchRecruitee } from '../src/main/sources/recruitee.ts'
import { fetchBreezy } from '../src/main/sources/breezy.ts'
import { fetchPersonio } from '../src/main/sources/personio.ts'
import { parseJobviteList } from '../src/main/sources/jobvite.ts'
import { ldJobPosting } from '../src/main/sources/icims.ts'
import { parseRecruitee } from '../src/main/sources/recruitee.ts'
import { parseBreezy } from '../src/main/sources/breezy.ts'
import { parsePersonio } from '../src/main/sources/personio.ts'
import { parseMeta, parseIbm } from '../src/main/sources/meta-ibm.ts'

let bad = 0
const check = (name: string, got: unknown, want: unknown): void => { const ok = JSON.stringify(got) === JSON.stringify(want); if (!ok) bad++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : ` -> got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`}`) }
const fx = (n: string): string => readFileSync(new URL(`./fixtures/ats/${n}`, import.meta.url), 'utf8')
const b = (id: string) => ({ company: 'Acme', id, big: false })

// iCIMS
const ic = parseIcimsList(fx('icims-list.html'))
check('icims: 3 cards', ic.length, 3)
check('icims: ids', ic.map(c => c.jobId), ['60401', '58520', '53270'])
check('icims: title', ic[1].title, 'Process Engineering Intern')
check('icims: url without iframe flag', ic[0].url, 'https://careers-novelis.icims.com/jobs/60401/global-procurement-co-op/job')
check('icims: location', ic[0].location, 'US-GA-Atlanta')
check('icims: job type', ic[0].type, 'Cooperative')
const icd = parseIcimsDetail(fx('icims-job.html'))
check('icims: detail location', icd?.location, 'Atlanta, GA, US')
check('icims: detail posted', icd?.postedAt, '2026-11-30T05:00:00.000Z')
check('icims: detail text', icd?.description.startsWith('Position Overview'), true)
check('icims: detail has no markup', /<|&nbsp;/.test(icd?.description || ''), false)
check('icims: empty page', parseIcimsList('<html></html>'), [])

// Jobvite
const jv = parseJobviteList(fx('jobvite-list.html'), 'src-inc')
check('jobvite: rows found', jv.length > 3, true)
check('jobvite: first row', jv[0], { code: 'o0W4Afwk', title: 'Cost & Pricing Specialist', location: '2 Locations', category: 'Accounting/Finance/Cost Estimating' })
const intern = jv.find(r => r.code === 'on4GAfwr')
check('jobvite: intern row', intern, { code: 'on4GAfwr', title: 'Engineering Intern (Summer 2027)', location: 'Syracuse, New York', category: 'Co-Ops/Internship' })
const jvd = ldJobPosting(fx('jobvite-job.html'))
check('jobvite: ld+json title', jvd?.title, 'Engineering Intern (Summer 2027)')
check('jobvite: ld+json posted', jvd?.datePosted, '2026-08-20')

// Recruitee
const rt = parseRecruitee(JSON.parse(fx('recruitee.json')), b('bunq'))
check('recruitee: 3 offers', rt.length, 3)
check('recruitee: id', rt[0].id, 'recruitee:bunq:2844268')
check('recruitee: title', rt[0].title, 'Branch Manager France & Italy')
check('recruitee: location', rt[0].location, 'Paris, Île-de-France, France')
check('recruitee: url', rt[0].url, 'https://careers.bunq.com/o/branch-manager-france-italy')
check('recruitee: apply url', rt[0].applyUrl, 'https://careers.bunq.com/o/branch-manager-france-italy/c/new')
check('recruitee: posted', rt[0].postedAt, '2026-11-27T15:40:24.000Z')
check('recruitee: text is plain', /<[a-z]/.test(rt[0].description) || rt[0].description.length < 50, false)

// Breezy
const bz = parseBreezy(JSON.parse(fx('breezy.json')), b('breezy'))
check('breezy: id', bz[0].id, 'breezy:breezy:98323abf2296')
check('breezy: title', bz[0].title, 'Employee #12')
check('breezy: location', bz[0].location, 'Chaos, FL')
check('breezy: url', bz[0].url, 'https://breezy.breezy.hr/p/98323abf2296-employee-12')
check('breezy: posted', bz[0].postedAt, '2024-02-15T14:37:22.684Z')
check('breezy: not an array', parseBreezy({} as never, b('x')), [])

// Personio
const pe = parsePersonio(fx('personio.xml'), b('hako-gmbh'))
check('personio: 2 positions', pe.length, 2)
check('personio: id', pe[0].id, 'personio:hako-gmbh:2884784')
check('personio: title', pe[0].title, 'Anwendungstechniker (m/w/d) für autonome Reinigungsmaschinen und Robotik')
check('personio: location', pe[0].location, 'Hako GmbH - Niederlassung Hamburg-Bremen')
check('personio: url', pe[0].url, 'https://hako-gmbh.jobs.personio.de/job/2884784')
check('personio: text has section', pe[0].description.includes('Wir suchen'), true)
check('personio: text is plain', /<[a-z]|CDATA/.test(pe[0].description), false)
check('personio: posted is a date', typeof pe[0].postedAt === 'string' || pe[0].postedAt === null, true)
check('personio: error page is not a feed', parsePersonio('<html>404</html>', b('x')), [])

// Recruitee: offers without a slug are skipped
check('recruitee: no slug skipped', parseRecruitee({ offers: [{ id: 1, title: 'x' }, { id: 2, title: 'y', slug: 'y' }] }, b('a')).map(j => j.id), ['recruitee:a:2'])

// ld+json variants
const ld = (attr: string, body: string): string => `<script ${attr}>${body}</script>`
check('ld: single quotes', ldJobPosting(ld("type='application/ld+json'", '{"@type":"JobPosting","title":"A"}'))?.title, 'A')
check('ld: raw newline in a string', ldJobPosting(ld('type="application/ld+json"', '{"@type":"JobPosting","title":"A\nB","description":"x\ty"}'))?.title, 'A B')
check('ld: @graph', ldJobPosting(ld('type="application/ld+json"', '{"@context":"x","@graph":[{"@type":"Organization"},{"@type":"JobPosting","title":"G"}]}'))?.title, 'G')
check('ld: top-level array', ldJobPosting(ld('type="application/ld+json"', '[{"@type":"WebSite"},{"@type":"JobPosting","title":"R"}]'))?.title, 'R')
check('ld: none', ldJobPosting('<html></html>'), null)

// "gone" classification (pure)
check('gone: 404', !!goneReason({ status: 404, url: 'https://x.recruitee.com/api/offers/' }, 'x.recruitee.com'), true)
check('gone: 410', !!goneReason({ status: 410, url: 'https://x.icims.com/jobs' }, 'x.icims.com'), true)
check('gone: off-host redirect', !!goneReason({ status: 200, url: 'https://www.jobvite.com/support/job-seeker-support?invalid=1' }, 'jobs.jobvite.com', '/acme/'), true)
check('gone: wrong path on same host', !!goneReason({ status: 200, url: 'https://jobs.jobvite.com/' }, 'jobs.jobvite.com', '/acme/'), true)
check('alive: 200 on board', goneReason({ status: 200, url: 'https://jobs.jobvite.com/acme/jobs' }, 'jobs.jobvite.com', '/acme/'), null)
check('alive: 500', goneReason({ status: 500, url: 'https://x.breezy.hr/json' }, 'x.breezy.hr'), null)
check('alive: 403', goneReason({ status: 403, url: 'https://x.breezy.hr/json' }, 'x.breezy.hr'), null)

// "gone" through the fetchers, with a mocked fetch
type Reply = { status: number; url?: string; body?: string }
let reply: (url: string) => Reply = () => ({ status: 404 })
globalThis.fetch = (async (input: unknown) => {
  const url = String(input), r = reply(url)
  const out = new Response(r.body ?? '', { status: r.status })
  Object.defineProperty(out, 'url', { value: r.url ?? url })
  return out
}) as typeof fetch
const outcome = async (f: () => Promise<unknown>): Promise<string> => { try { await f(); return 'ok' } catch (e) { return (e as Error).message } }
const goneMsg = (m: string): boolean => m.startsWith('gone:')
const bd = (ats: string, id: string) => ({ company: 'Acme', ats, id, big: false }) as never

reply = () => ({ status: 404, body: '<html>nope</html>' })
check('fetch gone: recruitee 404', goneMsg(await outcome(() => fetchRecruitee(bd('recruitee', 'zz')))), true)
check('fetch gone: breezy 404', goneMsg(await outcome(() => fetchBreezy(bd('breezy', 'zz')))), true)
check('fetch gone: personio .de and .com missing', goneMsg(await outcome(() => fetchPersonio(bd('personio', 'zz')))), true)
check('fetch gone: icims 404', goneMsg(await outcome(() => fetchIcims(bd('icims', 'careers-zz.icims.com')))), true)
check('fetch gone: jobvite 404', goneMsg(await outcome(() => fetchJobvite(bd('jobvite', 'zz')))), true)
reply = u => ({ status: 200, url: 'https://www.jobvite.com/support/job-seeker-support?invalid=1', body: '<html></html>' })
check('fetch gone: jobvite support-page redirect', goneMsg(await outcome(() => fetchJobvite(bd('jobvite', 'zz')))), true)
reply = () => ({ status: 200, url: 'https://www.example.com/careers', body: '<html></html>' })
check('fetch gone: icims off-host redirect', goneMsg(await outcome(() => fetchIcims(bd('icims', 'careers-zz.icims.com')))), true)
reply = () => ({ status: 200, body: '<html>web page</html>' })
check('fetch gone: recruitee answers HTML', goneMsg(await outcome(() => fetchRecruitee(bd('recruitee', 'zz')))), true)
check('fetch gone: breezy answers HTML', goneMsg(await outcome(() => fetchBreezy(bd('breezy', 'zz')))), true)
reply = () => ({ status: 503 })
for (const [n, f] of [['recruitee', () => fetchRecruitee(bd('recruitee', 'zz'))], ['breezy', () => fetchBreezy(bd('breezy', 'zz'))], ['personio', () => fetchPersonio(bd('personio', 'zz'))],
  ['jobvite', () => fetchJobvite(bd('jobvite', 'zz'))], ['icims', () => fetchIcims(bd('icims', 'careers-zz.icims.com'))]] as const) {
  const m = await outcome(f)
  check(`fetch not gone: ${n} 503`, m !== 'ok' && !goneMsg(m), true)
}
reply = () => ({ status: 504, body: '<H1>504 Gateway Timeout ERROR</H1>' })
check('fetch not gone: icims 504 names the status', await outcome(() => fetchIcims(bd('icims', 'careers-zz.icims.com'))), 'could not read the iCIMS search at careers-zz.icims.com (HTTP 504)')
reply = () => ({ status: 403 })
check('fetch not gone: recruitee 403', goneMsg(await outcome(() => fetchRecruitee(bd('recruitee', 'zz')))), false)
reply = u => u.endsWith('.de/xml') ? { status: 503 } : { status: 404 }
check('fetch not gone: personio .de 503 + .com 404', goneMsg(await outcome(() => fetchPersonio(bd('personio', 'zz')))), false)
reply = u => u.includes('.de/') ? { status: 404 } : { status: 200, body: fx('personio.xml') }
check('fetch ok: personio falls back to .com', (await fetchPersonio(bd('personio', 'hako-gmbh'))).length, 2)
reply = () => ({ status: 200, body: fx('recruitee.json') })
check('fetch ok: recruitee', (await fetchRecruitee(bd('recruitee', 'bunq'))).length, 3)

// Meta (GraphQL job_search) and IBM (search/api/v2): trimmed samples of the live answers, 2026-12-18
const meta = parseMeta({ data: { job_search: [
  { id: '1763344164969127', title: 'Structural Design Engineer - FEA (Intern)', locations: ['Sunnyvale, CA', 'Redmond, WA'], teams: ['AR/VR', 'Internship - Engineering, Tech & Design'], sub_teams: ['Engineering', 'Hardware'] },
  { id: '2271558583687956', title: 'Optical Engineering Intern - Camera', locations: ['Sunnyvale, CA'], teams: ['AR/VR'], sub_teams: ['Hardware'] },
  { id: '777', title: 'Mechanical Design Engineer', locations: ['Menlo Park, CA'], teams: ['Infrastructure'], sub_teams: [] },
  { id: '888', title: 'Data Center Technician', locations: ['Fort Worth, TX'], teams: ['Internship - Data Centers'], sub_teams: [] },
  { title: 'No id', locations: [] }
] } }, { ...b('metacareers.com'), ats: 'meta' as const })
check('meta: keeps student roles only (title or Internship team)', meta.map(j => j.id), ['meta:meta:1763344164969127', 'meta:meta:2271558583687956', 'meta:meta:888'])
check('meta: location joined', meta[0].location, 'Sunnyvale, CA / Redmond, WA')
check('meta: url', meta[0].url, 'https://www.metacareers.com/jobs/1763344164969127')
check('meta: teams stand in for the description', meta[0].description, 'Teams: AR/VR, Internship - Engineering, Tech & Design\nSub-teams: Engineering, Hardware')
check('meta: source', meta[0].source, 'meta')
check('ibm: source', parseIbm({ hits: { hits: [{ _source: { url: 'https://careers.ibm.com/careers/JobDetail?jobId=9', title: 'X Intern' } }] } }, { ...b('ibm.com'), ats: 'ibm' as const })[0].source, 'ibm')
check('meta: empty answer', parseMeta({}, { ...b('x'), ats: 'meta' as const }).length, 0)
const ibm = parseIbm({ hits: { hits: [
  { _id: 'a', _source: { url: 'https://careers.ibm.com/careers/JobDetail?jobId=129790', title: 'Procurement Intern: 2027', description: 'A motivated student.', field_keyword_08: 'Enterprise Operations', field_keyword_17: 'Hybrid', field_keyword_18: 'Internship', field_keyword_19: 'Research Triangle Park, US' } },
  { _id: 'b', _source: { url: 'https://careers.ibm.com/careers/JobDetail?jobId=5', title: 'Senior Developer', field_keyword_18: 'Professional' } },
  { _id: 'c', _source: { url: 'https://careers.ibm.com/careers/JobDetail?jobId=6', title: 'Associate Engineer', field_keyword_18: 'Internship' } },
  { _id: 'd', _source: { url: 'https://careers.ibm.com/careers/search', title: 'Intern landing page' } }
] } }, { ...b('ibm.com'), ats: 'ibm' as const })
check('ibm: ids (non-student and id-less rows dropped)', ibm.map(j => j.id), ['ibm:ibm:129790', 'ibm:ibm:6'])
check('ibm: location', ibm[0].location, 'Research Triangle Park, US')
check('ibm: description holds the category', /Category: Enterprise Operations/.test(ibm[0].description), true)

// Workday boards skipped by the 12-hour rule are reported as skipped, with the count of their last real read
{
  const { fetchAll, workdayCountKey } = await import('../src/main/sources/index.ts')
  const key = 'workday:globalhr|wd5|REC_RTX_Ext_Gateway'
  process.env.IH_ONLY_BOARDS = 'globalhr'
  const r = await fetchAll({ customBoards: [], useSimplify: false } as never, () => {}, { [key]: Date.now(), [workdayCountKey(key)]: 176 })
  check('fetchAll: recent Workday board is skipped, not an error', r.errors, [])
  check('fetchAll: skipped note and last count', r.skipped.map(s => [s.note, s.lastRead]), [['read recently', 176]])
  delete process.env.IH_ONLY_BOARDS
}

console.log(bad ? `\n${bad} FAILED` : '\nall ok')
process.exit(bad ? 1 : 0)
