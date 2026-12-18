// Checks the pure answer clean-ups (how-did-you-hear, highest education, city / postal code). No browser, no AI, fictional data.
// Run: node --no-warnings --import ./scripts/resolve-ts.mjs scripts/test-answers.ts
import { _test } from '../src/main/apply/prefill.ts'
let bad = 0
const check = (name: string, got: unknown, want: unknown): void => { const ok = got === want; if (!ok) bad++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name} -> ${JSON.stringify(got)}${ok ? '' : ` (wanted ${JSON.stringify(want)})`}`) }
const field = (label: string, kind: string, options: string[] = []): any => ({ idx: 1, kind, inputType: '', label, question: '', section: '', name: '', required: true, value: '', options, maxLength: 0, multi: false })

// How did you hear: never the employer's own name.
const H = _test.hearAboutAnswer
check('company name only -> careers site', H(['LinkedIn', 'ACME', 'Careers Website', 'Other'], 'ACME Corp', 'ACME'), 'Careers Website')
check('company name, no site option -> job board', H(['ACME', 'LinkedIn, Indeed or other Job Board', 'Other'], 'ACME', 'ACME'), 'LinkedIn, Indeed or other Job Board')
check('company name, only Other left', H(['ACME', 'Friend', 'Other'], 'ACME', 'ACME'), 'Other')
check('company name, nothing usable -> blank', H(['ACME', 'Friend'], 'ACME', 'ACME'), '')
check('multi-word company name', H(['Johnson Controls', 'Company Website'], 'Johnson Controls Inc', 'Johnson Controls'), 'Company Website')
check('good answer kept', H(['Corporate Website', 'LinkedIn'], 'ACME', 'Corporate Website'), 'Corporate Website')
check('"ACME Careers Page" is a site, not a bare name', H(['ACME Careers Page', 'Indeed'], 'ACME', 'ACME'), 'ACME Careers Page')
check('free text with company name', H([], 'ACME', 'ACME'), 'Company careers website')
check('free text kept', H([], 'ACME', 'Company careers website'), 'Company careers website')
check('answer not in list -> best option', H(['Social media', 'Job Boards', 'Company Website'], 'ACME', 'Careers site'), 'Company Website')
check('placeholder ignored', H(['No Selection', 'Other'], 'ACME', 'ACME'), 'Other')

// Highest education: degree in progress beats high school; never a finished degree.
const E = _test.educationInProgressOption
check('some college option', E(['High School or GED', 'Some College', "Bachelor's Degree"]), 'Some College')
check('currently enrolled option', E(['High School Diploma/GED', 'Currently enrolled in a degree program', "Bachelor's"]), 'Currently enrolled in a degree program')
check('in progress option', E(["Bachelor's Degree (in progress)", "Master's Degree"]), "Bachelor's Degree (in progress)")
check('no such option -> empty (keep the answer)', E(['High School or GED', "Bachelor's Degree", "Master's Degree"]), '')
check('master in progress not chosen', E(["Master's (in progress)"]), '')
const edu = field('What is your highest level of education?', 'select', ['High School or GED', 'Some University', "Bachelor's Degree"])
check('polish: education', _test.polishAnswer(edu, 'High School or GED', 'ACME'), 'Some University')
const edu2 = field('Highest level of education', 'select', ['High School or GED', "Bachelor's Degree"])
check('polish: education, no in-progress option keeps answer', _test.polishAnswer(edu2, 'High School or GED', 'ACME'), 'High School or GED')

// Address boxes: only their own part.
const A = _test.ownAddressPart
check('city drops province', A(field('City', 'combobox'), 'Ottawa, ON'), 'Ottawa')
check('city alone kept', A(field('City *', 'text'), 'Ottawa'), 'Ottawa')
check('postal drops city', A(field('Postal Code', 'combobox'), 'K1A 0B1, Ottawa, ON'), 'K1A 0B1')
check('postal alone kept', A(field('Postal Code', 'text'), 'K1A 0B1'), 'K1A 0B1')
check('zip with +4', A(field('ZIP Code', 'text'), '94105-1234 San Francisco'), '94105-1234')
check('other question with city untouched', A(field('Do you live in the city where the job is?', 'text'), 'No, Ottawa'), 'No, Ottawa')
check('relocation origin untouched', A(field('Where will you relocate from?', 'text'), 'Ottawa, Ontario, K1A 0B1'), 'Ottawa, Ontario, K1A 0B1')
check('polish: hear about via field', _test.polishAnswer(field('How Did You Hear About Us?', 'select', ['ACME', 'Career Site']), 'ACME', 'ACME'), 'Career Site')
check('polish: non-string passes through', _test.polishAnswer(field('Terms', 'checkbox'), true, 'ACME'), true)

// Workday on an employer's domain: tenant key stays the first label on Workday's own hosts, the whole host elsewhere.
check('tenant: myworkdayjobs', _test.tenantOf('https://acme.wd3.myworkdayjobs.com/en-US/x'), 'acme')
check('tenant: custom domain', _test.tenantOf('https://careers.example.com/apply'), 'careers.example.com')
// Workday error banner text: upload status lines are never the error.
check('upload status alone is no error', _test.cleanWdError('Jane Doe - Resume.pdf successfully uploaded'), '')

// Yes/No "citizenship ... one of the following countries" question.
const sanc = field('Is your most recent country of citizenship or permanent residency one of the following countries: North Korea; Syria; Iran; or Cuba?', 'radio', ['Yes', 'No'])
check('listed-country: Canada -> No', _test.listedCountryAnswer(sanc, 'Canada'), 'No')
check('listed-country: Syria (a listed country) -> nothing', _test.listedCountryAnswer(sanc, 'Syria'), '')
check('listed-country: plain country question untouched', _test.listedCountryAnswer(field('Country of citizenship', 'select', ['Canada', 'France']), 'Canada'), '')
check('listed-country: demonym -> nothing', _test.listedCountryAnswer(sanc, 'Syrian'), '')
check('listed-country: one listed of two -> nothing', _test.listedCountryAnswer(sanc, 'Canada, Iran'), '')
check('listed-country: two plain, none listed -> No', _test.listedCountryAnswer(sanc, 'Canada and USA'), 'No')
check('listed-country: unknown word -> nothing', _test.listedCountryAnswer(sanc, 'Canadian'), '')
check('listed-country: alias match listed', _test.listedCountryAnswer(field('Is your citizenship one of the following countries: UK; Cuba?', 'radio', ['Yes', 'No']), 'United Kingdom'), '')
check('polish: listed-country via radio', _test.polishAnswer(sanc, 'Canada', 'ACME', 'Canada'), 'No')

// Resume upload buttons.
const T = _test.resumeUploadTrigger
check('Browse under Resume text', T('Browse', 'Resume Automatically prefill your application by uploading your resume. Browse'), true)
check('Upload a Resume tile', T('Upload a Resume', ''), true)
check('Browse under cover letter', T('Browse', 'Cover letter: upload your cover letter. Browse'), false)
check('Browse with no context', T('Browse', 'Browse'), false)
check('Upload a transcript', T('Upload a transcript', 'Transcript'), false)
check('not an upload button', T('Apply now', 'resume'), false)

// Upload by button: once per page, and not when the file name is already shown.
check('upload-by-button: first time', _test.shouldUploadByButton(false, 'Upload a Resume', '/tmp/Jane - Resume.pdf'), true)
check('upload-by-button: already done', _test.shouldUploadByButton(true, 'Upload a Resume', '/tmp/Jane - Resume.pdf'), false)
check('upload-by-button: name shown', _test.shouldUploadByButton(false, 'jane - resume.pdf  Remove', '/tmp/Jane - Resume.pdf'), false)

// Location boxes.
check('location box: Current location', _test.isLocationBox(field('Current location', 'text')), true)
check('location box: garbled label', _test.isLocationBox(field('Current location No location found. Try entering a different locationLoading', 'text')), true)
check('location box: relocate question is not one', _test.isLocationBox(field('Location you would relocate to', 'text')), false)
check('location box: office', _test.isLocationBox(field('Preferred office location', 'text')), false)

console.log(bad ? `${bad} FAILED` : 'all passed'); process.exit(bad ? 1 : 0)
