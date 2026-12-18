// Fields of study the app can search for. Everything that differs by field (title rules, search words, extra employers)
// hangs off the FieldId. Mechanical engineering is the original behaviour and keeps its exact strings and rules.
export type FieldId = 'mechanical' | 'electrical' | 'computer' | 'software' | 'civil' | 'chemical' | 'biomedical' | 'industrial' | 'aerospace' | 'finance' | 'accounting' | 'business' | 'economics' | 'data' | 'other'
export type FieldFamily = 'hardware' | 'software' | 'civil' | 'business'
export type HomeRegion = 'ontario' | 'canada' | 'none'

export const FIELDS: { id: FieldId; label: string; family: FieldFamily[] }[] = [
  { id: 'mechanical', label: 'Mechanical Engineering', family: ['hardware'] },
  { id: 'electrical', label: 'Electrical Engineering', family: ['hardware'] },
  { id: 'computer', label: 'Computer Engineering', family: ['hardware', 'software'] },
  { id: 'software', label: 'Software Engineering / Computer Science', family: ['software'] },
  { id: 'civil', label: 'Civil Engineering', family: ['civil'] },
  { id: 'chemical', label: 'Chemical Engineering', family: ['hardware'] },
  { id: 'biomedical', label: 'Biomedical Engineering', family: ['hardware'] },
  { id: 'industrial', label: 'Industrial Engineering', family: ['hardware'] },
  { id: 'aerospace', label: 'Aerospace Engineering', family: ['hardware'] },
  { id: 'finance', label: 'Finance', family: ['business'] },
  { id: 'accounting', label: 'Accounting', family: ['business'] },
  { id: 'business', label: 'Business / Commerce', family: ['business'] },
  { id: 'economics', label: 'Economics', family: ['business'] },
  { id: 'data', label: 'Data Science / Statistics', family: ['software'] },
  { id: 'other', label: 'Other (my own keywords)', family: [] }
]

export const isFieldId = (x: unknown): x is FieldId => typeof x === 'string' && FIELDS.some(f => f.id === x)
export const familiesOf = (field: FieldId | '' | undefined): FieldFamily[] => FIELDS.find(f => f.id === field)?.family ?? []
export const fieldLabel = (field: FieldId | ''): string => FIELDS.find(f => f.id === field)?.label ?? ''

/** The comma-separated extra title words from the profile, cleaned: lower case, 2 to 40 characters, at most 12. */
export function parseKeywords(text: string | undefined): string[] {
  const out: string[] = []
  for (const k of (text || '').split(/[,;\n]/)) { const w = k.trim().toLowerCase().replace(/\s+/g, ' '); if (w.length >= 2 && w.length <= 40 && !out.includes(w)) out.push(w) }
  return out.slice(0, 12)
}

/** Query words each source sends. For mechanical these are exactly the original literals. */
export interface SearchTerms {
  workday: string[]          // Workday searchText
  jobbank: string[]          // Job Bank searchstring
  adzuna: { what: string; country: 'ca' | 'us'; home: boolean }[]   // home = restricted to the home region when it is Ontario
  amazon: string[]; google: string[]; apple: string[]; oracle: string[]
}

interface Words { p1: string; p2?: string; g: string; full: string; role: string; alt: string }
const WORDS: Record<Exclude<FieldId, 'mechanical' | 'other'>, Words> = {
  electrical: { p1: 'electrical', p2: 'power systems', g: 'engineering', full: 'electrical engineering', role: 'electrical engineer', alt: 'hardware engineer' },
  computer: { p1: 'computer engineering', p2: 'embedded', g: 'engineering', full: 'computer engineering', role: 'computer engineer', alt: 'software engineer' },
  software: { p1: 'software', p2: 'developer', g: 'software', full: 'software engineering', role: 'software engineer', alt: 'software developer' },
  civil: { p1: 'civil', p2: 'structural', g: 'engineering', full: 'civil engineering', role: 'civil engineer', alt: 'structural engineer' },
  chemical: { p1: 'chemical', p2: 'process', g: 'engineering', full: 'chemical engineering', role: 'chemical engineer', alt: 'process engineer' },
  biomedical: { p1: 'biomedical', p2: 'medical device', g: 'engineering', full: 'biomedical engineering', role: 'biomedical engineer', alt: 'medical device engineer' },
  industrial: { p1: 'industrial', p2: 'supply chain', g: 'operations', full: 'industrial engineering', role: 'industrial engineer', alt: 'supply chain' },
  aerospace: { p1: 'aerospace', p2: 'propulsion', g: 'engineering', full: 'aerospace engineering', role: 'aerospace engineer', alt: 'mechanical engineer' },
  finance: { p1: 'finance', p2: 'investment', g: 'analyst', full: 'finance', role: 'financial analyst', alt: 'investment banking' },
  accounting: { p1: 'accounting', p2: 'audit', g: 'analyst', full: 'accounting', role: 'accounting', alt: 'audit' },
  business: { p1: 'business', p2: 'marketing', g: 'analyst', full: 'business', role: 'business analyst', alt: 'marketing' },
  economics: { p1: 'economics', p2: 'policy', g: 'analyst', full: 'economics', role: 'economics research', alt: 'policy analyst' },
  data: { p1: 'data science', p2: 'machine learning', g: 'analytics', full: 'data science', role: 'data scientist', alt: 'data analyst' }
}

