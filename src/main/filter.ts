import type { RawJob, Region } from '../shared/types'
import { KNOWN, MOTORSPORT, US_DEFENSE } from './companies'
import { isFieldId, parseKeywords, type FieldId, type HomeRegion } from '../shared/fields'

const ONTARIO = /\b(ontario|toronto|ottawa|mississauga|brampton|hamilton|waterloo|kitchener|cambridge, on|london, on|markham|vaughan|oakville|burlington|oshawa|windsor, on|guelph|kingston, on|barrie|sudbury|thunder bay|st\.? catharines|niagara|richmond hill|ajax|pickering|whitby|milton, on|kanata|peterborough|sarnia|woodstock, on|alliston|ingersoll|aurora, on|newmarket|concord, on|etobicoke|scarborough|north york|stoney creek|brantford|chatham|belleville|cornwall, on|bolton, on|tiverton|chalk river|clarington|darlington|gta)\b|,\s*ON\b|\bON,\s*(CA|CAN|Canada)\b/i
const CANADA = /\b(canada|quebec|québec|montreal|montréal|british columbia|vancouver|alberta|calgary|edmonton|manitoba|winnipeg|saskatchewan|saskatoon|regina|nova scotia|halifax|new brunswick|newfoundland|victoria, bc|burnaby|richmond, bc|laval|longueuil|mirabel|saint-laurent|dorval)\b|,\s*(QC|BC|AB|MB|SK|NS|NB|NL|PE)\b|\bCAN\b/i
const US_STATES = 'AL AK AZ AR CA CO CT DE FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY DC'
const US_NAMES = 'alabama alaska arizona arkansas california colorado connecticut delaware florida georgia hawaii idaho illinois indiana iowa kansas kentucky louisiana maine maryland massachusetts michigan minnesota mississippi missouri montana nebraska nevada new hampshire|new jersey|new mexico|new york|north carolina|north dakota|ohio oklahoma oregon pennsylvania rhode island|south carolina|south dakota|tennessee texas utah vermont virginia washington west virginia|wisconsin wyoming'
const USA = new RegExp(`\\b(united states|usa|u\\.s\\.a?\\.?|us-[a-z]{2}|${US_NAMES.replace(/ (?![a-z]+\|)/g, '|')})\\b|,\\s*(${US_STATES.split(' ').join('|')})\\b|\\bUS\\b|\\b(${US_STATES.split(' ').join('|')})\\s*-\\s|\\bUS,|-\\s*US\\b`, 'i')
const ELSEWHERE = /\b(india|china|japan|korea|germany|france|united kingdom|uk|england|ireland|mexico|brazil|singapore|taiwan|israel|poland|netherlands|australia|new zealand|italy|spain|sweden|switzerland|malaysia|philippines|vietnam|thailand|czech|hungary|romania|austria|belgium|denmark|norway|finland|portugal|turkey|uae|dubai|saudi|egypt|south africa|costa rica|colombia|argentina|chile|bangalore|bengaluru|hyderabad|pune|chennai|shanghai|beijing|shenzhen|tokyo|munich|berlin|paris|london, (uk|england)|penang|auckland|armenia|yerevan|georgia, (ge|tbilisi)|tbilisi|bulgaria|croatia|estonia|latvia|lithuania|slovenia|iceland|cyprus|malta|luxembourg|slovakia|taipei|tel aviv|haifa|dublin|eemshaven|hong kong|indonesia|qatar|serbia|greece|ukraine|peru|morocco|kenya|nigeria|pakistan|bangladesh|sri lanka|maranello|faenza|hinwil|viry-ch[aâ]tillon)\b/i
// United Kingdom. A UK job is kept only at a well-known employer (KNOWN), the same bar as US jobs outside the four key areas.
const UK = /\b(united kingdom|great britain|england|scotland|(?<!new south )wales|northern ireland|london|manchester|birmingham|bristol|derby|coventry|sheffield|leeds|glasgow|edinburgh|belfast|filton|broughton|swindon|milton keynes|gaydon|solihull|whitley|crewe|woking|silverstone|brackley|malmesbury|hullavington|culham|abingdon|stevenage|southampton|nottingham|liverpool|cardiff|aberdeen|newcastle upon tyne|sunderland|cambridge,\s*(uk|england|gb)|oxford,\s*(uk|england|gb)|reading,\s*(uk|england|berkshire)|enstone|banbury|brixworth|bicester|grove,\s*(oxfordshire|uk|england|gb|wantage))\b|\b(UK|GB|GBR)\b/i
// Three-letter country codes, as Amazon and Boeing write them ("Luxembourg, LUX", "GBR - Hounslow").
const ISO3_ELSEWHERE = /\b(SGP|LUX|DEU|ITA|POL|IND|JPN|CHN|FRA|ESP|MEX|BRA|AUS|IRL|NLD|ISR|KOR|TWN|CZE|ROU|CRI|ARE|SAU|ZAF|QAT|MYS|PHL|SWE|CHE|BEL|AUT|TUR|EGY|COL|ARG|CHL|SVK|HUN|PRT|DNK|NOR|FIN|NZL|VNM|THA|IDN|HKG|SRB|GRC|UKR|BGR|JOR|BHR|KWT|OMN|MAR)\b/

// The four US areas where lesser-known employers are still kept. New York means the city, not the state.
const KEY_US = new RegExp([
  String.raw`\b(california|texas|florida|new york city|nyc|new york,\s*(ny|new york)|brooklyn|manhattan|queens|bronx|long island city|staten island)\b`,
  String.raw`,\s*(CA|TX|FL)\b(?!\s*,\s*(CA|CAN|Canada)\b)|\b(CA|TX|FL)\s*-\s|\bUS-(CA|TX|FL)\b`,
  String.raw`\b(san francisco|los angeles|san diego|san jose|palo alto|mountain view|sunnyvale|santa clara|cupertino|hawthorne|el segundo|long beach|irvine|fremont|oakland|menlo park|redwood city|torrance|costa mesa|santa monica|pasadena|bay area|silicon valley|foster city|san mateo|san carlos|alameda|emeryville|berkeley|burbank|culver city|gardena|vandenberg|mojave|sacramento|austin|houston|dallas|san antonio|fort worth|starbase|el paso|plano|cape canaveral|orlando|miami|tampa|jacksonville|kennedy space center|merritt island)\b`
].join('|'), 'i')
/** True when a US location is in California, Texas, Florida or New York City. */
export const inKeyUsArea = (location: string): boolean => KEY_US.test(location || '')
// Companies outside the hand-made KNOWN list that the AI judged large (see sources/company-size.ts). Held here so the
// filter and simplify.ts can read it without importing the AI or database code.
const aiLarge = new Set<string>()
const lc = (s: string): string => s.trim().toLowerCase()
export function setAiLarge(names: Iterable<string>): void { aiLarge.clear(); for (const n of names) aiLarge.add(lc(n)) }
export const isAiLarge = (company: string): boolean => aiLarge.has(lc(company))
/** UK jobs are kept only at well-known employers. */
export const ukAllowed = (company: string): boolean => KNOWN.has(company)
/** Whether a job's US location is allowed for this employer: anywhere for household names, the four key areas for everyone else. */
export const usAllowed = (company: string, location: string): boolean => KNOWN.has(company) || isAiLarge(company) || inKeyUsArea(location)
// Big employers that post one pooled internship for all teams, with a description too general to mention mechanical work.
const POOLED = /\b(product design|hardware|manufacturing design)\b.*\bundergrad/i

