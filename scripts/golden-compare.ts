// Compares the owner's behaviour now with the golden snapshot taken before the app was generalised by field.
// It runs scripts/golden-snapshot.ts on the same database copy, but with the profile loaded the new way (migrated:
// field 'mechanical' for the owner), and compares only the behavioural sections:
//   every stored job's verdicts, the synthetic cases, the field-of-study lists, the rendered scoring prompt, the owner's profile
//   facts, the board lists, and the real query strings the sources send for the mechanical field (against the old literals).
// The "source line" sections (raw text of regex and query lines) differ by design and are not compared.
// Run: node --no-warnings --import ./scripts/resolve-ts.mjs scripts/golden-compare.ts [golden.json] [db copy]
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const GOLDEN_DIR = '/Users/jarvis/Documents/jarvis-friends-work/golden'
const goldenPath = process.argv[2] || join(GOLDEN_DIR, 'golden.json')
const dbPath = process.argv[3] || join(GOLDEN_DIR, 'internship-hunter.db')
const scripts = fileURLToPath(new URL('.', import.meta.url))
const work = mkdtempSync(join(tmpdir(), 'golden-compare-'))

// ---- 1. Run the snapshot script with the migrated profile.
const OLD_PROFILE = "const profile = { ...emptyProfile(), ...db.kvGet('profile', emptyProfile()) }"
let src = readFileSync(join(scripts, 'golden-snapshot.ts'), 'utf8')
if (!src.includes(OLD_PROFILE)) { console.error('golden-snapshot.ts no longer has the expected profile line'); process.exit(2) }
src = src.replace(OLD_PROFILE, "const profile = normalizeProfile(db.kvGet('profile', null))")
src = src.replace("import * as db from '../src/main/db.ts'", "import * as db from '../src/main/db.ts'\nimport { normalizeProfile } from '../src/main/profile.ts'")
const tmpScript = join(scripts, '.golden-new-snapshot.tmp.ts')
const newPath = join(work, 'after.json')
try {
  writeFileSync(tmpScript, src)
  execFileSync('node', ['--no-warnings', '--import', join(scripts, 'resolve-ts.mjs'), tmpScript, dbPath, newPath], { stdio: ['ignore', 'inherit', 'inherit'] })
} finally { if (existsSync(tmpScript)) unlinkSync(tmpScript) }

// ---- 2. Compare the behavioural sections.
type J = Record<string, any>
const before: J = JSON.parse(readFileSync(goldenPath, 'utf8')), after: J = JSON.parse(readFileSync(newPath, 'utf8'))
const diffs: string[] = []
let compared = 0
function walk(a: unknown, b: unknown, path: string): void {
  if (JSON.stringify(a) === JSON.stringify(b)) return
  if (a && b && typeof a === 'object' && typeof b === 'object' && Array.isArray(a) === Array.isArray(b)) {
    const keys = new Set([...Object.keys(a), ...Object.keys(b)])
    for (const k of keys) walk((a as J)[k], (b as J)[k], `${path}.${k}`)
    return
  }
  diffs.push(`${path}: golden ${JSON.stringify(a)?.slice(0, 160)} != now ${JSON.stringify(b)?.slice(0, 160)}`)
}
const section = (name: string, a: unknown, b: unknown, count = 1): void => { compared += count; walk(a, b, name) }

