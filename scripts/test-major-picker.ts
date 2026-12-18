// Checks which option the app picks for field of study, for many majors and realistic option lists. No browser, no AI.
// The right answer is the exact discipline, a reviewed broader category, or EMPTY (never a neighbouring discipline).
// Run: node --no-warnings --import ./scripts/resolve-ts.mjs scripts/test-major-picker.ts
import { _test } from '../src/main/apply/prefill.ts'

const WORKDAY_BIG = ['Accounting', 'Accounting Technician', 'Aerospace Engineering', 'Aerospace Engineering Technology', 'Agricultural Engineering', 'Anthropology', 'Architectural Engineering', 'Architecture', 'Art History', 'Biochemistry', 'Biology', 'Biomedical Engineering', 'Biomedical Engineering Technology', 'Biostatistics', 'Business', 'Business Administration', 'Business Analytics', 'Business Economics', 'Chemical Engineering', 'Chemical Engineering Technology', 'Chemistry', 'Civil Engineering', 'Civil Engineering Technology', 'Commerce', 'E-Commerce', 'Communications', 'Computational Science', 'Computer Engineering', 'Computer Science', 'Computer Science and Engineering', 'Criminology', 'Data Analytics', 'Data Science', 'Economics', 'Education', 'Electrical Engineering', 'Electrical Engineering Technology', 'Electrical and Computer Engineering', 'Electro-Mechanical Engineering', 'Engineering', 'Engineering Physics', 'English', 'Environmental Engineering', 'Environmental Science', 'Finance', 'Financial Engineering', 'Geology', 'History', 'Home Economics', 'Industrial Engineering', 'Industrial Engineering Technology', 'Information Technology', 'International Business', 'Kinesiology', 'Management', 'Marketing', 'Materials Science and Engineering', 'Mathematics', 'Mechanical Engineering', 'Mechanical Engineering Technology', 'Mechanical and Aerospace Engineering', 'Mechatronics Engineering', 'Nursing', 'Philosophy', 'Physics', 'Political Science', 'Psychology', 'Software Engineering', 'Sociology', 'Statistics', 'Systems Engineering', 'Other']
const GREENHOUSE = ['Business', 'Engineering', 'Computer Science', 'Other']
const ORACLE = ['Engineering', 'Business Administration', 'Computer Science', 'Science', 'Mathematics', 'Arts', 'Other']
// The right answer is absent from every one of these lists; only near-miss disciplines are offered.
const ADVERSARIAL = ['Computer Engineering', 'Financial Engineering', 'Electrical Engineering Technology', 'E-Commerce', 'Biostatistics', 'Home Economics', 'Business Analytics', 'Business Economics', 'Chemistry', 'Accounting Technician', 'Civil Engineering Technology', 'Data Analytics', 'Computational Science', 'Mechanical Engineering Technology', 'Aerospace Engineering', 'Electro-Mechanical Engineering', 'Software Engineering', 'Information Technology', 'Mathematics', 'No Selection']

type Row = [string, string[], string | null]
const E = null
const rows: Row[] = []
const add = (list: string[], picks: Record<string, string | null>): void => { for (const [m, want] of Object.entries(picks)) rows.push([m, list, want]) }

