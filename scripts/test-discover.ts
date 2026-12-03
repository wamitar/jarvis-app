// Checks how careers-site links are turned into boards, and that discovery does not repeat boards. No network.
// Run: node --no-warnings --import ./scripts/resolve-ts.mjs scripts/test-discover.ts
import { boardFromUrl, discoverFromUrls, isGoneError, isStaffing, nameKey, updateStrikes } from '../src/main/sources/discover.ts'

let bad = 0
const check = (name: string, got: unknown, want: unknown): void => { const ok = JSON.stringify(got) === JSON.stringify(want); if (!ok) bad++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : ` -> got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`}`) }
const id = (url: string): string | null => { const b = boardFromUrl(url, 'Acme'); return b ? `${b.ats}:${b.id}` : null }

check('greenhouse job', id('https://boards.greenhouse.io/acme/jobs/12345'), 'greenhouse:acme')
check('greenhouse job-boards', id('https://job-boards.greenhouse.io/acme/jobs/12345?gh_src=x'), 'greenhouse:acme')
check('greenhouse embed', id('https://boards.greenhouse.io/embed/job_app?for=acme&token=1'), 'greenhouse:acme')
check('lever', id('https://jobs.lever.co/acme/0a1b2c3d-0000-1111-2222-333344445555'), 'lever:acme')
check('lever board', id('https://jobs.lever.co/acme'), 'lever:acme')
check('ashby', id('https://jobs.ashbyhq.com/acme/0a1b2c3d-0000-1111-2222-333344445555/application'), 'ashby:acme')
check('smartrecruiters', id('https://jobs.smartrecruiters.com/AcmeInc/743999-mechanical-intern'), 'smartrecruiters:AcmeInc')
check('smartrecruiters oneclick', id('https://jobs.smartrecruiters.com/oneclick-ui/company/AcmeInc/publication/1'), 'smartrecruiters:AcmeInc')
check('workday', id('https://acme.wd5.myworkdayjobs.com/External/job/Toronto/Intern_R1'), 'workday:acme|wd5|External')
check('workday locale', id('https://acme.wd1.myworkdayjobs.com/en-US/Careers/job/Austin-TX/Intern_R2'), 'workday:acme|wd1|Careers')
check('workday locale en-GB + details', id('https://acme.wd3.myworkdayjobs.com/en-GB/Early_Careers/details/Intern_R2'), 'workday:acme|wd3|Early_Careers')
check('workday board page', id('https://acme.wd5.myworkdayjobs.com/External'), 'workday:acme|wd5|External')
check('workday no site', id('https://acme.wd5.myworkdayjobs.com/job/Toronto/Intern_R1'), null)
check('myworkdaysite', id('https://wd3.myworkdaysite.com/en-US/recruiting/acme/Site1/job/X/Y_R1'), 'workday:acme|wd3|Site1')
check('oracle', id('https://abcd.fa.us2.oraclecloud.com/hcmUI/CandidateExperience/en/sites/CX_1/job/1234'), 'oracle:abcd.fa.us2.oraclecloud.com|CX_1')
check('workable', id('https://apply.workable.com/acme/j/ABC123/'), 'workable:acme')
check('bamboohr', id('https://acme.bamboohr.com/careers/12'), 'bamboohr:acme')
check('bamboohr non-careers page', id('https://acme.bamboohr.com/login.php'), null)
check('pinpoint', id('https://acme.pinpointhq.com/postings/abc'), 'pinpoint:acme')
check('recruitee', id('https://acme.recruitee.com/o/mechanical-intern'), 'recruitee:acme')
check('recruitee www', id('https://www.recruitee.com/'), null)
check('breezy', id('https://acme.breezy.hr/p/abc-intern'), 'breezy:acme')
check('personio de', id('https://acme.jobs.personio.de/job/123'), 'personio:acme')
check('personio com', id('https://acme.jobs.personio.com/job/123?language=en'), 'personio:acme')
check('jobvite', id('https://jobs.jobvite.com/acme/job/oAbC123'), 'jobvite:acme')
check('jobvite careers', id('https://jobs.jobvite.com/careers/acme/job/oAbC123'), 'jobvite:acme')
check('icims', id('https://careers-acme.icims.com/jobs/1234/mechanical-intern/job'), 'icims:careers-acme.icims.com')
check('icims marketing site', id('https://www.icims.com/'), null)
for (const u of ['https://www.linkedin.com/jobs/view/123', 'https://www.indeed.com/viewjob?jk=1', 'https://ca.indeed.com/job/x', 'https://www.glassdoor.com/job/1', 'https://acme.com/careers/1', 'not a url', '', 'mailto:a@b.c'])
  check(`not a board: ${u}`, id(u), null)
check('empty company', boardFromUrl('https://jobs.lever.co/acme', ''), null)
check('big defaults false', boardFromUrl('https://jobs.lever.co/acme', 'Acme')?.big, false)
check('company kept', boardFromUrl('https://jobs.lever.co/acme', ' Acme Inc ')?.company, 'Acme Inc')

const existing = [{ company: 'Old', ats: 'lever' as const, id: 'Acme', big: true }]
check('dedupe vs existing (case-insensitive)', discoverFromUrls([{ url: 'https://jobs.lever.co/acme/x', company: 'Acme' }], existing), [])
const got = discoverFromUrls([
  { url: 'https://boards.greenhouse.io/foo/jobs/1', company: 'Foo' }, { url: 'https://job-boards.greenhouse.io/FOO/jobs/2', company: 'Foo Again' },
  { url: 'https://www.linkedin.com/jobs/view/1', company: 'Li' }, { url: 'https://foo.wd5.myworkdayjobs.com/en-US/Ext/job/a/b', company: 'Foo' }], existing)
check('dedupe among candidates', got.map(b => `${b.company}|${b.ats}|${b.id}`), ['Foo|greenhouse|foo', 'Foo|workday|foo|wd5|Ext'])

// Malformed links never throw
check('malformed percent escape (ashby)', id('https://jobs.ashbyhq.com/%E0%A4%A/x'), null)
check('malformed percent escape (greenhouse)', id('https://boards.greenhouse.io/%E0%A4%A/jobs/1'), null)
check('ashby unsafe slug', id('https://jobs.ashbyhq.com/a%20b/x'), null)

// Jobvite reserved ids
for (const r of ['apply', 'search', 'jobs', 'job', 'careers', 'login', 'support']) check(`jobvite reserved: ${r}`, id(`https://jobs.jobvite.com/${r}`), null)

