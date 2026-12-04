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

let bad = 0
for (const [m, opts, want] of rows) {
  const r = _test.pickStudy(m, opts); const got = r.index < 0 ? null : opts[r.index]
  if (got !== want) { bad++; console.log(`FAIL ${JSON.stringify(m)} in [${opts.slice(0, 6).join(' | ')}${opts.length > 6 ? ' ...' : ''}] -> ${got} (wanted ${want})`) }
}
// An empty major must never throw or answer.
if (_test.studyTerms('').length || _test.studyTerms('   ').length) { bad++; console.log('FAIL studyTerms of an empty major') }
if (_test.studyChooser('')(WORKDAY_BIG) !== -1 || _test.studyChooser('   ', true)(GREENHOUSE) !== -1) { bad++; console.log('FAIL empty major picked something') }
console.log('allowed broader categories:'); for (const m of ['Mechanical Engineering', 'Finance', 'Accounting', 'Commerce', 'Business Administration', 'Economics', 'Computer Science', 'Data Science', 'Statistics', 'Electrical Engineering Technology', '']) console.log(`  ${m || '(empty)'}: ${_test.studyBroader(m).join(' / ') || '(none)'}`)
console.log(bad ? `${bad} FAILED of ${rows.length}` : `all ${rows.length} passed`); process.exit(bad ? 1 : 0)
