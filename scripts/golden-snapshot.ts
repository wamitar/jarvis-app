// Golden snapshot of everything that must stay identical for the owner when the app is generalised.
// Reads a COPY of the database (never the live one), writes deterministic, sorted JSON. No network, no AI.
// Run: node --no-warnings --import ./scripts/resolve-ts.mjs scripts/golden-snapshot.ts <db path> <out.json>
import { copyFileSync, existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import * as db from '../src/main/db.ts'
import { checkJob, inKeyUsArea, isAiLarge, isInternTitle, noSponsorship, regionOf, setAiLarge, setRulesFromProfile, termProblem, textProblem, ukAllowed, usAllowed, usPersonOnly, NEEDS_SPONSOR, TERM } from '../src/main/filter.ts'
import { BOARDS, KNOWN, MOTORSPORT, US_DEFENSE } from '../src/main/companies.ts'
import { allBoards, setDiscoveredBoards } from '../src/main/sources/index.ts'
import { canonicalCompany, isBigEmployer } from '../src/main/sources/simplify.ts'
import { loadCompanySizes } from '../src/main/sources/company-size.ts'
import { _test, eligibilityFor } from '../src/main/apply/prefill.ts'
import { defaultSettings, emptyProfile, emptyResume, resumeToText } from '../src/shared/types.ts'
import type { Board, Job, RawJob } from '../src/shared/types.ts'

const [dbArg, outArg] = process.argv.slice(2)
if (!dbArg || !outArg) { console.error('usage: golden-snapshot.ts <db path> <out.json>'); process.exit(2) }

// Work on a private copy of the copy, so the golden database files are never touched (opening a WAL database can checkpoint it).
const work = mkdtempSync(join(tmpdir(), 'golden-'))
for (const ext of ['', '-wal', '-shm']) if (existsSync(dbArg + ext)) copyFileSync(dbArg + ext, join(work, 'internship-hunter.db' + ext))
db.openDb(join(work, 'internship-hunter.db'))

const root = new URL('..', import.meta.url).pathname
const src = (rel: string): string => readFileSync(join(root, rel), 'utf8')
const sha = (s: string): string => createHash('sha256').update(s).digest('hex')

// Deterministic JSON: object keys sorted, arrays kept in the order given (callers sort what is a set).
const sortKeys = (v: unknown): unknown => Array.isArray(v) ? v.map(sortKeys)
  : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v as object).sort().map(k => [k, sortKeys((v as Record<string, unknown>)[k])])) : v

// ---- The owner's saved state, set up the way refresh.ts does it.
const profile = { ...emptyProfile(), ...db.kvGet('profile', emptyProfile()) }
const settings = { ...defaultSettings(), ...db.kvGet<Record<string, unknown>>('settings', {}) } as ReturnType<typeof defaultSettings>
const resume = db.kvGet('resume', emptyResume())
setRulesFromProfile(profile)
loadCompanySizes()
setDiscoveredBoards(db.kvGet<Board[]>('discoveredBoards', []).map(b => ({ ...b, big: b.big || isBigEmployer(b.company) })))

const aiLargeNames = Object.entries(db.kvGet<Record<string, { large: boolean }>>('companySize', {})).filter(([, e]) => e && e.large).map(([n]) => n).sort()

// ---- Every classifier refresh.ts / filter.ts exposes, for one posting.
function classify(j: RawJob, storedRegion?: string): Record<string, unknown> {
  const v = checkJob(j)
  const raw = regionOf(j.location)
  const region = storedRegion || v.region
  return {
    check: { keep: v.keep, reason: v.reason, region: v.region, needBody: v.needBody ?? false },
    regionOf: raw,
    isInternTitle: isInternTitle(j.title),
    termProblemTitle: termProblem(j.title, '', j.company),
    textProblem: j.description ? textProblem(j.title, j.description, region, j.company) : null,
    textProblemVerdictRegion: j.description ? textProblem(j.title, j.description, v.region, j.company) : null,
    usPersonOnly: j.description ? usPersonOnly(`${j.title}\n${j.description}`) : null,
    noSponsorship: j.description ? noSponsorship(j.description) : null,
    usAllowed: usAllowed(j.company, j.location),
    ukAllowed: ukAllowed(j.company),
    inKeyUsArea: inKeyUsArea(j.location),
    isBigEmployer: isBigEmployer(j.company),
    isAiLarge: isAiLarge(j.company),
    usDefense: US_DEFENSE.has(j.company),
    canonicalCompany: canonicalCompany(j.company),
    // refresh.ts's stillVague / pruneJobs rule, spelled out.
    stillVague: raw === 'unknown',
    pruneKeeps: (region !== 'usa' || (usAllowed(j.company, j.location) && !US_DEFENSE.has(j.company))) && (region !== 'uk' || ukAllowed(j.company))
      && !(j.description && textProblem(j.title, j.description, region, j.company))
  }
}

