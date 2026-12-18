// Checks the job-alert and application-status email readers on SYNTHETIC mails (fictional jobs and people).
// No network, no Gmail. Run: node --no-warnings --import ./scripts/resolve-ts.mjs scripts/test-job-alerts.ts
import { readFileSync } from 'node:fs'
import { parseJobAlert, parseJobs2web, parsePhenom, parseGlassdoor, parseIndeed, splitSfTitle, toRawJob } from '../src/main/mail/job-alerts.ts'
import { classifyMail, matchJob, processMail, isPersonSender } from '../src/main/mail/status.ts'
import type { MailItem } from '../src/main/mail/gmail.ts'
import type { Job } from '../src/shared/types.ts'

let fails = 0
const eq = (name: string, got: unknown, want: unknown): void => {
  const g = JSON.stringify(got), w = JSON.stringify(want)
  if (g !== w) { fails++; console.log(`FAIL ${name}\n  got  ${g}\n  want ${w}`) }
}
const fx = (f: string): string => readFileSync(new URL(`./fixtures/mail/${f}`, import.meta.url), 'utf8')
const mail = (from: string, subject: string, html: string, text = ''): MailItem => ({ id: 'm1', from, subject, html, text, at: Date.parse('2026-12-10T12:00:00Z') })

// --- jobs2web / SuccessFactors ---
eq('sf title split 1', splitSfTitle('Finance Co-Op Student - 9002, CA'), { title: 'Finance Co-Op Student - 9002', location: 'Canada' })
eq('sf title split 2', splitSfTitle('Electrical Maintenance Manager - Bowmanville, ON, CA, L1C 7B5'), { title: 'Electrical Maintenance Manager', location: 'Bowmanville, ON, Canada' })
eq('sf title split 3', splitSfTitle('Camp Lead'), { title: 'Camp Lead', location: '' })
const multi = parseJobs2web(fx('jobs2web-multi.html'), 'Contoso <contoso-jobnotification@noreply.jobs2web.com>')
eq('sf multi count', multi.length, 2)
eq('sf multi ids', multi.map(j => j.id), ['successfactors:contoso.jobs.hr.cloud.sap:1000000100', 'successfactors:contoso.jobs.hr.cloud.sap:1000000200'])
eq('sf url without tracking', multi[0].url, 'https://contoso.jobs.hr.cloud.sap/job/Finance-Co-Op-Student-9002/1000000100/')
eq('sf company from talent community', multi[0].company, 'Contoso')
eq('sf source', multi[0].source, 'successfactors')
eq('sf encoded comma title', multi[1].title, 'Superintendent, Production - 9122')
const known = parseJobAlert(mail('Celestica <celestica-jobnotification@noreply12.jobs2web.com>', 'New jobs posted from careers.celestica.com', fx('jobs2web-known-board.html')))
eq('sf known board id (same as fetchSuccessFactors)', known.map(j => [j.id, j.company, j.title]), [['successfactors:careers.celestica.com:1100200300', 'Celestica', 'Test Engineering Intern']])
const raw = toRawJob(known[0], Date.parse('2026-12-10T12:00:00Z'))
eq('sf raw job reads its own page', [raw.source, raw.description, raw.detailUrl, raw.applyUrl], ['successfactors', '', raw.url, raw.url])
const vcna = parseJobs2web(fx('jobs2web-vcna-like.html'))
eq('sf title with city', vcna.map(j => [j.title, j.location]), [['Electrical Maintenance Manager', 'Bowmanville, ON, Canada']])

// --- Phenom ---
const ph = parsePhenom(fx('phenom.html'), '"Initech Inc." <opportunities@careeralerts.initech.example>')
eq('phenom jobs', ph.map(j => [j.id, j.title, j.location, j.company, j.source]), [
  ['email:initech:26-1001', 'Widget Design Intern - Summer 2027', 'Springfield, Ohio, United States', 'Initech Inc', 'email'],
  ['email:initech:26-1002', 'Summer 2027 Intern - Mechanical Engineer', 'Dayton, Ohio, United States', 'Initech Inc', 'email']])
eq('phenom link is the title link, not Apply', ph.map(j => j.url), ['https://tracking.example.net/ls/click?upn=AAA111', 'https://tracking.example.net/ls/click?upn=CCC333'])

// --- Glassdoor ---
const gd = parseGlassdoor(fx('glassdoor.html'))
eq('glassdoor jobs', gd.map(j => [j.id, j.company, j.title, j.location]), [
  ['email:glassdoor:acme-robotics:1000000011', 'Acme Robotics', 'Robotics Engineering Intern', 'Waterloo'],
  ['email:glassdoor:fabrikam-metals-and:1000000022', 'Fabrikam Metals & Co', 'Junior Estimator', 'Ontario']])