add(WORKDAY_BIG, {
  'Mechanical Engineering': 'Mechanical Engineering', 'Electrical Engineering': 'Electrical Engineering', 'Computer Engineering': 'Computer Engineering',
  'Computer Science': 'Computer Science', 'Software Engineering': 'Software Engineering', 'Civil Engineering': 'Civil Engineering',
  'Chemical Engineering': 'Chemical Engineering', 'Biomedical Engineering': 'Biomedical Engineering', 'Industrial Engineering': 'Industrial Engineering',
  'Aerospace Engineering': 'Aerospace Engineering', 'Mechatronics Engineering': 'Mechatronics Engineering', 'Finance': 'Finance', 'Accounting': 'Accounting',
  'Commerce': 'Commerce', 'Business Administration': 'Business Administration', 'Economics': 'Economics', 'Data Science': 'Data Science', 'Statistics': 'Statistics', '': E
})
add(GREENHOUSE, {
  'Mechanical Engineering': 'Engineering', 'Electrical Engineering': 'Engineering', 'Computer Engineering': 'Engineering', 'Computer Science': 'Computer Science',
  'Software Engineering': 'Engineering', 'Civil Engineering': 'Engineering', 'Chemical Engineering': 'Engineering', 'Biomedical Engineering': 'Engineering',
  'Industrial Engineering': 'Engineering', 'Aerospace Engineering': 'Engineering', 'Mechatronics Engineering': 'Engineering', 'Finance': 'Business', 'Accounting': 'Business',
  'Commerce': 'Business', 'Business Administration': 'Business', 'Economics': E, 'Data Science': E, 'Statistics': E, '': E
})
add(ORACLE, {
  'Mechanical Engineering': 'Engineering', 'Electrical Engineering': 'Engineering', 'Computer Engineering': 'Engineering', 'Computer Science': 'Computer Science',
  'Software Engineering': 'Engineering', 'Civil Engineering': 'Engineering', 'Chemical Engineering': 'Engineering', 'Biomedical Engineering': 'Engineering',
  'Industrial Engineering': 'Engineering', 'Aerospace Engineering': 'Engineering', 'Mechatronics Engineering': 'Engineering', 'Finance': 'Business Administration', 'Accounting': E,
  'Commerce': 'Business Administration', 'Business Administration': 'Business Administration', 'Economics': E, 'Data Science': E, 'Statistics': E, '': E
})
add(ADVERSARIAL, Object.fromEntries(['Mechanical Engineering', 'Electrical Engineering', 'Computer Engineering', 'Computer Science', 'Software Engineering', 'Civil Engineering', 'Chemical Engineering', 'Biomedical Engineering', 'Industrial Engineering', 'Aerospace Engineering', 'Mechatronics Engineering', 'Finance', 'Accounting', 'Commerce', 'Business Administration', 'Economics', 'Data Science', 'Statistics', ''].map(m => [m, E])) as Record<string, null>)
// Ones in ADVERSARIAL that are exactly right for their own major must still be found (so the list is not just all-empty).
rows.push(['Computer Engineering', ADVERSARIAL, 'Computer Engineering'], ['Aerospace Engineering', ADVERSARIAL, 'Aerospace Engineering'], ['Software Engineering', ADVERSARIAL, 'Software Engineering'], ['Mathematics', ADVERSARIAL, 'Mathematics'])
rows.splice(rows.findIndex(r => r[0] === 'Computer Engineering' && r[1] === ADVERSARIAL && r[2] === E), 1)
rows.splice(rows.findIndex(r => r[0] === 'Aerospace Engineering' && r[1] === ADVERSARIAL && r[2] === E), 1)
rows.splice(rows.findIndex(r => r[0] === 'Software Engineering' && r[1] === ADVERSARIAL && r[2] === E), 1)
// Trap pairs: [major, the near-miss alone -> empty, near-miss + the real one -> the real one]
const traps: [string, string[], string][] = [
  ['Computer Science', ['Computer Engineering', 'Computer Science and Engineering', 'Computational Science'], 'Computer Science'],
  ['Computer Engineering', ['Computer Science', 'Computer Engineering Technology'], 'Computer Engineering'],
  ['Software Engineering', ['Computer Science', 'Software Engineering Technology'], 'Software Engineering'],
  ['Finance', ['Financial Engineering', 'Financial Mathematics', 'Finance and Accounting'], 'Finance'],
  ['Economics', ['Business Economics', 'Home Economics', 'Economics and Finance'], 'Economics'],
  ['Business Administration', ['Business Analytics', 'Business Economics'], 'Business Administration'],
  ['Electrical Engineering', ['Electrical Engineering Technology', 'Electronics Engineering', 'Electrical Engineering Technician'], 'Electrical Engineering'],
  ['Accounting', ['Accounting Technician', 'Forensic Accounting'], 'Accounting'],
  ['Commerce', ['E-Commerce', 'Commerce Technology'], 'Commerce'],
  ['Statistics', ['Biostatistics', 'Statistics and Data Science'], 'Statistics'],
  ['Civil Engineering', ['Civil Engineering Technology', 'Civil Engineering Technician'], 'Civil Engineering'],
  ['Chemical Engineering', ['Chemistry', 'Chemical Engineering Technology', 'Biochemical Engineering'], 'Chemical Engineering'],
  ['Data Science', ['Data Analytics', 'Computer Science', 'Statistics'], 'Data Science'],
  ['Mechanical Engineering', ['Electro-Mechanical Engineering', 'Mechatronics Engineering', 'Mechanical Engineering Technology'], 'Mechanical Engineering']
]
for (const [m, near, real] of traps) { rows.push([m, near, E]); rows.push([m, [...near, real], real]) }
// Layout variants of the exact discipline.
rows.push(['Finance', ['Finance (BCom)'], 'Finance (BCom)'], ['Finance', ['Commerce - Finance'], 'Commerce - Finance'], ['Finance', ['Commerce - Accounting', 'Finance - Accounting'], E], ['Mechanical Engineering', ['Engineering, Aerospace', 'Engineering, Mechanical'], 'Engineering, Mechanical'],
  ['Electrical Engineering', ['Engineering, Electrical'], 'Engineering, Electrical'], ['Computer Science', ['Computer Science (BSc)'], 'Computer Science (BSc)'], ['Computer Science', ['Computer Science, B.S.'], 'Computer Science, B.S.'],
  ['Electrical Engineering', ['Electrical and Computer Engineering'], 'Electrical and Computer Engineering'], ['Computer Science', ['Computing', 'Other'], 'Computing'], ['Finance', ['Other', 'Humanities'], E])