// ---- 1. Every stored job.
const all: Job[] = db.listJobs()
const jobs = all.map(j => ({
  id: j.id, status: j.status, source: j.source, company: j.company, title: j.title, location: j.location, big: j.big,
  storedRegion: j.region, hasDescription: !!j.description, descriptionSha: sha(j.description || ''),
  ...classify(j, j.region)
})).sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
const byStatus: Record<string, number> = {}
for (const j of all) byStatus[j.status] = (byStatus[j.status] || 0) + 1

// ---- 2. Synthetic postings (inputs copied from the test scripts; they cannot be imported because they run on import).
const mk = (company: string, title: string, location: string, description = '', big = false, source: RawJob['source'] = 'manual'): RawJob =>
  ({ id: 'x', source, company, title, location, url: 'u', applyUrl: 'u', description, postedAt: null, big })
const gh = (company: string, title: string, location: string, description: string): RawJob =>
  ({ id: `greenhouse:${company}:1`, source: 'greenhouse', company, title, location, url: '', applyUrl: '', description, postedAt: null, big: true })

// scripts/test-term-rules.ts
const termCases: [string, string][] = [
  ['Mechanical Intern', 'This is a paid, in-person, 12-week internship.'],
  ['Mechanical Intern', 'Must be available for a 12 - 14 week internship, May-August, 2027.'],
  ['Mechanical Intern', 'Relocating to Manassas, VA to complete a 3-month internship.'],
  ['Mechanical Intern', 'Be available to work full-time for at least 10 weeks during summer 2027.'],
  ['Mechanical Co-op', 'This 6-month Co-op will begin on January 4th, 2027.'],
  ['Mechanical Co-op', 'Must be available for a 12-month co-op program starting Summer 2027.'],
  ['Hardware Intern', 'Availability for an 8–12-month internship with in-office collaboration.'],
  ['Mechanical Engineering Student', 'POSITION TYPE : WINTER TERM (4, 8, 12 or 16 Month Term)'],
  ['Engineering Student (PEY)', 'Join us for a summer placement.'],
  ['Mechanical Intern', 'We offer 3 weeks paid vacation. 2+ years of experience preferred.'],
  ['Mechanical Intern', 'Summer 2027 internship in Toronto.'],
  ['Mechanical Intern', 'Must be a U.S. citizen or national, U.S. permanent resident (current Green Card holder).'],
  ['Mechanical Intern', 'ITAR REQUIREMENTS: To conform to U.S. Government export regulations...'],
  ['Mechanical Co-op', 'Bruce Power Site Access security clearance (asset, but not mandatory).'],
  ['Mechanical Co-op', 'Ability to obtain a Canadian Government Reliability Status clearance.'],
  ['Mechanical Intern', 'Our team supports the U.S. military and allied customers.']
]
const termJobs: RawJob[] = [
  gh('Red Bull Racing', 'Industrial Placement', 'Milton Keynes, Buckinghamshire, United Kingdom', 'A 12 month placement in our aerodynamics department using CFD and wind tunnel testing.'),
  gh('Dyson', 'Industrial Placement', 'Milton Keynes, Buckinghamshire, United Kingdom', 'A 12 month placement in our aerodynamics department using CFD and wind tunnel testing.'),
  gh('Ferrari', 'Mechanical Design Internship (Maranello)', 'Maranello', 'Six month internship designing components in CATIA.'),
  gh('Leonardo', 'Mechanical Engineering Intern', 'Rome, Italy', 'Mechanical design of avionics housings.'),
  gh('Ferrari', 'Vehicle Dynamics Internship (Maranello)', 'Maranello', 'Six month internship in vehicle dynamics. We do not offer visa sponsorship.')
]
// scripts/test-sources.ts
const regionCases = ['Toronto, ON', 'Ajax, ON, Canada', 'Hawthorne, CA', 'Montreal, QC', 'Bengaluru, India', 'USA - WA - Seattle', 'London, United Kingdom', 'Markham, Ontario, Canada', 'Remote', 'Everett, Washington', 'Luxembourg, LUX', 'SGP', 'GBR - Hounslow, UK', 'North Reading, Massachusetts, USA', 'Paris, ON, Canada', 'Taipei, Taiwan',
  // scripts/test-term-rules.ts and test-rules.ts
  'Grove, Oxfordshire, UK', 'Grove, OK', 'Peterborough, United Kingdom, United Kingdom', 'London, United Kingdom', 'Hamilton, New Zealand', 'Cambridge, UK', 'Peterborough, ON', 'Hamilton, ON', 'Waterloo, Ontario, Canada', 'London, ON', 'Toronto', 'Maranello', 'Flexible', 'Flexible - Any Site', 'Mountain View, CA, USA', 'Austin, TX', 'Detroit, MI', 'Guelph, ON', 'Columbus, OH', 'Toronto, ON; Austin, TX', '']