section('jobs', before.jobs, after.jobs, before.jobs.length)
section('jobCount', before.jobCount, after.jobCount); section('jobsByStatus', before.jobsByStatus, after.jobsByStatus)
let cases = 0
for (const st of Object.keys(before.synthetic)) {
  const s = before.synthetic[st]
  const n = s.termRules.length + s.jobs.length + s.regions.length + s.eligibility.length
  cases += n; section(`synthetic.${st}`, s, after.synthetic?.[st], n)
}
// Field-of-study picker: prefill.ts was changed on purpose by another builder. Exactly three kinds of change are expected
// (printed, not failing); any other difference in this section fails like the rest.
const expectedFos: string[] = []
{
  const own: string[] = []
  const keep = diffs.length
  walk(before.fieldOfStudy, after.fieldOfStudy, 'fieldOfStudy')
  const fos = diffs.splice(keep)
  compared += before.fieldOfStudy.length
  for (const d of fos) {
    const m = d.match(/^fieldOfStudy\.(\d+)\.(\w+)(?:\.(\d+)\.(\w+))?: golden (.*) != now (.*)$/)
    const e = m && before.fieldOfStudy[Number(m[1])]
    const emptyMajorTerms = m && m[2] === 'terms' && e.major === '' && e.terms?.threw && /^\[\]$/.test(m[6])
    const engPick = m && m[2] === 'choices' && e.major === 'Mechanical Engineering' && m[5] === 'null' && m[6] === '"Engineering"'
    const electro = m && m[2] === 'choices' && /^"Electro-Mechanical Engineering"$/.test(m[5]) && m[6] === 'null'
    if (emptyMajorTerms || engPick || electro) expectedFos.push(d); else own.push(d)
  }
  diffs.push(...own)
}
section('scoringPrompt.rendered', before.scoringPrompt.rendered, after.scoringPrompt.rendered)
section('scoringPrompt.templateSha', before.scoringPrompt.templateSha, after.scoringPrompt.templateSha)
section('owner', before.owner, after.owner)
for (const k of Object.keys(before.sources)) if (k !== 'queries') section(`sources.${k}`, before.sources[k], after.sources[k])

// ---- 3. The query strings the sources really send, with the mechanical field, against the old literals.
const { setRulesFromProfile } = await import('../src/main/filter.ts')
const { normalizeProfile } = await import('../src/main/profile.ts')
const { fetchJobBank } = await import('../src/main/sources/jobbank.ts')
const { fetchAdzuna } = await import('../src/main/sources/adzuna.ts')
const { fetchAmazon, fetchGoogle, fetchApple, fetchOracle, fetchEightfold } = await import('../src/main/sources/bigtech.ts')
const { searchTerms } = await import('../src/shared/fields.ts')
const owner = normalizeProfile({ major: 'Mechanical Engineering' })
if (owner.field !== 'mechanical') diffs.push(`owner migration gave field ${JSON.stringify(owner.field)}`)
setRulesFromProfile(owner)

const seen: string[] = []
const realFetch = globalThis.fetch
globalThis.fetch = (async (input: unknown): Promise<Response> => {
  const url = String(input); seen.push(url)
  if (url.includes('google.com/about/careers')) return new Response(`AF_initDataCallback({key: 'ds:1', hash: '1', data:[[]], sideChannel: {}});`)
  if (url.includes('jobs.apple.com')) return new Response('__staticRouterHydrationData = JSON.parse("{}")')
  if (url.includes('jobbank.gc.ca')) return new Response('<feed></feed>')
  return new Response('{}', { headers: { 'content-type': 'application/json' } })
}) as typeof fetch
const board = (ats: string, id: string): any => ({ company: 'T', ats, id, big: true })
const run = async (f: () => Promise<unknown>): Promise<string[]> => { seen.length = 0; try { await f() } catch { /* only the requests matter */ } return [...seen] }
const enc = encodeURIComponent
const actual = {
  jobbank: await run(() => fetchJobBank()),
  adzuna: await run(() => fetchAdzuna('ID', 'KEY', new Set())),
  amazon: await run(() => fetchAmazon(board('amazon', 'amazon'))),
  google: await run(() => fetchGoogle(board('google', 'google'))),
  apple: await run(() => fetchApple(board('apple', 'apple'))),
  oracle: await run(() => fetchOracle(board('oracle', 'host.example.com|CX_1'))),
  eightfold: await run(() => fetchEightfold(board('eightfold', 'host.example.com|example.com|pcsx')))
}
globalThis.fetch = realFetch