// Fix round: every wrong pick the reviewer's attack scripts found. A bare "X" never stands for "X Engineering" (except the
// owner's reviewed "Mechanical"), joined programs only from the allow-list, "Engineering Physics" is one phrase.
const R = (m: string, opts: string[], want: string | null): void => { rows.push([m, opts, want]) }
R('Environmental Engineering', ['Environmental'], E); R('Environmental Engineering', ['Environmental Science', 'Environmental'], E)
R('Computer Engineering', ['Computer'], E); R('Computer Engineering', ['Computer', 'Computer Science'], E)
R('Biomedical Engineering', ['Biomedical'], E); R('Engineering Physics', ['Physics'], E)
R('Engineering Physics', ['Physics', 'Applied Physics', 'Engineering'], 'Engineering'); R('Engineering Physics', ['Engineering Physics', 'Physics'], 'Engineering Physics')
R('Physics', ['Engineering Physics'], E); R('Engineering Physics', ['Biomedical Engineering and Physics'], E); R('Engineering Physics', ['Engineering Physics and Mathematics'], E)
R('Systems Design Engineering', ['Systems'], E); R('Industrial Engineering', ['Industrial', 'Industrial Design'], E); R('Chemical Engineering', ['Chemical', 'Chemistry'], E)
R('Software Engineering', ['Software', 'Software Development'], E); R('Mechatronics Engineering', ['Mechatronics'], E)
R('Mechanical Engineering', ['Mechanical and Nuclear Engineering'], E)
R('Mechanical Engineering', ['Mechanical Engineering and Business', 'Mechanical Engineering and Management'], E)
R('Mechanical Engineering', ['Mechanical and Aerospace Engineering'], 'Mechanical and Aerospace Engineering'); R('Mechanical Engineering', ['Aerospace and Mechanical Engineering'], 'Aerospace and Mechanical Engineering')
R('Mechanical Engineering', ['Engineering, Mechanical, Aerospace'], E)
R('Electrical Engineering', ['Electrical and Mechanical Engineering'], E); R('Electrical Engineering', ['Electrical and Electronics Engineering'], E)
R('Electrical Engineering', ['Electrical and Computer Engineering'], 'Electrical and Computer Engineering'); R('Computer Engineering', ['Electrical and Computer Engineering'], 'Electrical and Computer Engineering')
R('Computer Engineering', ['Computer and Software Engineering'], E); R('Civil Engineering', ['Civil and Architectural Engineering', 'Civil and Environmental Engineering'], E)
R('Chemical Engineering', ['Chemical and Biological Engineering'], E); R('Aerospace Engineering', ['Mechanical and Aerospace Engineering'], E); R('Environmental Engineering', ['Civil and Environmental Engineering'], E)
// Program variants that do not change the discipline (accepted), next to the near-misses that do (still rejected).
for (const o of ['Mechanical Engineering Co-op', 'Mechanical Engineering - Co-op', 'Mechanical Engineering (Co-op)', 'Mechanical Engineering Co-operative', 'Mechanical Engineering Coop', 'Mechanical Engineering Honours', 'Mechanical Engineering (Hons)', 'Mechanical Engineering Specialist', 'Mechanical Engineering Science', 'Applied Mechanical Engineering', 'Mechanical Design Engineering', 'Mechanical Systems Engineering', 'Mechanical Manufacturing Engineering', 'Mechanical Engineering Program'])
  R('Mechanical Engineering', [o, 'Civil Engineering'], o)
