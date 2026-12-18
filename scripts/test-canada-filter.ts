// Offline checks for the "Hide jobs in Canada" option and the big-tech title loosening in filter.ts. No network, no AI.
// Run: node --no-warnings --import ./scripts/resolve-ts.mjs scripts/test-canada-filter.ts
import { checkJob, setRulesFromProfile, setHideCanada, hidingCanada, HIDE_CANADA_REASON } from '../src/main/filter.ts'
import { defaultSettings } from '../src/shared/types.ts'
import type { RawJob } from '../src/shared/types.ts'

let bad = 0
const check = (name: string, got: unknown, want: unknown): void => { const ok = JSON.stringify(got) === JSON.stringify(want); if (!ok) bad++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : ` (got ${JSON.stringify(got)}, wanted ${JSON.stringify(want)})`}`) }
const job = (company: string, title: string, location: string, description = '', big = true): RawJob =>
  ({ id: `t:${company}:${title}`, source: 'workday', company, title, location, url: '', applyUrl: '', description, postedAt: null, big })
const MECH = 'Summer internship, 12 weeks. You will do mechanical design in SolidWorks and run thermal tests.'
const SOFT = 'Summer internship, 12 weeks. You will write Python and train models.'

setRulesFromProfile({})
check('default setting is off', defaultSettings().hideCanada, false)
check('filter starts with Canada shown', hidingCanada(), false)

// ---- Part B: Canada option
const toronto = job('Ford', 'Mechanical Engineering Intern', 'Toronto, ON, Canada', MECH)
const vancouver = job('Ford', 'Mechanical Engineering Intern', 'Vancouver, BC', MECH)
const detroit = job('Ford', 'Mechanical Engineering Intern', 'Dearborn, MI, USA', MECH)
const london = job('Ford', 'Mechanical Engineering Intern', 'London, United Kingdom', MECH)
const listWithCanada = job('Ford', 'Mechanical Engineering Intern', 'Toronto, ON; Austin, TX', MECH)
check('off: Ontario job kept', checkJob(toronto).keep, true)
check('off: other Canada job kept', checkJob(vancouver).keep, true)
setHideCanada(true)
check('on: flag reads on', hidingCanada(), true)
const t = checkJob(toronto)
check('on: Ontario job dropped', t.keep, false); check('on: reason says Canada', t.reason, HIDE_CANADA_REASON); check('on: region still ontario', t.region, 'ontario')
check('on: other Canada job dropped', checkJob(vancouver).reason, HIDE_CANADA_REASON)
check('on: US job kept', checkJob(detroit).keep, true)
check('on: UK job kept', checkJob(london).keep, true)
check('on: "Toronto; Austin" counts as Canada (most wanted place) and is dropped', checkJob(listWithCanada).keep, false)
check('on: vague location (no Canada named) kept', checkJob(job('Ford', 'Mechanical Engineering Intern', '3 Locations', MECH)).keep, true)
setHideCanada(false)
check('off again: Ontario job kept', checkJob(toronto).keep, true)

// ---- Part A: big-tech loosening (mechanical field)
const keep = (name: string, j: RawJob): void => check(`keep: ${name}`, checkJob(j).keep, true)
const drop = (name: string, j: RawJob, reason?: string): void => { const v = checkJob(j); check(`drop: ${name}`, v.keep, false); if (reason) check(`  reason: ${name}`, v.reason, reason) }
const SC = 'Santa Clara, CA, USA'
// "AI"/"ML"/"data"/"cloud" next to a hardware word no longer means a different discipline; the description then decides.
keep('AI Thermals, Fluids and Materials (no description yet: needs body)', job('NVIDIA', 'Surrogate Modeling Intern, AI Thermals, Fluids and Materials - Summer 2027', SC))
keep('Physical AI hardware (with mechanical description)', job('NVIDIA', 'Hardware Applications Engineering Intern, Physical AI - Summer 2027', SC, MECH))
drop('Physical AI hardware, description has no mechanical work', job('NVIDIA', 'Hardware Applications Engineering Intern, Physical AI - Summer 2027', SC, SOFT), 'description does not mention mechanical work')
keep('Cloud hardware (mechanical/thermal description)', job('Amazon', 'Cloud Hardware Development Engineer Intern, Annapurna Labs - 2027', 'Austin, TX, USA', MECH))
drop('Machine learning engineer', job('NVIDIA', 'Machine Learning Engineer Intern - Summer 2027', SC, MECH), 'different discipline')
drop('AI software', job('NVIDIA', 'AI Software Intern - Summer 2027', SC, MECH), 'different discipline')
drop('Hardware ASIC design', job('NVIDIA', 'Hardware ASIC Design Intern - Summer 2027', SC, MECH), 'different discipline')
drop('Hardware verification', job('NVIDIA', 'Hardware Verification Intern - Summer 2027', SC, MECH), 'different discipline')
drop('Firmware (with hardware word)', job('NVIDIA', 'Hardware Firmware Intern - Summer 2027', SC, MECH), 'different discipline')
drop('Robotics software engineer', job('NVIDIA', 'Robotics Software Engineer Intern - Summer 2027', SC, MECH), 'different discipline')
drop('Cloud engineer (no hardware word)', job('NVIDIA', 'Cloud Engineer Intern - Summer 2027', SC, MECH), 'different discipline')
// "Test Engineer", "Quality Engineer" and the like were dropped because "eng" had to end a word.
keep('Test Engineer Intern (mechanical description)', job('Blue Origin', 'Test Engineer Intern - Summer 2027', 'Seattle, WA, USA', MECH))
keep('Quality Engineer Intern (mechanical description)', job('Ford', 'Quality Engineer Intern', 'Dearborn, MI, USA', MECH))
keep('Industrial Engineer Intern (mechanical description)', job('Ford', 'Industrial Engineer Intern', 'Dearborn, MI, USA', MECH))
keep('Design Engineer Intern (mechanical description)', job('Samsung', 'Design Engineer Intern', 'Plano, TX, USA', MECH))
drop('Test Engineer Intern, software description', job('NVIDIA', 'Test Engineer Intern', SC, SOFT), 'description does not mention mechanical work')
drop('plain Engineer Intern is still not an engineering title', job('NVIDIA', 'Data Engineer Intern', SC, MECH), 'title is not engineering')
// CFD, FEA, heat and cooling titles.
keep('CFD intern', job('NVIDIA', 'Flow Network Modeling and CFD Digital Twins Intern - Summer 2027', SC, MECH))
keep('Heat recovery intern', job('NVIDIA', 'Heat Recovery and Acoustics Intern - Summer 2027', SC, MECH))
keep('Liquid cooling intern', job('NVIDIA', 'Liquid Cooling Lab Intern - Summer 2027', SC, MECH))
drop('Marketing intern with "heat"-free title', job('NVIDIA', 'Technical Marketing Engineering Intern - Summer 2027', SC, MECH), 'different discipline')
// Generic titles at known employers go to the description check.
keep('generic "2027 Summer Internship" at a known employer (mechanical description)', job('Samsung', '2027 Summer Internship', 'Taylor, TX, USA', MECH))
keep('generic title, no description yet: needs body', job('Samsung', '2027 Summer Internship', 'Taylor, TX, USA'))
drop('generic title, software description', job('Samsung', '2027 Summer Internship', 'Taylor, TX, USA', SOFT), 'description does not mention mechanical work')
drop('generic title at an unknown employer', job('Some Small Co', '2027 Summer Internship', 'Taylor, TX, USA', MECH, false))
drop('"Return Internship" is not generic', job('Blue Origin', 'Summer 2027 Return Internship - Undergraduate', 'Seattle, WA, USA', MECH), 'title is not engineering')
// Unchanged rules: terms, citizens only, defense, graduate roles.
drop('6-month term still dropped', job('NVIDIA', 'Advanced Cooling Intern - Summer 2027', SC, 'Mechanical. Available for at least six months, starting April 5th.'))
drop('citizens only still dropped', job('Blue Origin', 'Test Engineer Intern - Summer 2027', 'Seattle, WA, USA', 'Mechanical. Must be a U.S. person under ITAR.'))
drop('U.S. defense employer still dropped', job('Anduril', '2027 Mechanical Engineer Intern', 'Costa Mesa, CA, USA', MECH), 'U.S. defense employer (U.S. persons only)')
drop('PhD role still dropped', job('NVIDIA', 'PhD Thermal Research Intern - Summer 2027', SC, MECH), 'graduate-degree role')

console.log(bad ? `${bad} FAILED` : 'all passed')
process.exit(bad ? 1 : 0)