// ---- Work-term length. The candidate only wants summer terms of TERM.min to TERM.max months (Profile › Term length).
export const TERM = { min: 4, max: 4 }
/** Shortest internship that is always kept: a 12-week summer term. */
const SUMMER_WEEKS = 12
/** Reads a range like "4-8 months" or "8 to 12 months" from the profile; leaves the default when it cannot. */
export function setTermFromProfile(text: string): void {
  const r = durations(text, false)[0]
  if (r && r[0] >= 1 && r[1] <= 24) { TERM.min = r[0]; TERM.max = r[1] }
}
const WORDNUM: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, eighteen: 18, twenty: 20, 'twenty-four': 24 }
const NUM = `(\\d{1,2}|${Object.keys(WORDNUM).join('|')})`
const DUR = new RegExp(`\\b${NUM}(?:\\s*(?:-|–|—|to|or)\\s*${NUM})?[\\s-]*(weeks?|wks?|months?|mos?)\\b`, 'gi')
// Words that show a duration is about the work term, and words that show it is about something else.
const ABOUT_TERM = /intern|co-?op|\bterm\b|placement|program|duration|lasting|last for|assignment|available|availability|at least|minimum|summer|winter|fall|spring|full-?time/i
const NOT_TERM = /vacation|paid time|\bpto\b|leave|holiday|sick|experience|graduat|within|prior|previous|notice|probation|benefit|bonus|every|per year|tenure|after|ago|past|onboarding|training period|parental|warranty|contract renewal/i
const n2 = (s: string): number => (/^\d+$/.test(s) ? Number(s) : WORDNUM[s.toLowerCase()] ?? NaN)
/** Work-term lengths stated in text, as [shortest, longest] in months. With needContext, only durations near term words count. */
export function durations(text: string, needContext = true): [number, number][] {
  const out: [number, number][] = []
  for (const m of (text || '').matchAll(DUR)) {
    const at = m.index ?? 0
    const before = text.slice(Math.max(0, at - 60), at), after = text.slice(at + m[0].length, at + m[0].length + 45)
    if (needContext && (!ABOUT_TERM.test(before + ' ' + m[0] + ' ' + after) || NOT_TERM.test(before.slice(-35) + ' ' + after.slice(0, 30)))) continue
    let a = n2(m[1])
    const b = m[2] ? n2(m[2]) : a
    // A list of lengths ("4, 8, 12 or 16 month term") offers its shortest too.
    const list = before.match(/(?:\b\d{1,2}\s*(?:,|or|and|\/)\s*)+$/)
    if (list) for (const x of list[0].match(/\d{1,2}/g) || []) a = Math.min(a, Number(x))
    if (!Number.isFinite(a) || !Number.isFinite(b) || a <= 0 || b < a) continue
    const weeks = /^w/i.test(m[3])
    if (weeks && (a < 6 || b > 60)) continue   // "3 weeks" is never a work term
    const f = weeks ? 1 / 4.33 : 1
    out.push([Math.round(a * f * 10) / 10, Math.round(b * f * 10) / 10])
  }
  return out
}
// ---- Season. The candidate only wants summer terms (May to August), never winter, spring or fall ones.
const OFF_WORD = /\b(winter|spring|fall|autumn)\b/i
const OFF_MONTH = 'jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?'
// A season or start month stated as the term in the description (not "fall protection" or "Spring Boot").
const OFF_TERM = new RegExp([
  `\\b(winter|spring|fall|autumn)\\s*(?:/\\s*\\w+\\s*)?(?:'?\\d{2}\\b|20\\d\\d|term|semester|session|co-?op|intern|work term|placement|start|cohort|program)`,
  `\\b20\\d\\d\\s+(winter|spring|fall|autumn)\\b`,
  `\\b(begin|begins|beginning|start|starts|starting|commenc\\w*)\\s+(?:on\\s+|in\\s+)?(?:early\\s+|mid\\s*-?\\s*|late\\s+)?(${OFF_MONTH})\\b`,
  `\\b(${OFF_MONTH})\\.?\\s*(?:20\\d\\d\\s*)?(?:-|–|—|to|through|until)\\s*(?:apr(?:il)?|dec(?:ember)?|aug(?:ust)?|jun(?:e)?|may)\\b`
].join('|'), 'i')
const SUMMER_TERM = /\bsummer\b|\b(begin|begins|beginning|start|starts|starting|commenc\w*)\s+(?:on\s+|in\s+)?(?:early\s+|mid\s*-?\s*|late\s+)?(may|june)\b|\b(may|june)\.?\s*(?:20\d\d\s*)?(?:-|–|—|to|through|until)\s*(?:aug(?:ust)?|sept?(?:ember)?)\b/i
/** Why a posting's season rules it out (a winter, spring or fall term with no summer option), or ''. */
export function seasonProblem(title: string, description: string): string {
  if (/\bsummer\b/i.test(title)) return ''
  const m = title.match(OFF_WORD)
  if (m) return `${m[1].toLowerCase()} term, not summer`
  const d = (description || '').match(OFF_TERM)
  if (d && !SUMMER_TERM.test(description)) return `${d[0].replace(/\s+/g, ' ').trim()}: not a summer term`
  return ''
}