for (const o of ['Mechanical Engineering and Management', 'Mechanical Engineering and Business', 'Mechanical Engineering Technology', 'Electro-Mechanical Engineering', 'Mechanical Engineering Technology Co-op', 'Mechanical Power Engineering', 'Aerospace Mechanical Systems Engineering'])
  R('Mechanical Engineering', [o, 'Civil Engineering'], E)
R('Finance', ['Finance Co-op'], 'Finance Co-op'); R('Finance', ['Finance (Honours)'], 'Finance (Honours)'); R('Computer Science', ['Computer Science Honours'], 'Computer Science Honours')
R('Electrical Engineering', ['Electrical Engineering Co-op'], 'Electrical Engineering Co-op'); R('Computer Engineering', ['Computer Systems Engineering'], E); R('Computer Engineering', ['Computer Engineering Science'], 'Computer Engineering Science')
R('Mathematics', ['Applied Mathematics'], E); R('Computer Science', ['Applied Computer Science'], E); R('Economics', ['Applied Economics'], E)
R('Mechanical Engineering', ['Engineering', 'Mechanical Engineering Co-op'], 'Mechanical Engineering Co-op')
for (const o of ['Mechanical and Industrial Engineering', 'Mechanical & Industrial Engineering', 'Industrial and Mechanical Engineering', 'Mechanical and Mechatronics Engineering', 'Mechanical and Manufacturing Engineering', 'Engineering, Mechanical & Industrial', 'Mechanical Engineering Option']) R('Mechanical Engineering', [o, 'Civil Engineering'], o)
R('Mechanical Engineering', ['Engineering', 'Mechanical and Industrial Engineering', 'Mechanical Engineering'], 'Mechanical Engineering')
R('Industrial Engineering', ['Mechanical and Industrial Engineering'], E); R('Mechatronics Engineering', ['Mechanical and Mechatronics Engineering'], E); R('Electrical Engineering', ['Electrical and Industrial Engineering'], E)
for (const o of ['Mechanical and Nuclear Engineering', 'Mechanical and Civil Engineering', 'Mechanical Engineering and Management', 'Mechanical Engineering and Business', 'Mechanical and Industrial Engineering Technology', 'Mechanical and Industrial Management'])
  R('Mechanical Engineering', [o, 'Civil Engineering'], E)
// Still right: the explicit "Engineering, X" / "X Engineering" forms and the owner's bare "Mechanical".
for (const d of ['Computer', 'Environmental', 'Biomedical', 'Physics', 'Civil']) { R(`${d} Engineering`, [`Engineering, ${d}`], `Engineering, ${d}`); R(`${d} Engineering`, [`Engineering - ${d}`], `Engineering - ${d}`) }
R('Mechanical Engineering', ['Mechanical Engineering Technician', 'Mechanical'], 'Mechanical')
// Exact > allow-listed joint > broader category
R('Mechanical Engineering', ['Engineering', 'Mechanical and Aerospace Engineering'], 'Mechanical and Aerospace Engineering')
R('Mechanical Engineering', ['Engineering', 'Mechanical and Aerospace Engineering', 'Mechanical Engineering'], 'Mechanical Engineering')
R('Electrical Engineering', ['Engineering', 'Electrical and Computer Engineering'], 'Electrical and Computer Engineering')

