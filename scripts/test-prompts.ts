// Offline tests (no AI, no network) for the field-aware AI prompts: the scoring prompt (match.ts) and the company-size judge
// (sources/company-size.ts). Run: node --no-warnings --import ./scripts/resolve-ts.mjs scripts/test-prompts.ts
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import * as db from '../src/main/db.ts'
import { MAJOR_REQUIRED, buildScoringPrompt, scoreJobs } from '../src/main/match.ts'
import { PROMPT, cacheKey, sizeFamily } from '../src/main/sources/company-size.ts'
import { normalizeProfile } from '../src/main/profile.ts'
import { FIELDS } from '../src/shared/fields.ts'
import { emptyResume, resumeToText, type Job } from '../src/shared/types.ts'

let bad = 0, total = 0
const check = (name: string, got: unknown, want: unknown): void => {
  total++
  const ok = JSON.stringify(got) === JSON.stringify(want)
  if (!ok) bad++
  if (!ok || process.env.VERBOSE) console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : `: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`}`)
}
// The original templates (base commit 1ce8936) are stored as fixtures, so the test never needs git.
const fixture = (name: string): string => readFileSync(new URL(`./fixtures/prompts/${name}`, import.meta.url), 'utf8')

db.openDb(join(mkdtempSync(join(tmpdir(), 'prompts-')), 'internship-hunter.db'))
const resume = { ...emptyResume(), name: 'Pat Example' }
const owner = normalizeProfile({ major: 'Mechanical Engineering', school: 'University of Waterloo', graduation: '2028', availability: 'Summer 2027', city: 'Toronto', province: 'ON' })
const LISTING = '<LISTING OF JOBS>'

// ---- Scoring prompt: the owner-like profile renders exactly what HEAD rendered.
const tpl = fixture('scoring-template.txt')
check('scoring fixture present', tpl.startsWith('Score how well'), true)
const oldRender = (p: unknown): string => (new Function('resumeToText', 'resume', 'profile', 'listing', `return \`${tpl}\``) as (...a: unknown[]) => string)(resumeToText, resume, p, LISTING)
check('owner field is mechanical', owner.field, 'mechanical')
check('owner prompt identical to the original (fixture)', buildScoringPrompt(resume, owner, LISTING) === oldRender(owner), true)

// ---- Finance renders finance wording and nothing mechanical.
const fin = normalizeProfile({ major: 'Finance', field: 'finance', school: 'Western University', graduation: '2028', city: 'London', province: 'ON' })
const fp = buildScoringPrompt(resume, fin, LISTING)
check('finance rubric', fp.includes('- 80-100: finance internship whose main requirements the resume clearly meets.'), true)
check('finance says studying Finance', fp.includes('studying Finance at Western University'), true)
check('finance never mechanical', /mechanical/i.test(fp), false)
check('same structure otherwise', fp.replace('finance internship', 'mechanical-engineering internship').replace('Finance', 'Mechanical Engineering').split('\n').length, oldRender(owner).split('\n').length)
for (const f of FIELDS.filter(x => x.id !== 'mechanical' && x.id !== 'other')) {
  const p = buildScoringPrompt(resume, normalizeProfile({ major: f.label, field: f.id }), LISTING)
  check(`${f.id} never mechanical`, /mechanical/i.test(p), false)
}
const noHome = buildScoringPrompt(resume, normalizeProfile({ major: 'Finance', field: 'finance', homeRegion: 'none' }), LISTING)
check('no Canada guess outside Canada', /Canada/.test(noHome), false)

// ---- Empty major or field refuses before any AI call (the AI would throw or hang here if it were reached).
const job = { id: 'j', title: 't', company: 'c', location: 'l', description: 'd' } as unknown as Job
for (const [label, prof] of [['empty major', { ...fin, major: '' }], ['blank major', { ...fin, major: '  ' }], ['empty field', { ...fin, field: '' as const }]] as const) {
  let msg = ''
  try { await scoreJobs([job], resume, prof, 'sonnet', () => { msg = 'scored' }) } catch (e) { msg = (e as Error).message }
  check(`${label} refuses`, msg, 'Set your major in Profile first')
}
check('refusal constant', MAJOR_REQUIRED, 'Set your major in Profile first')

// ---- Company-size judge: hardware keeps the exact prompt and cache key; other families get their own.
const oldPrompt = fixture('company-size-template.txt')
check('company-size fixture present', oldPrompt.startsWith('You are classifying'), true)
const names = ['MAHLE', 'Trane']
const oldRendered = (new Function('names', `return \`${oldPrompt}\``) as (n: string[]) => string)(names)
check('hardware prompt identical to the original (fixture)', PROMPT(names, 'hardware') === oldRendered, true)
check('default family is hardware', PROMPT(names) === oldRendered, true)
check('hardware cache key unchanged', cacheKey(sizeFamily('mechanical')), 'companySize')
check('every hardware field uses the old key', FIELDS.filter(f => f.family[0] === 'hardware').every(f => cacheKey(sizeFamily(f.id)) === 'companySize'), true)
check('business key differs', cacheKey(sizeFamily('finance')), 'companySize:business')
const keys = (['hardware', 'software', 'civil', 'business', 'general'] as const).map(cacheKey)
check('all family keys distinct', new Set(keys).size, 5)
const bp = PROMPT(names, 'business')
check('business wording', bp.includes('finance / business student') && bp.includes('larger financial firm or consultancy'), true)
check('business never hardware or mechanical', /mechanical|hardware/i.test(bp), false)
check('software wording', PROMPT(names, 'software').includes('larger software / tech startup'), true)
check('civil wording', PROMPT(names, 'civil').includes('larger engineering / construction firm'), true)
for (const fam of ['software', 'civil', 'business', 'general'] as const) check(`${fam} lists the companies`, PROMPT(names, fam).endsWith('1. MAHLE\n2. Trane'), true)

console.log(`${total - bad}/${total} checks passed`)
if (bad) process.exit(1)