/** Why a posting's season or term length rules it out, or '' when it fits or says nothing about either. */
export function termProblem(title: string, description: string, company = ''): string {
  void company
  const season = seasonProblem(title, description)
  if (season) return season
  // PEY (Professional Experience Year) is a 12 to 16 month placement.
  if (/\bPEY\b|professional experience year/i.test(title)) return 'PEY placement (12 to 16 months)'
  // UK placement years (sandwich year, year in industry) run about 12 months.
  if (/placement year|year[- ]in[- ]industry|industrial placement|sandwich (year|placement)|year[- ]long placement/i.test(title)) return 'UK placement year (about 12 months)'
  const stated = [...durations(title, false), ...durations(description)]
  if (!stated.length) return ''
  // A posting fits when any length it offers overlaps the wanted range (16 weeks counts as 4 months).
  // A 12-week summer internship is always wanted too, whatever the range says.
  const min = Math.min(TERM.min, SUMMER_WEEKS / 4.33), max = TERM.max
  if (stated.some(([lo, hi]) => hi >= min - 0.05 && lo <= max + 0.35)) return ''
  const shown = stated[0][0] === stated[0][1] ? `${stated[0][0]}` : `${stated[0][0]} to ${stated[0][1]}`
  return `${shown}-month term, outside 12 weeks to ${max} months`
}

// ---- U.S.-person-only roles (export control, ITAR, clearance, citizenship or permanent residence required).
const US_PERSON = [
  /\bU\.?\s?S\.?\s+persons?\b/i,
  /\bITAR\b|international traffic in arms/i,
  /export[- ]control(led)?\b[^.]{0,120}\b(requir|must|eligib|access)|\b(requir|must|eligib|access)[^.]{0,120}export[- ]control/i,
  /\b(must|required to|requires?|need to)\b[^.]{0,60}\bU\.?\s?S\.?\s+(citizen|citizenship|national)/i,
  /\bU\.?\s?S\.?\s+citizenship\b[^.]{0,40}\b(is |are )?(required|a (pre-?requisite|requirement)|needed)/i,
  // Only a U.S. clearance: Canadian site-access or government clearances are open to the candidate.
  /\b(U\.?\s?S\.?|DoD|DOD|department of defense)\b[^.]{0,40}\bclearance\b|\bclearance\b[^.]{0,60}\bU\.?\s?S\.?\s+citizen/i,
  /\blawful(ly)?\s+(u\.?s\.?\s+)?permanent resident|green card holder/i,
  // UK roles that need British nationality or SC/DV security clearance (years of UK residence), which the candidate cannot get.
  /\b(british|uk)\s+(citizens?|nationals?|nationality)\b[^.]{0,60}\b(only|required|requirement|must)\b|\b(must|required to|need to)\b[^.]{0,40}\b(british|uk)\s+(citizen|national)/i,
  /\b(SC|DV|[Ss]ecurity [Cc]heck)\s*(\(SC\)\s*)?(level\s+)?([Ss]ecurity\s+)?[Cc]learance\b|\b(eligible|able) (for|to obtain|to gain)\b[^.]{0,30}\b(SC|DV)\b(?!\w)/
]
/** The sentence that makes a posting U.S.-person-only, or '' when there is none. */
export function usPersonOnly(text: string): string {
  for (const re of US_PERSON) {
    const m = re.exec(text || '')
    // An employer that applies for export licences, or only might restrict access, still hires others.
    if (m && re === US_PERSON[2]) { const sentence = text.slice(Math.max(0, text.lastIndexOf('.', m.index) + 1), text.indexOf('.', (m.index ?? 0) + m[0].length) + 1 || undefined); if (/licen[cs]e|however|may (be )?(require|need)|if (information|access)/i.test(sentence)) continue }
    if (m) return (text.slice(Math.max(0, (m.index ?? 0) - 30), (m.index ?? 0) + m[0].length + 40)).replace(/\s+/g, ' ').trim()
  }
  return ''
}
// ---- Visa sponsorship. In a country where the profile says the candidate needs sponsorship, postings that refuse it are dropped.
export const NEEDS_SPONSOR = { canada: false, usa: false, uk: false, other: true }
type SponsorCountry = keyof typeof NEEDS_SPONSOR
const countryOf = (region: string): SponsorCountry | null => (region === 'ontario' || region === 'canada' ? 'canada' : region === 'usa' ? 'usa' : region === 'uk' ? 'uk' : region === 'other' ? 'other' : null)
/**
 * Loads the profile's term length, per-country sponsorship answers, field, extra title words and home region into the filter.
 * A caller that passes no field (the test scripts) gets the original mechanical rules; field '' (not chosen) matches only
 * the extra title words, and refresh.ts refuses to run before that.
 */
export function setRulesFromProfile(p: { termLength?: string; needsSponsorship?: string; sponsorshipUsa?: string; sponsorshipUk?: string; field?: FieldId | ''; searchKeywords?: string; homeRegion?: HomeRegion }): void {
  const field: FieldId | '' = p.field === undefined ? 'mechanical' : isFieldId(p.field) ? p.field : ''
  ACTIVE.field = field
  ACTIVE.keywords = p.searchKeywords || ''
  ACTIVE.home = p.homeRegion === 'canada' || p.homeRegion === 'none' ? p.homeRegion : 'ontario'
  ACTIVE.def = fieldDefFor(field, FIELD_LABELS[field || 'other'])
  ACTIVE.kw = keywordRegex(parseKeywords(ACTIVE.keywords))
  setTermFromProfile(p.termLength || '')
  NEEDS_SPONSOR.canada = /^yes$/i.test(p.needsSponsorship || '')
  NEEDS_SPONSOR.usa = /^yes$/i.test(p.sponsorshipUsa || '')
  NEEDS_SPONSOR.uk = /^yes$/i.test(p.sponsorshipUk || '')
}
const SPONSOR_WORD = String.raw`(?:visa|immigration|employment|work|employer|h-?1b|work permit)?\s*sponsor(?:ship|ing|ed)?`
// The bare verb counts only when it is about visas or people ("sponsor visas", "sponsor candidates"), not "sponsor events".
const SPONSOR_VISA = String.raw`(?:visa|immigration|employment|work|employer|h-?1b|work permit)?\s*sponsorship|sponsor(?:ing)?\s+(?:any\s+)?(?:\w+\s+)?(?:visas?|candidates?|applicants?|employment|work|immigration|h-?1b|individuals|international|students?|interns?)\b`
const NO_SPONSOR = [
  // "unable to sponsor", "will not provide visa sponsorship", "does not offer sponsorship"
  new RegExp(String.raw`\b(unable|not able|cannot|can ?not|can't|will not|won't|do not|don't|does not|doesn't|are not able|is not able|not in a position)\b[^.]{0,30}?\b(provide|offer|support|consider|extend|be able to)?\s*(any\s+)?(an?\s+)?(${SPONSOR_VISA})`, 'i'),
  // "sponsorship is not available", "sponsorship will not be provided"
  new RegExp(String.raw`${SPONSOR_WORD}\s+(is|are|will|can)\s+not\s+(be\s+)?(available|provided|offered|considered|supported|possible)`, 'i'),
  // "no visa sponsorship", "not eligible for sponsorship"
  new RegExp(String.raw`\bno\s+${SPONSOR_WORD}|\bnot\s+(eligible|available)\s+for\s+${SPONSOR_WORD}`, 'i'),
  // "must be authorized to work ... without sponsorship", "must not require sponsorship now or in the future"
  new RegExp(String.raw`\bwithout\s+(the\s+need\s+for\s+|requiring\s+|need\s+of\s+)?(current\s+or\s+future\s+|present\s+or\s+future\s+|now\s+or\s+in\s+the\s+future\s+)?(company\s+|employer\s+)?${SPONSOR_WORD}|\b(must|should)\s+not\s+(now\s+or\s+in\s+the\s+future\s+)?(need|require)\b[^.]{0,30}${SPONSOR_WORD}`, 'i')
]
/** The sentence that says a posting will not sponsor a visa, or '' when there is none. */
export function noSponsorship(text: string): string {
  for (const re of NO_SPONSOR) {
    const m = re.exec(text || '')
    if (m) return text.slice(Math.max(0, (m.index ?? 0) - 30), (m.index ?? 0) + m[0].length + 30).replace(/\s+/g, ' ').trim()
  }
  return ''
}