const srcJobs: RawJob[] = [
  mk('c', 'Mechanical Engineering Intern', 'Toronto, ON'), mk('c', 'Mechanical Engineering Intern', 'Austin, TX'),
  mk('c', 'Mechanical Engineering Intern', 'Austin, TX', '', true), mk('c', 'Software Engineering Intern', 'Toronto, ON', '', true),
  mk('c', 'Senior Mechanical Engineer', 'Toronto, ON', '', true), mk('c', 'Manufacturing Engineering Co-op', 'Guelph, ON', 'Use SolidWorks to design fixtures'),
  mk('c', 'Engineering Intern', 'Detroit, MI', 'Write Python services', true), mk('c', 'International Sales Manager', 'Toronto, ON', '', true),
  mk('c', 'Summer 2027 Engineering Internship/Co-op', 'Flexible - Any Site', 'mechanical engineering students welcome', true), mk('c', 'Mechanical Intern', 'Flexible'),
  mk('c', 'Mechanical Engineer Intern, PhD, Summer 2027', 'Mountain View, CA, USA', '', true)
]
// scripts/test-rules.ts (large-employer judgement and title abbreviations; source 'linkedin')
const lj = (company: string, title: string, location: string): RawJob => mk(company, title, location, '', false, 'linkedin')
const ruleJobs: RawJob[] = [
  lj('Some Ontario Co', 'Intern Bachelors Mech Eng', 'Waterloo, ON'), lj('Some Ontario Co', 'Mech. Eng Co-op', 'Toronto, ON'),
  lj('Some Ontario Co', 'MechE Intern', 'Toronto, ON'), lj('Some Ontario Co', 'Software Engineering Intern', 'Toronto, ON'),
  lj('Zed Dynamics', 'Mechanical Engineering Intern', 'Columbus, OH'),
  lj('Some Small Co', 'Mechanical Engineering Apprentice', 'Peterborough, United Kingdom')
]
// Extra title wording the filter treats by discipline, so a change to those word lists shows up (not in the test scripts).
const titleProbe = ['Mechanical Engineering Intern', 'Software Engineering Intern', 'Finance Intern', 'Accounting Co-op', 'Data Science Intern', 'Marketing Intern', 'Electrical Engineering Intern',
  'Civil Engineering Intern', 'Chemical Engineering Co-op', 'Business Analyst Intern', 'Hardware Engineering Intern', 'Engineering Intern', 'Product Design Intern', 'Industrial Placement',
  'Student', 'Summer Analyst', 'Mechatronics Co-op', 'Research Intern', 'Machine Learning Intern', 'Supply Chain Intern', 'Manufacturing Engineering Intern', 'Aerospace Intern']
const probeJobs: RawJob[] = []
for (const t of titleProbe) for (const [loc, big] of [['Toronto, ON', false], ['Austin, TX', true], ['San Jose, CA', false]] as [string, boolean][]) probeJobs.push(mk('Probe Co', t, loc, '', big))

type State = { name: string; apply: () => void }
const states: State[] = [
  { name: 'defaults', apply: () => { setRulesFromProfile({}); setAiLarge([]) } },
  { name: 'owner', apply: () => { setRulesFromProfile(profile); loadCompanySizes() } },
  { name: 'ai-large-zed', apply: () => { setRulesFromProfile({}); setAiLarge(['Zed Dynamics']) } }
]
const synthetic: Record<string, unknown> = {}
for (const st of states) {
  st.apply()
  const label = (j: RawJob): string => `${j.company} | ${j.title} | ${j.location} | big=${j.big} | src=${j.source} | ${sha(j.description).slice(0, 8)}`
  synthetic[st.name] = {
    termRules: termCases.map(([t, d]) => ({ title: t, description: d, textProblem: textProblem(t, d), termProblem: termProblem(t, d) })),
    jobs: [...termJobs, ...srcJobs, ...ruleJobs, ...probeJobs].map(j => ({ label: label(j), ...classify(j) })),
    regions: regionCases.map(l => ({ location: l, regionOf: regionOf(l), inKeyUsArea: inKeyUsArea(l) })),
    eligibility: (['ontario', 'canada', 'usa', 'uk', 'other'] as const).flatMap(r => ['Maranello', 'Hinwil, Switzerland', 'Paris, France', 'Bengaluru, India', '', 'Toronto, ON'].map(l => ({ region: r, location: l, ...eligibilityFor({ region: r, location: l, title: 'Intern' } as Job, profile) })))
  }
}
states.find(s => s.name === 'owner')!.apply()