eq('glassdoor via dispatcher', parseJobAlert(mail('Glassdoor Jobs <noreply@glassdoor.com>', 'Example Co is hiring. Apply Now.', fx('glassdoor.html'))).length, 2)
eq('glassdoor family needs job links', parseJobAlert(mail('noreply@glassdoor.com', 'Your weekly digest', '<a href="https://www.glassdoor.com/Reviews/x">Reviews</a>')).length, 0)

// --- Indeed ---
const ind = parseIndeed(fx('indeed.html'))
eq('indeed jobs', ind.map(j => [j.company, j.title, j.location, j.source]), [['Tailspin Aerospace', 'Mechanical Design Intern', 'Toronto, ON', 'email'], ['Wingtip Foods', 'Process Co-op', 'Guelph, ON', 'email']])
eq('indeed application update is not an alert', parseJobAlert(mail('no-reply@indeed.com', 'An update on your application from Tailspin', fx('indeed.html'))).length, 0)
eq('unknown sender', parseJobAlert(mail('someone@example.com', 'hi', fx('glassdoor.html'))).length, 0)

// --- status mails ---
const job = (o: Partial<Job>): Job => ({ id: 'workday:acme:JR1', source: 'workday', company: 'Acme Robotics', title: 'Mechanical Engineering Intern', location: 'Waterloo, ON', url: 'u', applyUrl: 'u', description: '', postedAt: null, big: true, region: 'ontario', fetchedAt: '', score: null, reasons: [], missing: [], status: 'new', notes: '', appliedAt: null, hasTailored: false, ...o } as Job)
const jobs = [job({}), job({ id: 'sf:1', company: 'Contoso', title: 'Finance Co-Op Student - 9002', status: 'saved' }), job({ id: 'w:2', company: 'Globex', title: 'Process Engineering Co-Op', status: 'applied' }), job({ id: 'w:3', company: 'Hooli', title: 'Hardware Intern', status: 'rejected' })]
const conf = mail('Workday Acme Robotics <acmerobotics@myworkday.com>', 'Thank you for applying', '', 'Dear Sam, Thank you for taking the time to apply for Mechanical Engineering Intern. We will review your profile and be in touch.')
eq('confirmation kind', classifyMail(conf), 'confirmation')
const r1 = processMail(conf, jobs)
eq('confirmation marks applied', [r1.applied?.jobId, /Marked applied from a confirmation email/.test(r1.applied?.note || '')], ['workday:acme:JR1', true])
eq('confirmation of unknown company does nothing', processMail(mail('Workday Umbrella <umbrella@myworkday.com>', 'Thank you for applying', '', 'Thank you for applying for Mechanical Engineering Intern.'), jobs).applied, undefined)
eq('confirmation with other title does nothing', processMail(mail('careers@acmerobotics.com', 'Thank you for your application', '', 'We received your application for Sales Representative at Acme Robotics.'), jobs).applied, undefined)
eq('already applied is not touched', processMail(mail('Globex Careers <globex@myworkday.com>', 'Thank you for applying - Process Engineering Co-Op', '', 'We have received your application.'), jobs).applied, undefined)
eq('rejected job is not touched', processMail(mail('hooli@myworkday.com', 'Thank you for applying', '', 'Thank you for applying to Hardware Intern at Hooli. We received your application.'), jobs).applied, undefined)
const sfConf = processMail(mail('Talent Acquisition Team <DO.NOT.REPLY.talentacquisition@successfactors.com>', 'Thank You For Applying to Contoso', '', 'Hi Sam, Thank you for your interest in joining Contoso. We received your application for Finance Co-Op Student - 9002.'), jobs)
eq('successfactors confirmation by subject company + body title', sfConf.applied?.jobId, 'sf:1')
const reqConf = processMail(mail('acmerobotics@myworkday.com', 'Thank you for applying - JR12345', '', 'We received your application.'), [job({ id: 'workday:acme:JR12345', title: 'Something Else Entirely' })])
eq('requisition number match', reqConf.applied?.jobId, 'workday:acme:JR12345')