/** Rules that need the posting's own text: citizens only, visa sponsorship (when the region is known) and term length. */
export function textProblem(title: string, description: string, region = '', company = ''): string {
  if (usPersonOnly(`${title}\n${description}`)) return 'citizens only (U.S. export control, citizenship or clearance, or UK nationality or clearance)'
  const c = countryOf(region)
  if (c && NEEDS_SPONSOR[c] && noSponsorship(description)) return 'does not sponsor work visas'
  return termProblem(title, description, company)
}

// A US state code after the city ("Burlington, MA", "Vancouver, WA", "London, KY") settles the country, even when
// the city shares its name with a Canadian or British one. ", CA" is left out: it can mean Canada as well as California.
const US_STATE_AFTER_CITY = new RegExp(`,\\s*(${US_STATES.split(' ').filter(s => s !== 'CA').join('|')})\\b`)
const REGION_RANK: (Region | 'unknown')[] = ['ontario', 'canada', 'uk', 'usa', 'other', 'unknown']

/** The region of a location; a list of places ("Toronto, ON; Austin, TX") counts as its most wanted place. */
export function regionOf(location: string): Region | 'unknown' {
  const parts = (location || '').split(/;|\s\/\s|\s\|\s/).map(s => s.trim()).filter(Boolean)
  if (parts.length < 2) return regionOne(location || '')
  return parts.map(regionOne).sort((a, b) => REGION_RANK.indexOf(a) - REGION_RANK.indexOf(b))[0]
}
const ONTARIO_EXPLICIT = /\bontario\b|\bcanada\b|,\s*ON\b|\bON,\s*(CA|CAN)\b/i
function regionOne(loc: string): Region | 'unknown' {
  if (US_STATE_AFTER_CITY.test(loc) && !/canada|united kingdom|\bUK\b/i.test(loc)) return 'usa'
  // An Ontario city name ("Peterborough", "Hamilton") with an explicit other country is not Ontario, unless Ontario or Canada is named too.
  if (ONTARIO.test(loc) && (ONTARIO_EXPLICIT.test(loc) || !(UK.test(loc) || ELSEWHERE.test(loc) || ISO3_ELSEWHERE.test(loc)))) return 'ontario'
  if (CANADA.test(loc)) return 'canada'
  if (UK.test(loc) && !USA.test(loc.replace(UK, ''))) return 'uk'
  if ((ELSEWHERE.test(loc) || ISO3_ELSEWHERE.test(loc)) && !USA.test(loc)) return 'other'
  if (USA.test(loc)) return 'usa'
  return 'unknown'
}

const INTERN = /\b(intern|interns|internship|internships|co-?op|student|summer (20\d\d|term|analyst|associate)|pey|stagiaire|apprentice|placement|placements)\b/i
export const isInternTitle = (title: string): boolean => INTERN.test(title.replace(NOT_INTERN, ''))
const NOT_INTERN = /\b(manager of interns|internal|international)\b/i
const ME_TITLE = /\b(mechanical|mechatronics?|manufacturing|thermal\w*|thermo|fluids?|structures?|structural|propulsion|aerospace|aeronautical|robotics?|hardware|design eng\w*|product design|test eng\w*|materials?|quality eng\w*|process eng\w*|industrial eng\w*|automation|tooling|cad|mechanisms?|vehicle|powertrain|chassis|battery|hvac|reliability|systems eng\w*|production eng\w*|build eng\w*|integration|launch|avionics mech|nuclear|energy|equipment|aero|aerodynamics?|aerodynamicist|composites?|vehicle dynamics|race eng|performance eng|trackside|suspension|gearbox|drivetrain|wind tunnel|facilities eng\w*|r&d|research and development|product development|engineering|cfd|fea|cooling|heat|acoustics?)\b/i
// "Mechanical" and its common abbreviations: "Mech Eng", "Mech. Engineering", "Mechanical Eng", "MechE", "Mech Design/Engineer".
const MECH_TITLE = /\b(mechanical|mechatronics?|meche|mech\.?\s+(eng|engineer|engineering|design))\b/i
const OFF_TITLE = /\b(software|firmware|data sci|data eng|data analy|machine learning|\bml\b|\bai\b|finance|financial|accounting|marketing|legal|recruit|talent|human resources|\bhr\b|sales|business|supply chain|procurement|communications|design (ux|ui)|ux|ui|graphic|security eng|it support|information technology|cyber|web|cloud|devops|backend|frontend|full.?stack|electrical|electronics|\basic\b|fpga|rf\b|digital design|analog|verification|chemist|biolog|clinical|regulatory|policy|tax|audit|payroll|pilot|nurs|phd|ph\.d|mba)\b/i
const ME_BODY = /\b(mechanical|mechatronics|solidworks|catia|siemens nx|creo|autocad|ansys|gd&t|finite element|fea\b|cfd\b|machining|cnc|3d print|additive manufacturing|dfm|thermodynamics|heat transfer|fluid mechanics|aerodynamics?|composites?|carbon fib(re|er)|vehicle dynamics|suspension (design|geometry|kinematics)|wind tunnel|lap sim(ulation)?|formula student|fsae|formula sae|cae\b)\b/i