let bad = 0
for (const [m, opts, want] of rows) {
  const r = _test.pickStudy(m, opts); const got = r.index < 0 ? null : opts[r.index]
  if (got !== want) { bad++; console.log(`FAIL ${JSON.stringify(m)} in [${opts.slice(0, 6).join(' | ')}${opts.length > 6 ? ' ...' : ''}] -> ${got} (wanted ${want})`) }
}
// An empty major must never throw or answer.
if (_test.studyTerms('').length || _test.studyTerms('   ').length) { bad++; console.log('FAIL studyTerms of an empty major') }
if (_test.studyChooser('')(WORKDAY_BIG) !== -1 || _test.studyChooser('   ', true)(GREENHOUSE) !== -1) { bad++; console.log('FAIL empty major picked something') }
// Saved answers, AI answers and rule answers never reach a field of study unchecked (guardStudy), and study fields are detected widely.
const F = (label: string, kind: string, options: string[] = [], extra: Record<string, unknown> = {}): never => ({ idx: 1, kind, inputType: '', label, question: '', section: '', name: '', required: true, value: '', options, maxLength: 0, multi: false, ...extra }) as never
const prof = (major: string, answers: { q: string; a: string }[] = []): never => ({ major, answers }) as never
const check = (name: string, ok: boolean): void => { if (!ok) { bad++; console.log('FAIL ' + name) } }
const CE = ['Electrical Engineering', 'Computer Engineering', 'Mathematics']
check('saved CS must not become Computer Engineering', _test.withSaved(F('Field of study', 'dropdown', CE), undefined, prof('Computer Science', [{ q: 'Field of study', a: 'Computer Science' }])) === undefined)
check('saved major ignored even when it matches an option', _test.withSaved(F('Field of study', 'dropdown', ['Mathematics', 'Applied Mathematics']), undefined, prof('Mathematics', [{ q: 'Field of study', a: 'Applied Mathematics' }])) === undefined)
check('saved answers still work for other questions', _test.withSaved(F('Are you willing to relocate?', 'dropdown', ['Yes', 'No']), undefined, prof('x', [{ q: 'Are you willing to relocate?', a: 'Yes' }])) === 'Yes')
const g = (label: string, kind: string, opts: string[], v: unknown, major: string, extra: Record<string, unknown> = {}): unknown => _test.guardStudy(F(label, kind, opts, extra), v as never, major)
check('AI Computer Engineering for CS dropped', g('Major', 'dropdown', CE, 'Computer Engineering', 'Computer Science') === undefined)
check('AI Mechanical Engineering Technology dropped', g('Major', 'dropdown', ['Mechanical Engineering Technology', 'Civil Engineering'], 'Mechanical Engineering Technology', 'Mechanical Engineering') === undefined)
check('AI exact option kept', g('Major', 'dropdown', ['Finance', 'Accounting'], 'Finance', 'Finance') === 'Finance')
check('AI answer for an empty major dropped', g('Major', 'dropdown', ['Finance'], 'Finance', '') === undefined)
check('AI Business Economics for Economics dropped', g('Major', 'combobox', ['Business Economics', 'Economics'], 'Business Economics', 'Economics') === undefined)
check('free-text major must equal the profile', g('Field of study', 'text', [], 'Aerospace', 'Finance') === 'Finance')
check('free-text with no major dropped', g('Field of study', 'text', [], 'Aerospace', '') === undefined)
check('checkbox list keeps only acceptable values', JSON.stringify(g('Major', 'checkboxes', ['Finance', 'Accounting', 'Economics'], ['Finance', 'Accounting'], 'Finance')) === '["Finance"]')
check('checkbox list with none acceptable dropped', g('Major', 'checkboxes', ['Accounting'], ['Accounting'], 'Finance') === undefined)
check('boolean answer for a study field dropped', g('Major', 'checkboxes', [], true, 'Finance') === undefined)
check('non-study field untouched', g('Do you need sponsorship?', 'dropdown', ['Yes', 'No'], 'No', 'Finance') === 'No')
for (const [label, section, want] of [
  ['Major', '', true], ['Majors', '', true], ['Major / Minor', '', true], ['Field of study (other)', '', true], ['Fields of study', '', true], ['Areas of study', '', true], ['Concentration', 'Education', true],
  ['Course of study', '', true], ['Academic program', '', true], ['Degree program', '', true], ['Specialisation', 'Education', true], ['Specialization', 'Education', true], ['Specialization', 'Skills', false], ['Concentration', '', false], ['Program', 'Education', true], ['Program name', 'Education 1', true],
  ['Field', 'School', true], ['Subject', 'Education', true],
  ['Program', '', false], ['Referral program', '', false], ['How did you hear about this program?', '', false], ['Subject', 'Contact', false], ['Field', 'Work Experience 1', false],
  ['If other, please specify your major', '', false], ['Minor', 'Education', false], ['Major accomplishment', '', false], ['Describe a major project', '', false], ['Do you have a majority stake?', '', false]
] as [string, string, boolean][]) check(`isStudy(${label} | ${section}) = ${want}`, _test.isStudy(F(label, 'text', [], { section })) === want)
check('isStudy: lists yes, textarea and file never', !_test.isStudy(F('Major', 'textarea')) && _test.isStudy(F('Major', 'checkboxes')) && !_test.isStudy(F('Major', 'file')))
const rule = (label: string): string => _test.ruleAnswer(F(label, 'text'), { major: 'MAJ', school: 'SCH' } as never, {} as never)
check('rule: major', rule('Major') === 'MAJ' && rule('Field of study') === 'MAJ' && rule('College major') === 'MAJ')
check('rule: majority / major accomplishment are not the major', rule('Majority shareholder?') !== 'MAJ' && rule('Major accomplishment') !== 'MAJ')
check('rule: school', rule('University') === 'SCH')
// Fix round 2: ordinary questions that only mention a program or a major are NOT the field of study (reviewer r2/r3), real ones still are.
const yn = ['Yes', 'No']
for (const [label, kind, opts, section, want] of [
  ['Are you currently enrolled in a degree program?', 'radio', yn, '', false], ['Are you currently enrolled in an academic program?', 'dropdown', yn, '', false],
  ['Which study program are you in?', 'radio', ['Co-op', 'Regular'], '', false], ['Are you in a co-op program or study program?', 'radio', yn, '', false],
  ['Which program are you applying to?', 'dropdown', ['Summer Internship', 'Co-op'], '', false], ['Are you available for a 4 month program starting May', 'radio', yn, 'Education', false],
  ['Have you ever been subject to disciplinary action?', 'radio', yn, '', false], ['Describe any disciplinary action', 'textarea', [], '', false],
  ['Why did you choose your major?', 'textarea', [], '', false], ['What did you enjoy most about your major?', 'textarea', [], '', false], ['Describe a major project', 'textarea', [], '', false],
  ['Why did you choose your major?', 'text', [], '', false], ['Do you have a concentration of skills in Python?', 'text', [], '', false], ['Specialization', 'text', [], 'Skills', false],
  ['Referral program', 'text', [], '', false], ['How did you hear about this program', 'text', [], '', false], ['Subject line', 'text', [], '', false], ['Field', 'text', [], '', false], ['Major accomplishments', 'textarea', [], '', false],
  ['Program start date', 'text', [], '', false], ['Field', 'text', [], 'Work Experience', false], ['Minor', 'text', [], '', false], ['Other', 'text', [], '', false],
  ['Program', 'text', [], 'Education', true], ['Subject', 'text', [], 'Education', true], ['Area of study', 'checkboxes', ['Mechanical Engineering', 'Finance'], '', true], ['Major / Minor', 'text', [], '', true],
  ['Field of study (other)', 'text', [], '', true], ['Field of study', 'dropdown', ['Business', 'Engineering', 'Computer Science', 'Other'], '', true], ['Major', 'combobox', [], '', true],
  ['What is your field of study?', 'dropdown', ['Electrical Engineering', 'Computer Engineering', 'Mathematics'], '', true],
  ['Degree program', 'dropdown', ['Accounting', 'Finance', 'Marketing'], '', true], ['Field of study', 'dropdown', ['Select one', 'A1', 'B2', 'C3', 'D4', 'E5', 'F6', 'G7', 'H8', 'I9'], '', true],
  ['Field of study', 'radio', yn, '', false]
] as [string, string, string[], string, boolean][]) check(`r2 isStudy(${label} | ${kind} | ${section}) = ${want}`, _test.isStudy(F(label, kind, opts, { section })) === want)
// A non-study answer passes through untouched (it is not guarded).
check('enrolled-in-degree answer untouched', g('Are you currently enrolled in a degree program?', 'radio', yn, 'Yes', 'Mechanical Engineering') === 'Yes')
check('co-op program answer untouched', g('Which study program are you in?', 'radio', ['Co-op', 'Regular'], 'Co-op', 'Finance') === 'Co-op')
check('why-major textarea untouched', g('Why did you choose your major?', 'textarea', [], 'Because I like it', 'Finance') === 'Because I like it')
// Fix round 3 (r5): an unambiguous "Field of study" / "Major" is a study field whatever its options look like; the guard then leaves a non-match empty.
for (const o of [['Mechanical', 'Electrical', 'Civil', 'Chemical', 'Other'], ['ME', 'EE', 'CS', 'Other'], ['Other'], ['Aerospace', 'Biomedical', 'Industrial', 'Other'], ['Mechanical', 'Civil', 'Other'], ['Finance', 'Accounting', 'Other']])
  for (const l of ['Field of study', 'Major', 'Discipline', 'Area of study', 'Major / Minor']) check(`r5 isStudy(${l} | ${o.join(',')})`, _test.isStudy(F(l, 'dropdown', o)))