const rej = mail('Hatch Talent <donotreply@acmerobotics.com>', 'Your application with Acme Robotics', '', 'Thank you for applying to the Mechanical Engineering Intern position. Unfortunately, we have filled the role.')
eq('rejection left to rejections.ts', [classifyMail(rej), processMail(rej, jobs).applied], ['rejection', undefined])
eq('workday "thank you for applying" that is a rejection', classifyMail(mail('x@myworkday.com', 'Thank you for applying - R1', '', 'After careful consideration, we regret to inform you that you have not been selected.')), 'rejection')
const closed = processMail(mail('Acme Robotics Careers <careers@acmerobotics.com>', 'Update on Mechanical Engineering Intern', '', 'The position has been closed and we are no longer accepting applications for Mechanical Engineering Intern.'), jobs)
eq('closed notice is a highlight, not an applied mark', [closed.kind, closed.applied, closed.highlight?.kind, closed.highlight?.jobId], ['closed', undefined, 'closed', 'workday:acme:JR1'])
const inv = processMail(mail('Acme Robotics Recruiting <recruiting@acmerobotics.com>', 'Interview invitation: Mechanical Engineering Intern', '', 'We would like to invite you to an interview for Mechanical Engineering Intern. Please schedule a time.'), jobs)
eq('interview invite', [inv.kind, inv.highlight?.jobId], ['interview', 'workday:acme:JR1'])
eq('assessment invite', classifyMail(mail('noreply@acmerobotics.com', 'Next step', '', 'Please complete the HackerRank assessment within 5 days.')), 'assessment')
eq('offer', classifyMail(mail('hr@acmerobotics.com', 'Your offer', '', 'We are pleased to offer you the position.')), 'offer')
const rec = processMail(mail('Jordan Rivera <jordan.rivera@acmerobotics.com>', 'Student role at Acme', '', 'Hi Sam, I reached out regarding the open Student Associate position in our hardware team. Would you be interested?'), jobs)
eq('recruiter outreach from a person', [rec.kind, rec.highlight?.from, rec.highlight?.jobId], ['recruiter', 'Jordan Rivera <jordan.rivera@acmerobotics.com>', 'workday:acme:JR1'])
eq('person detector', [isPersonSender('Jordan Rivera <j@x.com>'), isPersonSender('Quattlebaum, Michelle <m.q@x.com>'), isPersonSender('Acme Talent Acquisition Team <a@x.com>'), isPersonSender('Workday Notification <iko@myworkday.com>')], [true, true, false, false])
eq('survey from a person is not recruiter outreach', classifyMail(mail('Jordan Rivera <jordan.rivera@acmerobotics.com>', 'Candidate feedback survey', '', 'Thank you for your interest in the position. Please take our two-minute survey about your application.')), null)
eq('job alerts are never status mail', classifyMail(mail('noreply@glassdoor.com', 'Thank you for applying early: new jobs', '', 'Thank you for applying. Apply now.')), null)
eq('unrelated mail', classifyMail(mail('Friend Person <friend@example.com>', 'Lunch?', '', 'Want to grab lunch tomorrow?')), null)
eq('matchJob needs company', matchJob(mail('x@example.com', 'Mechanical Engineering Intern', '', 'Mechanical Engineering Intern'), jobs), null)

// --- reviewer round: confirmations that mention interviews / other candidates / "unfortunately" ---
const cm = (body: string, subject = 'Thank you for applying'): MailItem => mail('Acme Robotics <acmerobotics@myworkday.com>', subject, '', body)
eq('confirmation promising an interview stays a confirmation', classifyMail(cm('Thank you for applying. We received your application for Mechanical Engineering Intern. If your qualifications match, a recruiter will contact you to schedule an interview.')), 'confirmation')
eq('confirmation with "other candidates"', classifyMail(cm('We received your application for Mechanical Engineering Intern and are reviewing it alongside other candidates.')), 'confirmation')
eq('confirmation with "unfortunately we cannot reply"', classifyMail(cm('Unfortunately we cannot reply to each applicant. Thank you for applying to Mechanical Engineering Intern.')), 'confirmation')
eq('confirmation with possible assessment', classifyMail(cm('Thank you for applying. You may be invited to complete a HackerRank assessment.')), 'confirmation')
const conf2 = processMail(cm('Thank you for applying. We received your application for Mechanical Engineering Intern. If selected, we will contact you to schedule an interview.'), jobs)
eq('promised interview still marks applied, no highlight', [conf2.applied?.jobId, conf2.highlight], ['workday:acme:JR1', undefined])
eq('real invitation', classifyMail(cm('We would like to invite you to an interview for Mechanical Engineering Intern. Please select a time that works for you.', 'Interview invitation')), 'interview')
eq('real invitation, plain subject', classifyMail(cm('Hi Sam, please schedule a call with me this week. Thanks.', 'Next steps')), 'interview')
eq('real rejection', classifyMail(cm('Thank you for applying. Unfortunately, we have decided to pursue other candidates for this role.')), 'rejection')
eq('real rejection 2', classifyMail(cm('After careful consideration we will not be moving forward with your application.')), 'rejection')

console.log(fails ? `\n${fails} FAILED` : 'job alert and status mail checks passed')
process.exit(fails ? 1 : 0)