// ---- Per-field rules. A definition says which titles are in the field (strong = clearly yes, keep = engineering-flavoured
// or generic, needs the posting text), which are another discipline (off), and which words in a posting's text show it
// is about the field (body). Mechanical engineering is the original rule set, moved here unchanged.
interface FieldDef {
  strong: RegExp; keep: RegExp; off: RegExp; body: RegExp; pooled?: RegExp; motorsport?: boolean
  reasons: { keep: string; notField: string; linkedin: string; pooled: string; body: string; noBody: string }
}
const words = (s: string): RegExp => new RegExp(String.raw`\b(?:${s})\b`, 'i')
const MECHANICAL_DEF: FieldDef = {
  strong: MECH_TITLE, keep: ME_TITLE, off: OFF_TITLE, body: ME_BODY, pooled: POOLED, motorsport: true,
  reasons: { keep: 'mechanical internship', notField: 'title is not engineering', linkedin: 'engineering internship from a LinkedIn alert',
    pooled: 'pooled hardware internship at a large employer', body: 'engineering internship that mentions mechanical work', noBody: 'description does not mention mechanical work' }
}
// Disciplines and functions that are never another field's internship, used to build the off lists.
const OFF_PEOPLE = String.raw`legal|recruit\w*|talent|human resources|\bhr\b|payroll|nurs\w*|pilot|phd|ph\.d|mba|graphic|ux|ui|policy`
const OFF_TECH = String.raw`software|firmware|devops|backend|frontend|full.?stack|web|cloud|it support|information technology|cyber|machine learning|\bml\b|\bai\b|data sci\w*|data eng\w*|data analy\w*|security eng\w*|developer`
const OFF_BUSINESS = String.raw`financ\w*|investment|banking|accounting|marketing|sales|business|supply chain|procurement|communications|tax|audit\w*`
const OFF_ENG = String.raw`mechanical|mechatronics?|electrical|electronics|civil|chemical|biomedical|aerospace|hardware|manufacturing|engineer\w*|fpga|asic|robotics?`
const OFF_SCIENCE = String.raw`chemist\w*|biolog\w*|clinical|regulatory`
const def = (strong: string, keep: string, off: string, body: string): Omit<FieldDef, 'reasons'> => ({ strong: words(strong), keep: words(keep), off: words(off), body: words(body) })
const FIELD_DEFS: Record<Exclude<FieldId, 'mechanical' | 'other'>, Omit<FieldDef, 'reasons'>> = {
  finance: def(
    String.raw`financ\w*|investment (?:bank\w*|analy\w*|manag\w*|research|advis\w*)|(?:corporate|commercial|retail|private) bank\w*|banker|treasury|equity research|capital markets?|asset management|private equity|venture capital|credit (?:analy\w*|risk)|market risk|risk (?:management|analy\w*)|fixed income|quant\w*|corporate development|m&a|mergers|fp&a|valuation|actuar\w*|hedge fund`,
    String.raw`trading|trader|portfolio|equity|equities|wealth|credit|derivatives|insurance|bank\w*|analyst|associate|advis\w*|consult\w*|commerce|economic\w*|accounting|audit\w*`,
    `${OFF_TECH}|${OFF_ENG}|marketing|legal|recruit\\w*|talent|human resources|\\bhr\\b|supply chain|procurement|communications|payroll|nurs\\w*|pilot|phd|ph\\.d|mba|graphic|ux|ui|${OFF_SCIENCE}`,
    String.raw`financ\w*|investment|banking|valuation|financial model\w*|equity research|portfolio|trading|capital markets?|treasury|bloomberg|dcf|fp&a|credit analy\w*`),
  accounting: def(
    String.raw`accounting|accountant|accountancy|audit\w*|tax|taxation|bookkeep\w*|payroll|accounts (?:payable|receivable)|controller|cpa|assurance|financial reporting|forensic|general ledger|reconcil\w*`,
    String.raw`financ\w*|financial|analyst|associate|summer|business|commerce|advis\w*|consult\w*|operations|compliance|treasury|fp&a`,
    `${OFF_TECH}|${OFF_ENG}|marketing|sales|legal|recruit\\w*|talent|human resources|\\bhr\\b|supply chain|procurement|nurs\\w*|pilot|phd|ph\\.d|mba|graphic|ux|ui|${OFF_SCIENCE}`,
    String.raw`accounting|audit\w*|gaap|ifrs|tax|reconcil\w*|bookkeep\w*|general ledger|financial statements?|payroll|cpa|quickbooks|accounts (?:payable|receivable)|month-end|journal entr\w*|excel|compliance`),
  business: def(
    String.raw`business|marketing|sales|consult\w*|strategy|human resources|\bhr\b|recruit\w*|talent|communications|brand\w*|product (?:management|marketing)|project (?:management|coordinator)|supply chain|procurement|commerce|entrepreneur\w*|account (?:manager|executive)|public relations|\bpr\b|social media|merchandis\w*|real estate|e-?commerce|logistics|sourcing`,
    String.raw`financ\w*|accounting|economic\w*|analyst|associate|advis\w*|compliance|content|events|retail|admin\w*|growth|partnership\w*|people|customer\w*|operations|management|product|program`,
    `${OFF_TECH.replace('|developer', '')}|developer|mechanical|mechatronics?|electrical|electronics|civil|chemical|biomedical|aerospace|hardware|engineer\\w*|fpga|asic|robotics?|pilot|nurs\\w*|phd|ph\\.d|mba|${OFF_SCIENCE}`,
    String.raw`business|marketing|sales|strategy|stakeholder\w*|project management|market research|crm|go-to-market|brand\w*|account management|business development|financ\w*|accounting`),
  economics: def(
    String.raw`econom\w*|policy analy\w*|public policy|quantitative (?:research|analy\w*|finance)|market research|statistic\w*|actuar\w*|financ\w*|invest\w*|data analy\w*|business analy\w*|public sector`,
    String.raw`consult\w*|strategy|trade|banking|analyst|analytics|government|commerce|business`,
    `${OFF_TECH.replace('|data analy\\w*', '').replace('|data sci\\w*', '')}|${OFF_ENG}|marketing|sales|legal|recruit\\w*|talent|human resources|\\bhr\\b|supply chain|procurement|nurs\\w*|pilot|phd|ph\\.d|mba|graphic|ux|ui|${OFF_SCIENCE}`,
    String.raw`econom\w*|policy|statistic\w*|regression|stata|econometric\w*|macro\w*|quantitative|forecasting|data analysis|financ\w*`),
  data: def(
    String.raw`data scien\w*|data analy\w*|data engineer\w*|data engineering|analytics|machine learning|\bml\b|\bai\b|artificial intelligence|statistic\w*|statistician|business intelligence|\bbi\b|quant\w*|nlp|computer vision|decision science|statistical model\w*|biostatistic\w*|mlops|deep learning|research scientist`,
    String.raw`analyst|software|engineering|engineer|science|technology|python|associate`,
    `${OFF_ENG.replace('|engineer\\w*', '').replace('|hardware', '')}|hardware|legal|recruit\\w*|talent|human resources|\\bhr\\b|sales|procurement|communications|graphic|ux|ui|nurs\\w*|pilot|phd|ph\\.d|mba|payroll|tax|audit\\w*|accounting|financ\\w*|${OFF_SCIENCE}|supply chain|marketing|data entry`,
    String.raw`python|sql|machine learning|statistic\w*|pandas|tableau|power bi|data scien\w*|data analy\w*|analytics|\br\b|regression|spark|etl|visuali[sz]ation|a/b test\w*|tensorflow|pytorch|scikit|deep learning`),
  software: def(
    String.raw`software|firmware|developer|swe|programm\w*|full.?stack|back.?end|front.?end|web dev\w*|mobile (?:app\w*|dev\w*|eng\w*)|ios|android|devops|sre|site reliability|cloud (?:eng\w*|dev\w*|platform)|machine learning|\bml\b|\bai\b|deep learning|computer vision|nlp|data eng\w*|data sci\w*|security eng\w*|cyber\w*|embedded|qa (?:eng\w*|automation|analyst)|test automation|sdet|computer science|\bcs\b|blockchain`,
    String.raw`engineering|engineer|platform|application\w*|api|technology|infrastructure|games?|information technology|\bit\b`,
    `${OFF_BUSINESS.replace('|business', '').replace('|tax', '')}|business|tax|${OFF_PEOPLE.replace('|ux|ui', '').replace('|graphic', '')}|graphic|mechanical|mechatronics?|electrical|electronics|civil|chemical|biomedical|aerospace|manufacturing|hvac|structural|${OFF_SCIENCE}|fpga|asic|robotics?`,
    String.raw`software|programming|python|java|javascript|typescript|c\+\+|react|backend|frontend|aws|sql|algorithms?|data structures|kubernetes|docker|devops|machine learning|developer\w*`),
  electrical: def(
    String.raw`electrical|electronics?|power (?:systems?|electronics|engineering|grid|generation|distribution)|embedded|firmware|fpga|asic|rf|analog|digital design|verification|vlsi|circuits?|pcb|hardware|semiconductor\w*|control systems?|controls? eng\w*|instrumentation|mechatronics?|signal processing|photonics?|telecom\w*|wireless|antenna\w*|microelectronics?|substation|protection and control|energy systems?`,
    String.raw`utilities|transmission|battery|test eng\w*|engineering|engineer|technician|r&d|automation|robotics?|avionics|reliability|validation`,
    `${OFF_BUSINESS}|${OFF_PEOPLE}|software|data sci\\w*|data analy\\w*|machine learning|\\bml\\b|\\bai\\b|web|cloud|devops|backend|frontend|full.?stack|mechanical|civil|chemical|biomedical|${OFF_SCIENCE}|structural`,
    String.raw`electrical|circuits?|pcb|altium|cadence|simulink|embedded|microcontroller\w*|fpga|verilog|vhdl|\brf\b|oscilloscope\w*|labview|plc|schematic\w*|firmware|spice|semiconductor\w*|electronics?|power (?:systems?|electronics|electric\w*)|analog circuit\w*|digital (?:logic|design)|signal processing`),
  computer: def(
    String.raw`computer|software|firmware|developer|swe|programm\w*|full.?stack|back.?end|front.?end|embedded|fpga|asic|rf|vlsi|circuits?|pcb|hardware|semiconductor\w*|electrical|electronics?|digital design|verification|devops|sre|cloud|platform|machine learning|\bml\b|\bai\b|computer vision|nlp|data eng\w*|security eng\w*|cyber\w*|robotics?|mechatronics?|controls?|systems? (?:eng\w*|software)|qa|test automation|sdet|application\w*|\bcs\b|api|technology|information technology|\bit\b|network\w*|iot`,
    String.raw`engineering|engineer|technical|analyst|research|r&d|product|systems|digital|science|test|design|automation|associate|summer`,
    `${OFF_BUSINESS}|${OFF_PEOPLE}|mechanical|civil|chemical|biomedical|aerospace|manufacturing|hvac|structural|${OFF_SCIENCE}`,
    String.raw`software|programming|python|java|c\+\+|embedded|firmware|fpga|verilog|vhdl|circuits?|pcb|microcontroller\w*|digital|analog|algorithms?|data structures|operating systems?|computer architecture|cloud|backend|frontend|machine learning|git|rtos|linux|hardware|electronics?`),
  civil: def(
    String.raw`civil|structural|structures? eng\w*|transportation|traffic|geotechnical|geo-?technical|geomatics|surveying|water (?:resources|treatment|supply|infrastructure)|wastewater|stormwater|environmental eng\w*|construction|municipal|highway|bridges?|hydraulic\w*|hydrolog\w*|urban planning|land development|site development|coastal|pavement|rail|transit|drainage|concrete|geoscience|structural steel`,
    String.raw`water|environmental|infrastructure|planning|building|steel|architectur\w*|engineering|engineer|project|design|field|site|estimat\w*|inspect\w*|technician|energy|utilities|facilities`,
    `${OFF_BUSINESS}|${OFF_PEOPLE}|software|firmware|data sci\\w*|data eng\\w*|data analy\\w*|machine learning|\\bml\\b|\\bai\\b|web|cloud|devops|backend|frontend|full.?stack|cyber|electrical|electronics|mechanical|mechatronics?|chemical|biomedical|aerospace|robotics?|fpga|asic|chemist\\w*|biolog\\w*|clinical`,
    String.raw`civil|structural|geotechnical|concrete|structural steel|autocad|civil 3d|revit|infrastructure|construction|surveying|hydraulic\w*|stormwater|transportation engineering|bridges?|municipal|drainage|pavement|staad|etabs`),
  chemical: def(
    String.raw`chemical|process (?:eng\w*|safety|control|development|technolog\w*)|petrochem\w*|polymers?|refin\w*|pharmaceutical\w*|biochem\w*|bioprocess\w*|catalys\w*|chemist\w*|combustion|hydrogen|oil and gas|water treatment`,
    String.raw`upstream|downstream|process|plant|laborator\w*|lab|materials?|environmental|energy|battery|engineering|engineer|technician|operations|quality|production|manufacturing|project|safety|r&d|summer`,
    `${OFF_BUSINESS}|${OFF_PEOPLE}|${OFF_TECH}|mechanical|mechatronics?|electrical|electronics|civil|biomedical|aerospace|robotics?|fpga|asic`,
    String.raw`chemical|reactor\w*|distillation|thermodynamics|mass transfer|heat transfer|unit operations|pfd|p&id|hysys|aspen|polymers?|catalyst\w*|petrochemical|refiner\w*|pharmaceutical\w*|chemistry|hazop|process engineering`),
  biomedical: def(
    String.raw`biomedical|biomedic\w*|bioengineering|biotech\w*|medical device\w*|medical (?:engineer\w*|technolog\w*|imaging)|clinical engineering|health ?care technolog\w*|life sciences?|pharma\w*|biolog\w*|biomechanic\w*|bioinformatic\w*|regulatory affairs|diagnostic\w*|genom\w*|neuro\w*|prosthe\w*|orthop\w*|therapeut\w*`,
    String.raw`quality assurance|lab|laboratory|engineering|engineer|r&d|product development|design|quality|manufacturing|technician|test`,
    `${OFF_BUSINESS}|legal|recruit\\w*|talent|human resources|\\bhr\\b|payroll|pilot|phd|ph\\.d|mba|graphic|ux|ui|software|devops|backend|frontend|full.?stack|web|cloud|cyber|mechanical|civil|electrical|aerospace|chemical|fpga|asic`,
    String.raw`medical|clinical|biomedical|fda|iso 13485|medical devices?|patient\w*|healthcare|physiolog\w*|biomaterial\w*|tissue|diagnostic\w*|regulatory|biotech\w*|pharma\w*|biolog\w*`),
  industrial: def(
    String.raw`industrial|manufacturing eng\w*|supply chain|logistics|process improvement|continuous improvement|lean|six sigma|production (?:eng\w*|planning|control|scheduling)|procurement|warehouse|demand planning|ergonomic\w*|human factors|operations research|scheduling|inventory|sourcing|process eng\w*|productivity|systems eng\w*|project eng\w*|quality eng\w*|plant eng\w*|operations (?:eng\w*|analy\w*|improvement)`,
    String.raw`quality|safety|methods|plant|planning|distribution|engineering|engineer|technician|project`,
    `${OFF_PEOPLE}|software|firmware|data sci\\w*|machine learning|\\bml\\b|\\bai\\b|devops|backend|frontend|full.?stack|web|cloud|cyber|financ\\w*|investment|banking|accounting|marketing|sales|tax|audit\\w*|civil|electrical|electronics|chemical|biomedical|fpga|asic|${OFF_SCIENCE}|film|media`,
    String.raw`lean|six sigma|supply chain|logistics|process improvement|simulation|operations research|inventory|production planning|manufacturing|time study|ergonom\w*|minitab|value stream|kaizen|warehouse|erp|sap`),
  aerospace: {
    strong: words(String.raw`aerospace|aeronautic\w*|aero|aerodynamics?|avionics|propulsion|flight|aircraft|spacecraft|satellite\w*|space|rocket\w*|launch|gnc|guidance|orbital|uav|drone\w*|airframe|(?<!data )structures?|structural|thermal|stress|composites?|wind tunnel|turbine\w*|mechanical|mechatronics?|robotics?`),
    keep: new RegExp(ME_TITLE.source.replace('structures?|structural|', ''), 'i'), off: new RegExp(`${OFF_TITLE.source.slice(0, -3)}|data structures|data entry)\\b`, 'i'),
    body: words(String.raw`aerospace|aeronautic\w*|aircraft|spacecraft|satellite\w*|rocket\w*|propulsion|avionics|flight|orbital|gnc|uav|airframe|aerodynamics?|cfd|fea|solidworks|catia|ansys|composites?|wind tunnel|gd&t|thermal|structural|mechanical|nx|matlab`)
  }
}
const fieldDefFor = (field: FieldId | '', label: string): FieldDef => {
  if (field === 'mechanical') return MECHANICAL_DEF
  const d = field && field !== 'other' ? FIELD_DEFS[field] : { strong: /(?!)/, keep: /(?!)/, off: /(?!)/, body: /(?!)/ }
  return { ...d, reasons: { keep: `${label} internship`, notField: `title is not in the ${label} field`, linkedin: `${label} internship from a LinkedIn alert`,
    pooled: `pooled ${label} internship at a large employer`, body: `internship that mentions ${label} work`, noBody: `description does not mention ${label} work` } }
}
const escapeRe = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
/** Title words the user added: a title containing one is kept like a clear match for the field. */
const keywordRegex = (kws: string[]): RegExp | null => kws.length ? new RegExp(String.raw`(?<![a-z0-9])(?:${kws.map(escapeRe).join('|')})(?![a-z0-9])`, 'i') : null