// Company names: curated-board comparison and staffing agencies
check('nameKey ignores suffix and punctuation', nameKey('Acme, Inc.'), nameKey('ACME Corp'))
check('nameKey keeps distinct names', nameKey('Acme Robotics') === nameKey('Acme'), false)
for (const n of ['Randstad USA', 'Adecco', 'Kelly Services', 'Aerotek', 'Robert Half', 'ManpowerGroup', 'Hays', 'Insight Global', 'TEKsystems', 'Kforce', 'Allegis Group', 'Spherion', 'Express Employment Professionals', 'Actalent'])
  check(`staffing: ${n}`, isStaffing(n), true)
for (const n of ['Haystack Robotics', 'Kellyco Motors', 'Boeing']) check(`not staffing: ${n}`, isStaffing(n), false)

// Drop rule: 3 strikes, at most one per day, spanning 3 days; reset only by a real read; skips change nothing
check('gone: 404', isGoneError('404 from boards-api.greenhouse.io'), true)
check('gone: 410', isGoneError('410 from x.com'), true)
check('gone: reader message', isGoneError('gone: acme.recruitee.com'), true)
check('not gone: 429', isGoneError('429 from x.com (limiting)'), false)
check('not gone: timeout', isGoneError('timed out after 60000 ms'), false)
let r = updateStrikes(undefined, 'gone', '2026-12-01')
check('strike 1', r, { strikes: { n: 1, first: '2026-12-01', last: '2026-12-01' }, drop: false })
r = updateStrikes(r.strikes, 'gone', '2026-12-01')
check('same day: no second strike', r.strikes?.n, 1)
r = updateStrikes(r.strikes, 'gone', '2026-12-02'); r = updateStrikes(r.strikes, 'gone', '2026-12-03')
check('3 strikes in 2 days: kept', r, { strikes: { n: 3, first: '2026-12-01', last: '2026-12-03' }, drop: false })
check('skip leaves strikes alone', updateStrikes(r.strikes, 'skip', '2026-12-03').strikes, r.strikes)
check('3 strikes spanning 3 days: dropped', updateStrikes(r.strikes, 'gone', '2026-12-04').drop, true)
check('3 strikes over 3 days (not 4th): dropped', updateStrikes({ n: 2, first: '2026-12-01', last: '2026-12-02' }, 'gone', '2026-12-04').drop, true)
check('read without error resets', updateStrikes(r.strikes, 'ok', '2026-12-04'), { strikes: undefined, drop: false })
console.log(bad ? `${bad} FAILED` : 'all passed')
process.exit(bad ? 1 : 0)
