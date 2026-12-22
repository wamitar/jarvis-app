// Checks how the three GitHub Canadian-internship lists become jobs. No network.
// Run: node --no-warnings --import ./scripts/resolve-ts.mjs scripts/test-canada-lists.ts
import { parseCoawp, parseFrogg, parseNegarReadme, type ListOpts } from '../src/main/sources/canada-lists.ts'
import type { RawJob } from '../src/shared/types.ts'
import { RELEVANT } from '../src/main/sources/simplify.ts'

let bad = 0
const check = (name: string, got: unknown, want: unknown): void => { const ok = JSON.stringify(got) === JSON.stringify(want); if (!ok) bad++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : ` -> got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`}`) }

const NOW = Date.parse('2026-12-22T12:00:00Z')
const opts: ListOpts = { relevant: t => RELEVANT.test(t), majors: ['mechanical_engineering', 'other_engineering', 'any'], now: NOW }
const OR = 'https://emit.fa.ca3.oraclecloud.com/hcmUI/CandidateExperience/en/sites/CX_2001/job/101384'

const coawp = [
  { company: 'WSP', title: 'Civil Engineering, Intern', locations: ['Thornhill, ON'], majors: ['civil_engineering', 'other_engineering'], posted: '2026-12-21', apply_url: OR },
  { company: 'Acme Corp', title: 'Marketing Intern', locations: ['Calgary, AB'], majors: ['business'], posted: '2026-12-21', apply_url: 'https://acme.example/jobs/1' },
  { company: 'Acme Corp', title: 'Mechanical Design Intern', locations: ['Calgary, AB', 'Remote'], majors: ['mechanical_engineering'], posted: '2026-12-20', apply_url: 'https://acme.example/jobs/2?utm_source=x' },
  { company: 'Old Co', title: 'Mechanical Intern', locations: ['Toronto, ON'], majors: ['mechanical_engineering'], posted: '2026-06-01', apply_url: 'https://old.example/1' },
  { company: 'Stripe', title: 'Hardware Intern', locations: ['Toronto, ON'], majors: [], posted: '2026-12-10', apply_url: 'https://job-boards.greenhouse.io/stripe/jobs/555?gh_src=a' },
  { company: 'NoLink', title: 'Mechanical Intern', locations: ['Toronto, ON'], majors: ['mechanical_engineering'], posted: '2026-12-10', apply_url: '' }
]
const c = parseCoawp(coawp, opts)
check('coawp count', c.length, 3)
check('coawp oracle id', [c[0].id, c[0].source, c[0].location], ['oracle:emit:101384', 'oracle', 'Thornhill, ON'])
check('coawp oracle detailUrl', c[0].detailUrl, 'https://emit.fa.ca3.oraclecloud.com/hcmRestApi/resources/latest/recruitingCEJobRequisitionDetails?expand=all&onlyData=true&finder=ById;Id=%22101384%22,siteNumber=CX_2001')
check('coawp major-only match kept (civil via other_engineering)', c[0].title, 'Civil Engineering, Intern')
check('coawp non-relevant dropped', c.some(j => j.title === 'Marketing Intern'), false)
check('coawp ghlist id', [c[1].source, /^ghlist:acme:[0-9a-f]{10}$/.test(c[1].id), c[1].url], ['ghlist', true, 'https://acme.example/jobs/2'])
check('coawp location gets Canada', c[1].location, 'Calgary, AB; Remote, Canada')
check('coawp old dropped', c.some(j => j.company === 'Old Co'), false)
check('coawp greenhouse = curated id', [c[2].id, c[2].source], ['greenhouse:stripe:555', 'greenhouse'])
check('coawp postedAt', c[2].postedAt, '2026-12-10T12:00:00.000Z')
check('coawp description empty', c[0].description, '')
check('coawp stable id', parseCoawp(coawp, opts)[1].id, c[1].id)

const frogg = [
  { company: 'Acme Corp', role: 'Mechanical Design Intern', location: 'Calgary, AB, Canada', link: 'https://acme.example/jobs/2', date_posted: '2026-12-19', status: 'open' },
  { company: 'Shop', role: 'Robotics Intern', location: 'Edmonton, AB, Canada', link: 'https://jobs.lever.co/shop/0a1b2c3d-0000-1111-2222-333344445555', date_posted: '2026-12-19', status: 'open' },
  { company: 'Shut', role: 'Mechanical Intern', location: 'Toronto, ON, Canada', link: 'https://shut.example/1', date_posted: '2026-12-19', status: 'closed' },
  { company: 'Web', role: 'Frontend Intern', location: 'Toronto, ON, Canada', link: 'https://web.example/1', date_posted: '2026-12-19', status: 'open' },
  { company: 'Amii', role: 'Mechatronics Resident', location: 'Edmonton, AB, Canada', link: 'https://amii.bamboohr.com/careers/260/', date_posted: '2026-12-18', status: 'open' }
]
const f = parseFrogg(frogg, opts)
check('frogg ids', f.map(j => j.id), ['ghlist:acme:' + c[1].id.split(':')[2], 'lever:shop:0a1b2c3d-0000-1111-2222-333344445555', 'bamboohr:amii:260'])
check('frogg bamboo', [f[2].url, f[2].detailUrl, f[2].source], ['https://amii.bamboohr.com/careers/260', 'https://amii.bamboohr.com/careers/260/detail', 'bamboohr'])
check('frogg keeps location', f[0].location, 'Calgary, AB, Canada')
check('frogg same url across lists = same id', f[0].id, c[1].id)

const md = `# Canadian Tech Internships
| Company | Role | Location | Apply | Date Posted |
|--------|------|----------|:-----:|--------------|
| Amazon | Mechanical Hardware Intern (Summer 2027) | Vancouver, BC | [![Apply](https://img.shields.io/badge/-Apply-blue?style=for-the-badge)](https://amazon.jobs/en/jobs/10633697/x) | Dec 18, 2026 |
| ↳ | Robotics Co-op | Toronto, ON | [![Apply](https://img.shields.io/badge/-Apply-blue?style=for-the-badge)](https://amazon.jobs/en/jobs/2/y) | Dec 1, 2026 |
| GE Aerospace | Mechanical Intern | Bromont, QC | Closed🔒 | Dec 17, 2026 |
| Intelcom \\| Dragonfly | Mechanical Intern | Montreal, QC | [![Apply](https://img.shields.io/badge/-Apply-blue?style=for-the-badge)](https://intelcom.example/j/1) | Dec 15, 2026 |
| Foo | Software Developer Intern | Toronto, ON | [![Apply](https://img.shields.io/badge/-Apply-blue?style=for-the-badge)](https://foo.example/1) | Dec 15, 2026 |
| Stale | Mechanical Intern | Toronto, ON | [![Apply](https://img.shields.io/badge/-Apply-blue?style=for-the-badge)](https://stale.example/1) | Aug 1, 2026 |
| Eaton | Mechanical Intern | Burlington, ON | [![Apply](https://img.shields.io/badge/-Apply-blue?style=for-the-badge)](https://rbc.wd3.myworkdayjobs.com/Ext/job/TORONTO/Intern_R-1) | Dec 18, 2026 |
`
const n = parseNegarReadme(md, opts)
check('negar rows', n.map(j => j.company), ['Amazon', 'Amazon', 'Intelcom | Dragonfly', 'Eaton'])
check('negar ↳ keeps company, title', n[1].title, 'Robotics Co-op')
check('negar location', n[0].location, 'Vancouver, BC')
check('negar postedAt', n[0].postedAt, '2026-12-18T12:00:00.000Z')
check('negar workday id', [n[3].id, n[3].source], ['workday:rbc:Intern_R-1', 'workday'])
check('negar ghlist source', [n[0].source, n[0].id.startsWith('ghlist:amazon:')], ['ghlist', true])
check('negar escaped pipe company key', /^ghlist:intelcom-dragonfly:[0-9a-f]{10}$/.test(n[2].id), true)

// URL normalising
const one = (url: string, company = 'Zed Ltd'): RawJob => parseFrogg([{ company, role: 'Mechanical Intern', location: 'Toronto, ON', link: url, date_posted: '2026-12-19', status: 'open' }], opts)[0]
check('tracking utm first and later', one('https://zed.example/job?utm_source=gh&id=5&utm_medium=x&ref=a&gh_src=b').url, 'https://zed.example/job?id=5')
check('source=careers kept', one('https://zed.example/job?source=careers&id=5').url, 'https://zed.example/job?source=careers&id=5')
check('trailing slash / fragment / host case same id', new Set(['https://zed.example/job/1', 'https://ZED.example/job/1/', 'https://zed.example/job/1#apply', 'https://zed.example/job/1/?utm_source=x'].map(u => one(u).id)).size, 1)
check('different params differ', one('https://zed.example/job?id=1').id === one('https://zed.example/job?id=2').id, false)
check('oracle url rebuilt', parseFrogg([{ company: 'WSP', role: 'Mechanical Intern', location: 'ON', link: 'https://emit.fa.ca3.oraclecloud.com/hcmUI/CandidateExperience/fr/sites/CX_2001/job/101384/?lang=fr#x', date_posted: '2026-12-19', status: 'open' }], opts)[0].url, OR)
check('oracle odd site falls to ghlist', parseFrogg([{ company: 'WSP', role: 'Mechanical Intern', location: 'ON', link: 'https://emit.fa.ca3.oraclecloud.com/hcmUI/CandidateExperience/en/sites/CX%202/job/1', date_posted: '2026-12-19', status: 'open' }], opts)[0].source, 'ghlist')

// Parsers are tolerant of junk.
check('coawp not array', parseCoawp({ error: 1 }, opts), [])
check('frogg null', parseFrogg(null, opts), [])
check('negar empty', parseNegarReadme('', opts), [])

if (bad) { console.log(`\n${bad} FAILED`); process.exit(1) }
console.log('\nall passed')