for (const o of [['Aerospace', 'Biomedical', 'Industrial', 'Other'], ['Software', 'Mechatronics', 'Computer']]) check('r5 ambiguous term with bare discipline options', _test.isStudy(F('Degree program', 'dropdown', o)))
check('r5 ambiguous term with ME/EE stays an ordinary question', !_test.isStudy(F('Degree program', 'dropdown', ['ME', 'EE', 'CS', 'Other'])))
check('r5 Yes/No Major question is not a study field', !_test.isStudy(F('Have you declared a major?', 'radio', ['Yes', 'No'])))
check('r5 ME/EE/CS list with a Mechanical major: nothing is picked', _test.pickStudy('Mechanical Engineering', ['ME', 'EE', 'CS', 'Other']).index < 0)
check('r5 ME/EE/CS: AI answer "ME" dropped', g('Field of study', 'dropdown', ['ME', 'EE', 'CS', 'Other'], 'ME', 'Mechanical Engineering') === undefined)
check('r5 ["Other"]: AI answer "Other" dropped', g('Major', 'dropdown', ['Other'], 'Other', 'Finance') === undefined)
check('r5 Aerospace/Biomedical list: Mechanical major drops "Aerospace"', g('Major', 'dropdown', ['Aerospace', 'Biomedical', 'Industrial', 'Other'], 'Aerospace', 'Mechanical Engineering') === undefined)
check('r5 Mechanical/Civil/Other: Mechanical major keeps the owner pick', g('Major', 'dropdown', ['Mechanical', 'Civil', 'Other'], 'Mechanical', 'Mechanical Engineering') === 'Mechanical')
check('r5 Mechanical/Civil/Other: Civil Engineering major gets nothing', g('Major', 'dropdown', ['Mechanical', 'Civil', 'Other'], 'Civil', 'Civil Engineering') === undefined)
console.log('allowed broader categories:'); for (const m of ['Mechanical Engineering', 'Finance', 'Accounting', 'Commerce', 'Business Administration', 'Economics', 'Computer Science', 'Data Science', 'Statistics', 'Electrical Engineering Technology', '']) console.log(`  ${m || '(empty)'}: ${_test.studyBroader(m).join(' / ') || '(none)'}`)
console.log(bad ? `${bad} FAILED of ${rows.length}` : `all ${rows.length} passed`); process.exit(bad ? 1 : 0)