// What is active. The default is the original (mechanical, Ontario) rules, which the test scripts rely on.
const ACTIVE: { field: FieldId | ''; keywords: string; home: HomeRegion; def: FieldDef; kw: RegExp | null } = { field: 'mechanical', keywords: '', home: 'ontario', def: MECHANICAL_DEF, kw: null }
const FIELD_LABELS: Record<string, string> = { mechanical: 'mechanical', electrical: 'electrical', computer: 'computer engineering', software: 'software', civil: 'civil', chemical: 'chemical', biomedical: 'biomedical', industrial: 'industrial', aerospace: 'aerospace', finance: 'finance', accounting: 'accounting', business: 'business', economics: 'economics', data: 'data', other: 'your field' }
/** The field, extra title words and home region the filter and the search sources are using right now. */
export const activeRules = (): { field: FieldId | ''; keywords: string; home: HomeRegion } => ({ field: ACTIVE.field, keywords: ACTIVE.keywords, home: ACTIVE.home })
/** Whether a title could belong to the active field (clear or broad match, or an extra keyword); used to pre-filter long lists. */
export const titleInField = (title: string): boolean => ACTIVE.def.strong.test(title) || ACTIVE.def.keep.test(title) || !!ACTIVE.kw?.test(title)

const SOFT_OFF = /\b(ai|ml|machine learning|data sci\w*|data eng\w*|data analy\w*|cloud)\b/i
const SOFT_OFF_ALL = new RegExp(SOFT_OFF.source, 'gi')
const SOFT_OFF_FIELDS = new Set<string>(['mechanical', 'aerospace'])
const HARDWARE_WORDS = /\b(thermal\w*|thermo\w*|fluids?|cfd|cooling|heat|structures?|structural|propulsion|manufacturing|robotics?|hardware|product design|mechanical|mechanisms?|materials?|reliability|test eng\w*)\b/i
// Nothing but intern/season/year/filler words: "2027 Summer Internship", "Summer Intern Program - Multiple Engineering Teams".
const GENERIC_INTERN = /^(?:\W|\b(?:summer|fall|winter|spring|20\d\d|interns?|internships?|co-?ops?|students?|programs?|undergrad\w*|university|campus|early career|multiple|teams?|r&d|all|various|general|application|applications|opportunit\w*|at|the|for|and)\b)+$/i