// The literals as they were written before the change (sources/*.ts at the time of the golden snapshot).
const OLD = {
  workday: ['mechanical intern', 'mechanical co-op', 'engineering intern', 'engineering student'],
  jobbank: ['mechanical engineering intern', 'mechanical engineering co-op', 'mechanical engineering student', 'engineering intern', 'engineering co-op student'],
  amazon: ['mechanical engineer intern', 'hardware engineer intern', 'mechanical co-op'],
  google: ['mechanical engineer intern', 'hardware engineering intern', 'product design engineering intern'],
  apple: ['mechanical engineering internship', 'hardware engineering intern', 'undergrad engineering internships', 'product design intern'],
  oracle: ['mechanical intern', 'engineering intern', 'engineering co-op']
}
const adzunaRuns: { country: string; what: string; where?: string }[] = [
  { country: 'ca', what: 'mechanical engineering intern', where: 'Ontario' }, { country: 'ca', what: 'mechanical engineering co-op', where: 'Ontario' },
  { country: 'ca', what: 'mechanical engineering intern' }, { country: 'us', what: 'mechanical engineering intern' }]
const expected: Record<string, string[]> = {
  jobbank: OLD.jobbank.map(q => `https://www.jobbank.gc.ca/jobsearch/feed/jobSearchRSSfeed?searchstring=${enc(q)}&fprov=ON&sort=D`),
  adzuna: adzunaRuns.map(r => { const q = new URLSearchParams({ app_id: 'ID', app_key: 'KEY', results_per_page: '50', what: r.what, max_days_old: '45' }); if (r.where) q.set('where', r.where); return `https://api.adzuna.com/v1/api/jobs/${r.country}/search/1?${q}` }),
  amazon: OLD.amazon.map(q => `https://www.amazon.jobs/en/search.json?base_query=${enc(q)}&result_limit=100&offset=0`),
  google: OLD.google.map(q => `https://www.google.com/about/careers/applications/jobs/results/?q=${enc(q)}&page=1`),
  apple: OLD.apple.map(q => `https://jobs.apple.com/en-us/search?search=${enc(q)}&sort=relevance`),
  oracle: OLD.oracle.map(q => `https://host.example.com/hcmRestApi/resources/latest/recruitingCEJobRequisitions?onlyData=true&expand=requisitionList.secondaryLocations&finder=findReqs;siteNumber=CX_1,keyword=%22${enc(q)}%22,limit=50,offset=0`),
  eightfold: OLD.amazon.flatMap(q => [`https://host.example.com/api/pcsx/search?domain=example.com&query=${enc(q)}&start=0`])
}
for (const k of Object.keys(expected)) {
  // Eightfold tries two endpoints per query; compare the first endpoint's requests in order.
  const got = k === 'eightfold' ? (actual.eightfold as string[]).filter(u => u.includes('/api/pcsx/search')) : (actual as Record<string, string[]>)[k]
  section(`requests.${k}`, expected[k], got, expected[k].length)
}
section('searchTerms.mechanical.workday', OLD.workday, searchTerms('mechanical', '').workday, OLD.workday.length)
section('searchTerms.mechanical.jobbank', OLD.jobbank, searchTerms('mechanical', '').jobbank, OLD.jobbank.length)

const RELEVANT_OLD = /mechanic|mechatron|manufactur|hardware|aerospace|aeronaut|robot|propulsion|thermal|structur|design eng|product design|test eng|process eng|quality eng|industrial eng|materials|energy|automotive|vehicle|engineering (intern|co-?op|student)/i
const { readFileSync: rf } = await import('node:fs')
const simplifySrc = rf(join(scripts, '..', 'src/main/sources/simplify.ts'), 'utf8')
const relLine = simplifySrc.split('\n').find(l => l.startsWith('const RELEVANT'))
section('simplify.RELEVANT', `const RELEVANT = ${RELEVANT_OLD}`, relLine)

console.log(`field-of-study expected changes: ${expectedFos.length}`)
console.log(`compared: ${before.jobs.length} jobs, ${cases} synthetic cases, ${compared} sections/checks in all`)
if (diffs.length) { console.log(`DIFFERENCES: ${diffs.length}`); for (const d of diffs.slice(0, 40)) console.log('  ' + d); process.exit(1) }
for (const e of expectedFos) console.log('expected change (prefill picker): ' + e)
console.log('golden-compare: zero differences')