// scripts/test-field-of-study.ts: the option lists, run with that script's major and with the owner's saved major.
const studyCases: string[][] = [
  ['Aerospace Engineering', 'Mechanical Engineering', 'Mechatronics Engineering'],
  ['Engineering, Aerospace', 'Engineering, Mechanical', 'Engineering, Civil'],
  ['Mechanical Engineering Technology', 'Mechanical Engineering', 'Mechanical and Aerospace Engineering'],
  ['Mechanical Engineering Technology', 'Mechanical and Aerospace Engineering'],
  ['Aerospace Engineering', 'Agricultural Engineering', 'Architectural Engineering'],
  ['No Selection', 'Engineering', 'Science'],
  ['Mechanical Engineering (BEng)', 'Mechatronics'],
  ['Mechanical Engineering Technician', 'Mechanical'],
  ['Computer Science', 'Finance', 'Accounting', 'Economics', 'Civil Engineering', 'Electrical Engineering', 'Business Administration']
]
const majors = [...new Set(['Mechanical Engineering', profile.major, '', 'Finance', 'Computer Science'])].sort()
// An empty major is recorded too (current behaviour, including any throw), since that is the "no major" path.
const safe = <T>(f: () => T): T | { threw: string } => { try { return f() } catch (e) { return { threw: (e as Error).message } } }
const fieldOfStudy = majors.map(m => ({
  major: m,
  terms: safe(() => _test.studyTerms(m)),
  choices: studyCases.map(opts => ({
    options: opts,
    loose: safe(() => { const i = _test.studyChooser(m)(opts); return i < 0 ? null : opts[i] }),
    strict: safe(() => { const i = _test.studyChooser(m, true)(opts); return i < 0 ? null : opts[i] })
  })),
  sameDiscipline: studyCases.flat().sort().filter((o, i, a) => a.indexOf(o) === i).map(o => ({ option: o, same: safe(() => _test.sameDiscipline(o, m)) }))
}))

// ---- 3. The scoring prompt. match.ts does not export its builder, so the real template text is read from the source
// and filled in the same way (resume and profile of the owner; a placeholder for the job listing).
const matchSrc = src('src/main/match.ts')
const tpl = matchSrc.match(/const prompt = `([\s\S]*?)`\n/)?.[1]
let scoringPrompt: unknown = { error: 'template not found in match.ts' }
if (tpl) {
  const build = new Function('resumeToText', 'resume', 'profile', 'listing', `return \`${tpl}\``) as (...a: unknown[]) => string
  scoringPrompt = { rendered: build(resumeToText, resume, profile, '<LISTING OF JOBS>'), templateSha: sha(tpl) }
}
const lineRange = (file: string, re: RegExp, endRe: RegExp): string => {
  const lines = src(file).split('\n'); const a = lines.findIndex(l => re.test(l)); const b = lines.findIndex((l, i) => i >= a && endRe.test(l))
  return a < 0 ? 'not found' : `${a + 1}-${b + 1}`
}

// ---- 4. Search inputs. The query strings are module-private constants, so the lines that hold them are read from source.
const pick = (file: string, re: RegExp): string[] => src(file).split('\n').filter(l => re.test(l)).map(l => l.trim())
const block = (file: string, start: RegExp, end: RegExp): string[] => {
  const lines = src(file).split('\n'); const a = lines.findIndex(l => start.test(l)); if (a < 0) return []
  const out: string[] = []
  for (let i = a; i < lines.length; i++) { out.push(lines[i].trim()); if (i > a && end.test(lines[i])) break; if (i === a && end.test(lines[i])) break }
  return out
}
const QUERY_LINE = /SEARCHES\s*=|QUERIES\s*=|const q of \[|queries \?\?|\bwhat:|searchstring=|searchText|keywords?=|query=|\?q=|base_query|search=/
const searchSources = ['workday', 'jobbank', 'adzuna', 'bigtech', 'canada', 'greenhouse', 'lever', 'ashby', 'icims', 'jobvite', 'recruitee', 'breezy', 'personio', 'pinpoint'].map(n => `src/main/sources/${n}.ts`)
const searchInputs: Record<string, unknown> = {}
for (const f of searchSources) searchInputs[f] = pick(f, QUERY_LINE)
searchInputs['src/main/sources/adzuna.ts#runs'] = block('src/main/sources/adzuna.ts', /const runs/, /^\s*\]/)
searchInputs['src/main/sources/simplify.ts#RELEVANT'] = pick('src/main/sources/simplify.ts', /^const RELEVANT/)
searchInputs['src/main/sources/index.ts#boardFilter'] = pick('src/main/sources/index.ts', /titleFilter|IH_ONLY_BOARDS|WORKDAY_REREAD_MS =/)