const uniq = (a: string[]): string[] => [...new Set(a)]

export function searchTerms(field: FieldId, keywordText = ''): SearchTerms {
  const kws = parseKeywords(keywordText).slice(0, 4)
  const kwIntern = kws.map(k => `${k} intern`), kwCoop = kws.map(k => `${k} co-op`)
  if (field === 'mechanical') return {
    workday: ['mechanical intern', 'mechanical co-op', 'engineering intern', 'engineering student', ...kwIntern],
    jobbank: ['mechanical engineering intern', 'mechanical engineering co-op', 'mechanical engineering student', 'engineering intern', 'engineering co-op student', ...kwIntern],
    adzuna: [
      { country: 'ca', what: 'mechanical engineering intern', home: true }, { country: 'ca', what: 'mechanical engineering co-op', home: true },
      { country: 'ca', what: 'mechanical engineering intern', home: false }, { country: 'us', what: 'mechanical engineering intern', home: false },
      ...kwIntern.flatMap(w => [{ country: 'ca' as const, what: w, home: true }, { country: 'us' as const, what: w, home: false }])
    ],
    amazon: ['mechanical engineer intern', 'hardware engineer intern', 'mechanical co-op', ...kwIntern],
    google: ['mechanical engineer intern', 'hardware engineering intern', 'product design engineering intern', ...kwIntern],
    apple: ['mechanical engineering internship', 'hardware engineering intern', 'undergrad engineering internships', 'product design intern', ...kwIntern],
    oracle: ['mechanical intern', 'engineering intern', 'engineering co-op', ...kwIntern]
  }
  if (field === 'other') {
    const w = kws.length ? uniq([...kwIntern, ...kwCoop]) : ['intern', 'co-op']
    return { workday: w, jobbank: w, adzuna: w.flatMap(x => [{ country: 'ca' as const, what: x, home: true }, { country: 'us' as const, what: x, home: false }]), amazon: w, google: w, apple: w, oracle: w }
  }
  const w = WORDS[field]
  return {
    workday: uniq([`${w.p1} intern`, `${w.p1} co-op`, `${w.g} intern`, `${w.g} student`, ...(w.p2 ? [`${w.p2} intern`] : []), ...kwIntern]),
    jobbank: uniq([`${w.full} intern`, `${w.full} co-op`, `${w.full} student`, `${w.g} intern`, `${w.g} co-op student`, ...kwIntern]),
    adzuna: [
      { country: 'ca', what: `${w.full} intern`, home: true }, { country: 'ca', what: `${w.full} co-op`, home: true },
      { country: 'ca', what: `${w.full} intern`, home: false }, { country: 'us', what: `${w.full} intern`, home: false },
      ...kwIntern.flatMap(x => [{ country: 'ca' as const, what: x, home: true }, { country: 'us' as const, what: x, home: false }])
    ],
    amazon: uniq([`${w.role} intern`, `${w.alt} intern`, `${w.p1} co-op`, ...kwIntern]),
    google: uniq([`${w.role} intern`, `${w.alt} intern`, `${w.p1} internship`, ...kwIntern]),
    apple: uniq([`${w.role} internship`, `${w.alt} intern`, `${w.p1} intern`, ...kwIntern]),
    oracle: uniq([`${w.p1} intern`, `${w.g} intern`, `${w.g} co-op`, ...kwIntern])
  }
}

/** SimplifyJobs list categories whose postings are read whatever the title says. Mechanical: Hardware (as before). */
export function simplifyCategories(field: FieldId): string[] {
  if (field === 'mechanical') return ['Hardware']
  const fam = familiesOf(field)
  return [...(fam.includes('hardware') ? ['Hardware'] : []), ...(fam.includes('software') ? ['Software Engineering', 'Data Science, AI & Machine Learning'] : [])]
}