/** The Settings option "Hide jobs in Canada": when on, no job in Ontario or elsewhere in Canada is kept. Off unless a caller turns it on. */
const HIDE = { canada: false }
export const HIDE_CANADA_REASON = 'job in Canada (hidden in Settings)'
export function setHideCanada(on: boolean): void { HIDE.canada = !!on }
export const hidingCanada = (): boolean => HIDE.canada

export interface FilterVerdict { keep: boolean; region: Region; reason: string }

/** Hard filter that runs before any AI call. needBody = keep is undecided until the description is fetched. */
export function checkJob(j: RawJob): FilterVerdict & { needBody?: boolean } {
  // Vague locations ("3 Locations", "Any SpaceX Site") are common at large employers. Every curated large
  // employer hires in North America, so those are kept and the location is pinned down from the posting later.
  const raw = regionOf(j.location)
  const vague = raw === 'unknown'
  // F1 teams recruit in Italy, Switzerland and France; those stay in, as region 'other'.
  const f1Abroad = raw === 'other' && MOTORSPORT.has(j.company) && /italy|switzerland|france|maranello|faenza|hinwil|ch[aâ]tillon/i.test(j.location)
  if ((raw === 'other' && !f1Abroad) || (vague && !(j.big || isAiLarge(j.company)))) return { keep: false, region: 'other', reason: 'outside Canada, the USA and the UK, or location unclear' }
  if (raw === 'uk' && !ukAllowed(j.company)) return { keep: false, region: 'uk', reason: 'UK job at a lesser-known employer' }
  const region: Region = vague ? 'usa' : raw
  if (HIDE.canada && (region === 'ontario' || region === 'canada')) return { keep: false, region, reason: HIDE_CANADA_REASON }
  const small = !j.big && !isAiLarge(j.company)
  if (ACTIVE.home === 'ontario') { if (region !== 'ontario' && small) return { keep: false, region, reason: 'not a large employer outside Ontario' } }
  else if (ACTIVE.home === 'canada') { if (region !== 'ontario' && region !== 'canada' && small) return { keep: false, region, reason: 'not a large employer outside Canada' } }
  else if (small) return { keep: false, region, reason: 'not a large employer' }
  if (region === 'usa' && US_DEFENSE.has(j.company)) return { keep: false, region, reason: 'U.S. defense employer (U.S. persons only)' }
  // A vague location is let through here and settled once the posting itself has been read (see refresh.ts).
  if (raw === 'usa' && !usAllowed(j.company, j.location)) return { keep: false, region, reason: 'lesser-known employer outside California, Texas, Florida and New York City' }
  const title = j.title
  if (!INTERN.test(title.replace(NOT_INTERN, ''))) return { keep: false, region, reason: 'not an internship or co-op' }
  if (/\b(phd|ph\.d\.?|doctoral|mba)\b/i.test(title)) return { keep: false, region, reason: 'graduate-degree role' }
  const fd = ACTIVE.def
  const mechInTitle = fd.strong.test(title) || !!ACTIVE.kw?.test(title)   // "mechanical" in the original rule set
  // "AI", "ML", "data" and "cloud" in a title do not make a hardware, thermal or mechanical role another discipline
  // ("Hardware Applications Engineering Intern, Physical AI", "Surrogate Modeling Intern, AI Thermals, Fluids and Materials").
  // Such a title goes on to the description check; software, electrical, ASIC and the like still drop it here.
  const softOffOnly = !mechInTitle && SOFT_OFF_FIELDS.has(ACTIVE.field) && SOFT_OFF.test(title) && !fd.off.test(title.replace(SOFT_OFF_ALL, ' ')) && HARDWARE_WORDS.test(title)
  if (!mechInTitle && fd.off.test(title) && !softOffOnly) return { keep: false, region, reason: 'different discipline' }
  const tp = termProblem(title, '', j.company)
  if (tp) return { keep: false, region, reason: tp }
  // The U.S.-person and term-length rules need the posting text, so a posting without it is always read first.
  if (j.description) { const why = textProblem(title, j.description, region, j.company); if (why) return { keep: false, region, reason: why } }
  const needLoc = (vague && j.source === 'workday') || !j.description
  if (mechInTitle) return { keep: true, region, reason: fd.reasons.keep, needBody: needLoc || undefined }
  // F1 teams title placements plainly ("Industrial Placement"), so their description decides instead.
  // A generic title at a known employer ("2027 Summer Internship", "Summer Intern - Multiple Engineering Teams") says nothing
  // about the work, so the description decides.
  const generic = (j.big || KNOWN.has(j.company) || isAiLarge(j.company)) && GENERIC_INTERN.test(title)
  if (!fd.keep.test(title) && !generic && !(fd.motorsport && MOTORSPORT.has(j.company))) return { keep: false, region, reason: fd.reasons.notField }
  // Engineering-flavoured title without "mechanical": needs the description to mention ME work.
  if (!j.description) return { keep: true, region, reason: 'needs description check', needBody: true }
  // A LinkedIn alert carries no posting text (LinkedIn is never opened), so an engineering title is enough there.
  if (j.source === 'linkedin') return { keep: true, region, reason: fd.reasons.linkedin }
  if (fd.pooled?.test(title) && KNOWN.has(j.company)) return { keep: true, region, reason: fd.reasons.pooled, needBody: needLoc || undefined }
  return fd.body.test(j.description)
    ? { keep: true, region, reason: fd.reasons.body, needBody: needLoc || undefined }
    : { keep: false, region, reason: fd.reasons.noBody }
}