const boardRow = (b: Board): Record<string, unknown> => ({ ...b })
const boardKey = (b: Board): string => `${b.ats}:${b.id}`
const sortedBoards = (bs: Board[]): Record<string, unknown>[] => [...bs].sort((a, b) => (boardKey(a) < boardKey(b) ? -1 : 1)).map(boardRow)
const sources = {
  BOARDS: sortedBoards(BOARDS),
  KNOWN: [...KNOWN].sort(), MOTORSPORT: [...MOTORSPORT].sort(), US_DEFENSE: [...US_DEFENSE].sort(),
  customBoards: sortedBoards(settings.customBoards || []),
  discoveredBoards: sortedBoards(db.kvGet<Board[]>('discoveredBoards', [])),
  allBoardsForRefresh: sortedBoards(allBoards(settings)),
  adzunaEnabled: !!(settings.adzunaAppId && settings.adzunaAppKey),
  useSimplify: settings.useSimplify !== false, useLinkedInAlerts: settings.useLinkedInAlerts !== false,
  aiLargeCache: aiLargeNames,
  queries: searchInputs
}

// ---- 5. Filter/word-list constants as written in source (these are private, so the source lines are the record).
const constants = {
  'src/main/filter.ts': pick('src/main/filter.ts', /^(const|export const) (ONTARIO|CANADA|ELSEWHERE|ISO3_ELSEWHERE|UK|KEY_US|POOLED|TERM|INTERN|NOT_INTERN|ME_TITLE|MECH_TITLE|OFF_TITLE|ME_BODY|ONTARIO_EXPLICIT|NEEDS_SPONSOR)\b/),
  'src/main/filter.ts#KEY_US': block('src/main/filter.ts', /^const KEY_US/, /\]\.join/),
  'src/main/sources/company-size.ts#PROMPT': block('src/main/sources/company-size.ts', /^const PROMPT/, /^\$\{names/).concat(['(template through "${names...}")']),
  'src/main/match.ts#fallbacks': pick('src/main/match.ts', /Mechanical Engineering|'university'|'Canada'/)
}

const out = {
  schema: 1,
  note: 'Golden snapshot of the owner behaviour. Compare after the generalisation: any diff must be intended and explained.',
  owner: {
    profile: {
      major: profile.major, school: profile.school, degree: profile.degree, graduation: profile.graduation, availability: profile.availability,
      city: profile.city, province: profile.province, country: profile.country, termLength: profile.termLength,
      needsSponsorship: profile.needsSponsorship, sponsorshipUsa: profile.sponsorshipUsa, sponsorshipUk: profile.sponsorshipUk,
      workAuthCanada: profile.workAuthCanada, workAuthUsa: profile.workAuthUsa, workAuthUk: profile.workAuthUk,
      majorWasSavedInDb: ('major' in db.kvGet<Record<string, unknown>>('profile', {}))
    },
    resumeTextSha: sha(resumeToText(resume)), resumeEducation: resume.education.map(e => ({ school: e.school, degree: e.degree })),
    settings: { scoreModel: settings.scoreModel, writeModel: settings.writeModel, aiProvider: settings.aiProvider ?? null, customBoardCount: (settings.customBoards || []).length },
    filterState: { TERM: { ...TERM }, NEEDS_SPONSOR: { ...NEEDS_SPONSOR } }
  },
  jobCount: jobs.length, jobsByStatus: byStatus,
  jobs,
  synthetic,
  fieldOfStudy,
  scoringPrompt: { ...(scoringPrompt as object), exported: false, sourceLines: `src/main/match.ts:${lineRange('src/main/match.ts', /const prompt = `/, /^Reply with a JSON array|\[\{"n": 0/)}` },
  sources,
  constants
}
writeFileSync(outArg, JSON.stringify(sortKeys(out), null, 1) + '\n')
console.log(`wrote ${outArg}: ${jobs.length} stored jobs`)
