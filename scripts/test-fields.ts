// Offline tests (no AI, no network) for the field setting: profile migration, per-field title rules, home region, search words.
// Run: node --no-warnings --import ./scripts/resolve-ts.mjs scripts/test-fields.ts
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import * as db from '../src/main/db.ts'
import { checkJob, setRulesFromProfile } from '../src/main/filter.ts'
import { FIELD_REQUIRED, fieldFromMajor, normalizeProfile } from '../src/main/profile.ts'
import { refreshJobs } from '../src/main/refresh.ts'
import { allBoards } from '../src/main/sources/index.ts'
import { fetchJobBank } from '../src/main/sources/jobbank.ts'
import { FIELDS, familiesOf, parseKeywords, searchTerms, type FieldId } from '../src/shared/fields.ts'
import { defaultSettings, emptyProfile, type RawJob } from '../src/shared/types.ts'

let bad = 0, total = 0
const check = (name: string, got: unknown, want: unknown): void => {
  total++
  const ok = JSON.stringify(got) === JSON.stringify(want)
  if (!ok) bad++
  if (!ok || process.env.VERBOSE) console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : `: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`}`)
}
const mk = (title: string, location = 'Toronto, ON', big = true, company = 'Probe Co'): RawJob =>
  ({ id: 'x', source: 'greenhouse', company, title, location, url: 'u', applyUrl: 'u', description: '', postedAt: null, big })

// ---- Field table.
check('15 fields', FIELDS.length, 15)
check('families', Object.fromEntries(FIELDS.map(f => [f.id, f.family.join('+')])), {
  mechanical: 'hardware', electrical: 'hardware', computer: 'hardware+software', software: 'software', civil: 'civil', chemical: 'hardware', biomedical: 'hardware',
  industrial: 'hardware', aerospace: 'hardware', finance: 'business', accounting: 'business', business: 'business', economics: 'business', data: 'software', other: ''
})

// ---- Migration.
const m = (saved: Record<string, unknown> | null): { major: string; field: string } => { const p = normalizeProfile(saved as never); return { major: p.major, field: p.field } }
check('migrate: owner-like saved major Mechanical -> mechanical', m({ firstName: 'A', major: 'Mechanical Engineering' }).field, 'mechanical')
check('migrate: Mechatronics -> mechanical', m({ major: 'Mechatronics Engineering' }).field, 'mechanical')
check('migrate: saved profile without a major key gives major and field blank', m({ firstName: 'A', city: 'Toronto' }), { major: '', field: '' })
check('migrate: brand-new (nothing saved) has no major and no field', m(null), { major: '', field: '' })
check('migrate: empty object counts as nothing saved', m({}), { major: '', field: '' })
check('migrate: saved major "" stays empty', m({ firstName: 'A', major: '' }), { major: '', field: '' })
check('migrate: emptyProfile defaults', [emptyProfile().major, emptyProfile().field, emptyProfile().searchKeywords, emptyProfile().homeRegion], ['', '', '', 'ontario'])
for (const [major, field] of [['Finance', 'finance'], ['Accounting', 'accounting'], ['Commerce', 'business'], ['Business Administration', 'business'], ['Economics', 'economics'],
  ['Electrical Engineering', 'electrical'], ['Electronics Engineering', 'electrical'], ['Computer Engineering', 'computer'], ['Computer Science', 'software'], ['Software Engineering', 'software'],
  ['Civil Engineering', 'civil'], ['Chemical Engineering', 'chemical'], ['Biomedical Engineering', 'biomedical'], ['Industrial Engineering', 'industrial'],
  ['Aerospace Engineering', 'aerospace'], ['Aeronautical Engineering', 'aerospace'], ['Data Science', 'data'], ['Statistics', 'data'], ['Kinesiology', ''], ['', '']])
  check(`migrate: "${major}" -> ${field || "''"}`, m({ major }).field, field)
check('migrate: Computer Science is NOT computer', fieldFromMajor('Computer Science') === 'computer', false)
check('migrate: a saved field is kept', normalizeProfile({ major: 'Finance', field: 'accounting' } as never).field, 'accounting')
check('migrate: invalid saved field is re-inferred', normalizeProfile({ major: 'Finance', field: 'nonsense' } as never).field, 'finance')
check('migrate: homeRegion/searchKeywords defaults for old profiles', [normalizeProfile({ major: 'Finance' } as never).homeRegion, normalizeProfile({ major: 'Finance' } as never).searchKeywords], ['ontario', ''])

// ---- Refresh refuses without a field (it stops before any network use).
db.openDb(join(mkdtempSync(join(tmpdir(), 'fields-')), 'internship-hunter.db'))
let refused = ''
try { await refreshJobs(defaultSettings(), () => {}) } catch (e) { refused = (e as Error).message }
check('refresh refuses a brand-new profile', refused, FIELD_REQUIRED)
check('refusal message', FIELD_REQUIRED, 'Choose your field in Profile first')
db.kvSet('profile', { firstName: 'A', city: 'Toronto' })
refused = ''
try { await refreshJobs(defaultSettings(), () => {}) } catch (e) { refused = (e as Error).message }
check('refresh refuses a saved profile with no major key', refused, FIELD_REQUIRED)
db.kvSet('profile', { firstName: 'A', major: 'Kinesiology' })
refused = ''
try { await refreshJobs(defaultSettings(), () => {}) } catch (e) { refused = (e as Error).message }
check('refresh refuses an unknown major (field blank)', refused, FIELD_REQUIRED)

// ---- Title rules per field (large employer in Toronto, no description yet).
const keepers: Record<string, string[]> = {
  mechanical: ['Mechanical Engineering Intern', 'Mechatronics Co-op', 'MechE Intern', 'Mech Eng Co-op', 'Manufacturing Engineering Intern', 'Product Design Intern', 'Thermal Engineering Co-op'],
  finance: ['Investment Banking Summer Analyst', 'Corporate Finance Co-op', 'Financial Analyst Intern', 'Equity Research Intern', 'Risk Management Co-op', 'Treasury Intern', 'Private Equity Summer Analyst'],
  accounting: ['Accounting Co-op', 'Audit Intern', 'Tax Intern', 'Accounts Payable Co-op', 'Financial Reporting Intern', 'Payroll Intern', 'Staff Accountant Intern'],
  business: ['Marketing Intern', 'Business Analyst Co-op', 'Sales Intern', 'Human Resources Intern', 'Strategy Consulting Intern', 'Supply Chain Intern', 'Project Management Co-op'],
  economics: ['Economics Research Intern', 'Policy Analyst Co-op', 'Economic Analysis Intern', 'Quantitative Research Intern', 'Market Research Intern', 'Statistics Intern', 'Economic Research Intern'],
  data: ['Data Science Intern', 'Machine Learning Intern', 'Data Analyst Co-op', 'Business Intelligence Intern', 'Analytics Intern', 'Statistics Research Intern', 'AI Research Intern'],
  software: ['Software Engineering Intern', 'Firmware Engineer Co-op', 'Machine Learning Intern', 'Backend Developer Intern', 'Full Stack Developer Co-op', 'DevOps Intern', 'Mobile Developer Intern'],
  computer: ['Computer Engineering Intern', 'Embedded Software Co-op', 'Software Engineering Intern', 'FPGA Design Intern', 'Hardware Engineer Intern', 'Firmware Engineer Co-op', 'Cloud Engineer Intern'],
  electrical: ['Electrical Engineering Intern', 'Power Systems Co-op', 'Embedded Systems Intern', 'Hardware Engineer Intern', 'FPGA Design Intern', 'Power Electronics Co-op', 'Controls Engineering Intern'],
  civil: ['Structural Engineering Co-op', 'Transportation Planning Intern', 'Geotechnical Engineering Intern', 'Water Resources Engineering Intern', 'Civil Engineering Intern', 'Construction Management Co-op', 'Environmental Engineering Intern'],
  chemical: ['Chemical Engineering Intern', 'Process Engineering Co-op', 'Process Safety Intern', 'Polymer Engineering Intern', 'Refinery Operations Intern', 'Petrochemical Intern', 'Pharmaceutical Manufacturing Co-op'],
  biomedical: ['Biomedical Engineering Intern', 'Medical Device Co-op', 'Clinical Engineering Intern', 'Biotech Intern', 'Bioinformatics Co-op', 'Healthcare Technology Intern', 'Regulatory Affairs Intern'],
  industrial: ['Industrial Engineering Intern', 'Supply Chain Co-op', 'Manufacturing Engineering Intern', 'Logistics Intern', 'Operations Research Intern', 'Continuous Improvement Co-op', 'Lean Six Sigma Intern'],
  aerospace: ['Aerospace Engineering Intern', 'Propulsion Co-op', 'Avionics Intern', 'Flight Test Intern', 'Mechanical Engineering Intern', 'Structures Co-op', 'Spacecraft Systems Intern']
}
const rejecters: Record<string, string[]> = {
  mechanical: ['Software Engineer Intern', 'Finance Intern', 'Marketing Intern', 'Accounting Co-op', 'Data Science Intern', 'Electrical Engineering Intern', 'Financial Analyst Intern'],
  finance: ['Software Developer Intern - Bank', 'Mechanical Engineering Intern', 'Software Engineer Intern', 'Marketing Intern', 'Civil Engineering Co-op', 'Recruiting Intern', 'Data Engineering Intern', 'Electrical Engineering Intern'],
  accounting: ['Mechanical Engineering Intern', 'Software Engineer Intern', 'Marketing Intern', 'Civil Engineering Co-op', 'Electrical Engineering Intern', 'Data Science Intern', 'Sales Intern'],
  business: ['Software Developer Intern - Bank', 'Mechanical Engineering Intern', 'Software Engineer Intern', 'Civil Engineering Co-op', 'Electrical Engineering Intern', 'Chemical Engineering Intern', 'Firmware Engineer Co-op', 'Data Engineer Intern'],
  economics: ['Clinical Research Intern', 'Research Intern', 'Mechanical Engineering Intern', 'Software Engineer Intern', 'Civil Engineering Co-op', 'Marketing Intern', 'Electrical Engineering Intern', 'Nursing Intern', 'Recruiting Intern'],
  data: ['Data Entry Intern', 'Data Structures Intern', 'Mechanical Engineering Intern', 'Civil Engineering Co-op', 'Marketing Intern', 'Recruiting Intern', 'Accounting Co-op', 'Legal Intern', 'Electrical Engineering Intern'],
  software: ['Financial Analyst Intern', 'Mechanical Engineering Intern', 'Marketing Intern', 'Civil Engineering Co-op', 'Recruiting Intern', 'Accounting Co-op', 'Sales Intern'],
  computer: ['Financial Analyst Intern', 'Marketing Intern', 'Civil Engineering Co-op', 'Mechanical Engineering Intern', 'Accounting Co-op', 'Human Resources Intern', 'Sales Intern'],
  electrical: ['Investment Banking Intern', 'Marketing Intern', 'Civil Engineering Co-op', 'Software Engineer Intern', 'Accounting Co-op', 'Mechanical Engineering Intern', 'Human Resources Intern'],
  civil: ['Data Structures Intern', 'Investment Banking Analyst Intern', 'Software Engineer Intern', 'Marketing Intern', 'Accounting Co-op', 'Electrical Engineering Intern', 'Data Science Intern', 'Recruiting Intern'],
  chemical: ['Software Engineer Intern', 'Finance Intern', 'Marketing Intern', 'Civil Engineering Co-op', 'Electrical Engineering Intern', 'Accounting Co-op', 'Mechanical Engineering Intern'],
  biomedical: ['Clinical Research Intern', 'Software Engineer Intern', 'Finance Intern', 'Marketing Intern', 'Civil Engineering Co-op', 'Electrical Engineering Intern', 'Mechanical Engineering Intern', 'Accounting Co-op'],
  industrial: ['Film Production Intern', 'Operations Intern', 'Sales Operations Intern', 'Software Engineer Intern', 'Investment Banking Intern', 'Marketing Intern', 'Accounting Co-op', 'Legal Intern', 'Data Science Intern', 'Electrical Engineering Intern'],
  aerospace: ['Data Structures Intern', 'Software Engineer Intern', 'Finance Intern', 'Marketing Intern', 'Accounting Co-op', 'Legal Intern', 'Data Science Intern', 'Human Resources Intern']
}
for (const f of Object.keys(keepers)) {
  setRulesFromProfile({ field: f as FieldId })
  check(`${f}: at least 6 keep and 6 reject cases`, [keepers[f].length >= 6, rejecters[f].length >= 6], [true, true])
  for (const t of keepers[f]) check(`${f} keeps "${t}"`, checkJob(mk(t)).keep, true)
  for (const t of rejecters[f]) check(`${f} rejects "${t}"`, checkJob(mk(t)).keep, false)
}
setRulesFromProfile({ field: 'finance' })
check('finance: keep reason', checkJob(mk('Corporate Finance Co-op')).reason, 'finance internship')
check('finance: off-discipline reason', checkJob(mk('Software Engineer Intern')).reason, 'different discipline')
check('finance: "financial analyst intern" is not a different discipline', checkJob(mk('Financial Analyst Intern')).reason, 'finance internship')
setRulesFromProfile({ field: 'mechanical' })
check('mechanical: keep reason unchanged', checkJob(mk('Mechanical Engineering Intern')).reason, 'mechanical internship')
check('mechanical: body rule unchanged', checkJob({ ...mk('Engineering Intern'), description: 'You will use SolidWorks.' }).reason, 'engineering internship that mentions mechanical work')
check('mechanical: no body mention unchanged', checkJob({ ...mk('Engineering Intern'), description: 'You will sell things.' }).reason, 'description does not mention mechanical work')
setRulesFromProfile({})
check('no field given (old callers) = mechanical rules', checkJob(mk('Mechanical Engineering Intern')).keep && !checkJob(mk('Finance Intern')).keep, true)
setRulesFromProfile({ field: 'software' })
check('software: body words decide a vague title', [checkJob({ ...mk('Engineering Intern'), description: 'Write Python and SQL services.' }).keep, checkJob({ ...mk('Engineering Intern'), description: 'You will sell things.' }).keep], [true, false])
check('software: needs-description title is read first', checkJob(mk('Engineering Intern')).needBody, true)

// Generic body words alone do not let a loosely related role through.
const withBody = (field: FieldId, title: string, description: string): boolean => { setRulesFromProfile({ field }); return checkJob({ ...mk(title), description }).keep }
check('business: excel/powerpoint alone is not enough', withBody('business', 'Operations Intern', 'You will use Excel and PowerPoint, with customer communication and budget reporting.'), false)
check('business: real business words are enough', withBody('business', 'Operations Intern', 'Support sales strategy and business development with stakeholders.'), true)
check('finance: excel/risk/budget alone is not enough', withBody('finance', 'Associate Intern', 'Use Excel to track risk, budget and forecast items.'), false)
check('finance: finance words are enough', withBody('finance', 'Associate Intern', 'Build a financial model and valuation for the investment team.'), true)
check('electrical: power/digital/signals alone is not enough', withBody('electrical', 'Engineering Intern', 'Digital signals, power, and C++ code.'), false)
check('electrical: circuit words are enough', withBody('electrical', 'Engineering Intern', 'Design circuits and PCB layouts in Altium.'), true)
check('software: code/api/git/cloud alone is not enough', withBody('software', 'Engineering Intern', 'Write code, use git, and call an api in the cloud.'), false)

// ---- Extra keywords.
setRulesFromProfile({ field: 'other', searchKeywords: 'Sustainability, ESG' })
for (const t of ['Sustainability Intern', 'ESG Analyst Intern', 'Corporate Sustainability Co-op', 'ESG Reporting Intern', 'Sustainability Analyst Co-op', 'Intern, ESG']) check(`other + keywords keeps "${t}"`, checkJob(mk(t)).keep, true)
for (const t of ['Mechanical Engineering Intern', 'Marketing Intern', 'Finance Intern', 'Software Engineer Intern', 'Civil Engineering Co-op', 'Data Science Intern']) check(`other + keywords rejects "${t}"`, checkJob(mk(t)).keep, false)
check('other keeps its keyword reason', checkJob(mk('ESG Analyst Intern')).reason, 'your field internship')
setRulesFromProfile({ field: 'other' })
check('other without keywords keeps nothing', checkJob(mk('Marketing Intern')).keep || checkJob(mk('Mechanical Engineering Intern')).keep, false)
setRulesFromProfile({ field: '', searchKeywords: 'ESG' })
check('unset field uses only keywords', [checkJob(mk('ESG Intern')).keep, checkJob(mk('Mechanical Engineering Intern')).keep], [true, false])
setRulesFromProfile({ field: 'software', searchKeywords: 'accounting' })
check('keyword beats a different-discipline word', [checkJob(mk('Accounting Intern')).keep, checkJob(mk('Sales Intern')).keep], [true, false])
setRulesFromProfile({ field: 'mechanical', searchKeywords: 'biomass' })
check('mechanical + keyword', [checkJob(mk('Biomass Co-op')).keep, checkJob(mk('Mechanical Engineering Intern')).keep], [true, true])
check('keywords parse', parseKeywords(' ESG, sustainability ;; a, ESG\nC++ '), ['esg', 'sustainability', 'c++'])

// ---- Home region (small employer = big false).
const where = (home: 'ontario' | 'canada' | 'none', location: string, big: boolean): boolean => {
  setRulesFromProfile({ field: 'mechanical', homeRegion: home })
  return checkJob(mk('Mechanical Engineering Intern', location, big)).keep
}
check('ontario: small employer in Ontario', where('ontario', 'Toronto, ON', false), true)
check('ontario: small employer in BC', where('ontario', 'Vancouver, BC', false), false)
check('ontario: reason unchanged', (setRulesFromProfile({ field: 'mechanical', homeRegion: 'ontario' }), checkJob(mk('Mechanical Engineering Intern', 'Vancouver, BC', false)).reason), 'not a large employer outside Ontario')
check('ontario: large employer in BC', where('ontario', 'Vancouver, BC', true), true)
check('canada: small employer in BC', where('canada', 'Vancouver, BC', false), true)
check('canada: small employer in Ontario', where('canada', 'Toronto, ON', false), true)
check('canada: small employer in California', where('canada', 'San Jose, CA', false), false)
check('canada: large employer in Texas', where('canada', 'Austin, TX', true), true)
check('none: small employer in Ontario', where('none', 'Toronto, ON', false), false)
check('none: small employer in BC', where('none', 'Vancouver, BC', false), false)
check('none: large employer in Ontario', where('none', 'Toronto, ON', true), true)
check('none: large employer in Texas', where('none', 'Austin, TX', true), true)
check('default (no homeRegion) is ontario', (setRulesFromProfile({ field: 'mechanical' }), checkJob(mk('Mechanical Engineering Intern', 'Vancouver, BC', false)).keep), false)

// ---- Search words and boards.
const lists = (s: ReturnType<typeof searchTerms>): string[] => [...s.workday, ...s.jobbank, ...s.adzuna.map(a => a.what), ...s.amazon, ...s.google, ...s.apple, ...s.oracle]
check('mechanical workday words are the originals', searchTerms('mechanical').workday, ['mechanical intern', 'mechanical co-op', 'engineering intern', 'engineering student'])
check('mechanical + keywords only appends', searchTerms('mechanical', 'biomass').workday, ['mechanical intern', 'mechanical co-op', 'engineering intern', 'engineering student', 'biomass intern'])
for (const f of FIELDS.map(x => x.id).filter(x => x !== 'mechanical' && x !== 'other'))
  check(`${f}: search words never say "mechanical"`, lists(searchTerms(f, 'extra')).some(w => /mechanical/.test(w)), f === 'aerospace' ? true : false)
check('finance search words', searchTerms('finance').workday[0], 'finance intern')
check('software search words', searchTerms('software').jobbank[0], 'software engineering intern')
check('other uses only keywords', searchTerms('other', 'esg, impact').workday, ['esg intern', 'impact intern', 'esg co-op', 'impact co-op'])
check('other without keywords is generic', searchTerms('other').workday, ['intern', 'co-op'])
setRulesFromProfile({ field: 'finance', homeRegion: 'none' })
check('home region none skips Job Bank', await fetchJobBank(), [])
setRulesFromProfile({ field: 'mechanical' })
const base = allBoards(defaultSettings(), 'mechanical').map(b => `${b.ats}:${b.id}`)
check('mechanical board list equals the default list', allBoards(defaultSettings()).map(b => `${b.ats}:${b.id}`), base)
check('boards never lose curated ones for other fields', allBoards(defaultSettings(), 'finance').length >= base.length, true)
check('computer is hardware + software', familiesOf('computer'), ['hardware', 'software'])

console.log(`${total - bad}/${total} checks passed`)
if (bad) process.exit(1)
