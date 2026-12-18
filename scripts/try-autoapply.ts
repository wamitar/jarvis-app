// Runs auto-apply on stand-in pages (made-up https hosts served locally). Every field is pre-filled or one Claude
// never answers, so no Claude calls are made. Run: IH_AUTOAPPLY_LIMIT_MS=40000 node --no-warnings --import ./scripts/resolve-ts.mjs scripts/try-autoapply.ts
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { mailHooks, runAutoApply } from '../src/main/apply/autoapply.ts'
import { forAutoApply } from '../src/main/apply/prefill.ts'
import { stopAll } from '../src/main/activity.ts'
import { emptyProfile, emptyResume } from '../src/shared/types.ts'
import type { AutoApplyResult, Job } from '../src/shared/types.ts'

const form = (extra: string, onSubmit: string): string => `<h1>Apply</h1><form onsubmit="event.preventDefault(); ${onSubmit}">
  <label for="a">First name</label><input id="a" name="first" value="Test"><label for="b">Last name</label><input id="b" name="last" value="User">${extra}
  <button type="submit">Submit application</button></form><div id="msg" class="error"></div>`
// First Submit shows the code boxes (as Greenhouse does); the second sends the typed code, accepted when it matches `ok`.
const securityStep = (ok: string): string => `const b = document.querySelector('button[type=submit]'); const ev = document.getElementById('email-verification');
  if (!ev) { b.disabled = true; b.insertAdjacentHTML('beforebegin', '<fieldset id=&quot;email-verification&quot;><legend>A verification code was sent to t@example.com. To submit your application, enter the 8-character code to confirm you are a human.</legend>' + Array.from({ length: 8 }, (_, i) => '<input id=&quot;security-input-' + i + '&quot; type=&quot;text&quot; maxlength=&quot;1&quot;>').join('') + '</fieldset><p id=&quot;email-verification-error&quot;></p>');
    document.querySelectorAll('[id^=security-input-]').forEach(x => x.addEventListener('input', () => { b.disabled = [...document.querySelectorAll('[id^=security-input-]')].some(y => !y.value) })); return }
  const code = [...document.querySelectorAll('[id^=security-input-]')].map(x => x.value).join('');
  if (${ok}.test(code)) document.body.innerHTML = '<h1>Thank you for applying!</h1>'; else document.getElementById('email-verification-error').textContent = 'The security code is invalid.'`
const tiles = (edit: string): string => `<h1>Apply</h1><ul><li class="apply-flow-profile-item-tile">Intern, Example Co</li><li id="bad" class="apply-flow-profile-item-tile apply-flow-profile-item-tile--invalid" data-profile-item-invalid="true" aria-label="Unnamed Major">Unnamed Major, Fields to fix: 1 ${edit}</li></ul><div id="edit"></div><button>Add Education</button><button>Back</button><button onclick="if (!document.querySelector('[data-profile-item-invalid]')) location.href = '?s=2'">Next</button>
  <script>function save() { const t = document.getElementById('bad'); t.className = 'apply-flow-profile-item-tile'; t.removeAttribute('data-profile-item-invalid'); t.textContent = 'Test Major'; document.getElementById('edit').innerHTML = '' }</script>`
let codeCalls = 0
mailHooks.connected = () => true
mailHooks.find = async () => ({ code: String(10000000 + ++codeCalls), from: 'Greenhouse <no-reply@us.greenhouse-mail.io>', subject: 'Security code', at: Date.now() })
const pages: Record<string, (u: URL) => string> = {
  'good.test': () => form('', "document.body.innerHTML = '<h1>Thank you for applying!</h1>'"),
  'robot.test': () => form('<p>Confirm you are not a robot</p>', ''),
  'required.test': () => form('<label for="c">Social Insurance Number *</label><input id="c" name="sin" required aria-required="true">', ''),
  'error.test': () => form('', "msg.textContent = 'Something went wrong. Please try again.'"),
  'noform.test': () => '<h1>About us</h1><p>Nothing to apply to here.</p>',
  // Eightfold (Microsoft careers): a sign-in dialog with only other-account buttons and no boxes.
  'sso.test': () => `<h1>Job</h1><div role="dialog"><h2>Sign in</h2>${['Microsoft', 'LinkedIn', 'Google', 'Facebook'].map(x => `<button>Sign in using ${x}</button>`).join('')}<a href="#">Create an account</a></div>`,
  // Taleo (Boston Scientific): after Create Account, "already an account" with Sign In / Reset buttons and no boxes.
  'exists.test': () => '<h1>Job</h1><p>There is already an account with the email a@b.test.</p><p>Click Sign In to sign in to the account, or Send Password Reset Email if you have forgotten your password.</p><button>Sign In</button><button>Send Password Reset Email</button>',
  // Greenhouse's emailed security code after Submit: 8 one-character boxes, Submit disabled until all are filled.
  'code.test': () => form('', securityStep('/^\\d{8}$/')),
  'badcode.test': () => form('', securityStep('/^never$/')),
  // Oracle Recruiting Cloud: Submit lands on the candidate profile's applications list (the job's requisition is the last part of its id).
  'oracle.test': () => form('', "document.body.innerHTML = '<h1>Profile</h1><h2>ACTIVE JOB APPLICATIONS</h2><p>Piping Engineering Student</p><p>Status: Under Consideration</p><p>CNRL Campus Career Site \u2022 2425525 \u2022 Applied on 11/24/2026</p><p>Older Role</p><p>CNRL Campus Career Site \u2022 2425522 \u2022 Applied on 11/14/2026</p>'"),
  'oracleother.test': () => form('', "document.body.innerHTML = '<h1>Profile</h1><h2>ACTIVE JOB APPLICATIONS</h2><p>Older Role</p><p>Status: Under Consideration</p><p>CNRL Campus Career Site \u2022 2425522 \u2022 Applied on 11/14/2026</p>'"),
  // Greenhouse: the first Submit answers "There was an error processing your application", the second is accepted (always rejected for the other host).
  'ghretry.test': () => form('', "window.n = (window.n || 0) + 1; if (window.n < 2) msg.textContent = 'There was an error processing your application. Please try again.'; else document.body.innerHTML = '<h1>Thank you for applying!</h1>'"),
  'gherror.test': () => form('', "msg.textContent = 'There was an error processing your application. Please try again.'"),
  // Symphony Talent: the first page's only button is "Continue to the Application", which leads on to the real form.
  'cta.test': u => u.searchParams.get('s') === '2' ? form('', "document.body.innerHTML = '<h1>Thank you for applying!</h1>'") : `<h1>Job</h1><label for="a">First name</label><input id="a" name="first" value="Test"><label for="b">Last name</label><input id="b" name="last" value="User"><label><input type="checkbox" required> I agree to the terms</label><button onclick="location.href='https://cta.test/?s=2'">Continue to the Application</button>`,
  // Oracle Recruiting Cloud step with only imported experience/education tiles and Next (no boxes): the incomplete
  // tile is opened and saved, then Next leads on. With no way to open it (the second host), it is a required field left empty.
  'tiles.oraclecloud.com': u => u.searchParams.get('s') === '2' ? form('', "document.body.innerHTML = '<h1>Thank you for applying!</h1>'") : tiles(`<button class="apply-flow-profile-item-tile__edit-item-icon" onclick="document.getElementById('edit').innerHTML = '<label for=s>School</label><input id=s value=Test><label for=m>Major</label><input id=m value=Test><div class=profile-item-footer><button onclick=save()>Save</button></div>'">Edit</button>`),
  'badtiles.oraclecloud.com': () => tiles(''),
  'endless.test': u => { const n = Number(u.searchParams.get('n') || 1); return `<h1>Step ${n}</h1>${Array.from({ length: n + 1 }, (_, i) => `<label for="f${i}">Field ${i}</label><input id="f${i}" value="x">`).join('')}<button onclick="location.href='https://endless.test/?n=${n + 1}'">Next</button>` }
}
// Stand-ins built from pages captured from real sites (scripts/fixtures): scripts and remote links stripped, the markup kept as served.
const fx = (name: string): string => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8')
const WD_ACCOUNT_SLOW = (html: string, ms: number): string => html.replace('</head>', `<style>body{visibility:hidden}</style><script>setTimeout(() => document.documentElement.querySelector('body').style.visibility = 'visible', ${ms})</script></head>`)
const NEXT_FORM = form('', "document.body.innerHTML = '<h1>Thank you for applying!</h1>'")
// Workday TTM: the "Start Your Application" page is the URL /apply itself (no popup, no Next button); Apply Manually goes on to Create Account.
pages['ttmtech.wd5.myworkdayjobs.com'] = u => /\/apply\/applyManually$/.test(u.pathname) ? fx('workday/ttm-create-account.html') : fx('workday/ttm-start.html')
// Workday Stryker: the job page's Apply opens an in-page popup (URL unchanged); Apply Manually's page draws slowly (blank for 8 s).
pages['stryker.wd1.myworkdayjobs.com'] = u => /\/apply\/applyManually$/.test(u.pathname) ? WD_ACCOUNT_SLOW(fx('workday/ttm-create-account.html'), 8000)
  : fx('workday/stryker-job.html').replace('</body>', `<template id="pop">${fx('workday/stryker-popup.html')}</template><script>
    document.querySelector('[data-automation-id="adventureButton"]').addEventListener('click', e => { e.preventDefault(); document.body.append(document.getElementById('pop').content.cloneNode(true)) })</script></body>`)
// Oracle (IAMGOLD): the Let's-get-started page's Next is an icon button (empty text, aria-label "Next").
pages['iamgold-iacezv.fa.ocs.oraclecloud.com'] = () => fx('oracle/iamgold-start.html').replace('</body>', `<script>
    document.querySelector('button[aria-label="Next"]').addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); document.body.innerHTML = ${JSON.stringify(NEXT_FORM)} }, true)</script></body>`)
// Only icon buttons that are not Next (a back arrow, a carousel arrow): pressing either would end in a false "success".
pages['iconback.test'] = () => form('', "msg.textContent = 'x'").replace('<button type="submit">Submit application</button>', `<button type="button" aria-label="Back to Job Details" onclick="document.body.innerHTML='<h1>Thank you for applying!</h1>'"><span></span></button>
  <button type="button" aria-label="Next" class="carousel-next" onclick="document.body.innerHTML='<h1>Thank you for applying!</h1>'"><span></span></button>`)
// A single-page form: Submit, plus a Splide-style slider arrow labelled exactly "Next" (icon only). Submit must be pressed, never the arrow.
pages['splide.test'] = () => form('', "document.body.innerHTML = '<h1>Thank you for applying!</h1>'")
  .replace('</form>', '</form><div class="splide"><div class="splide__arrows"><button type="button" class="splide__arrow splide__arrow--next" aria-label="Next" onclick="document.title=\'arrow\'"><svg></svg></button></div></div>')
// No Submit: the footer's icon Next comes first in the page, a date-picker's icon "Next" arrow after it. The footer one must be pressed.
pages['datepick.test'] = () => form('', '').replace('<button type="submit">Submit application</button>', `<div class="pager"><button type="button" aria-label="Next" onclick='document.body.innerHTML = ${JSON.stringify(NEXT_FORM).replace(/'/g, '&#39;')}'><span></span></button></div>
  <div class="react-datepicker"><button type="button" aria-label="Next" class="react-datepicker__navigation--next" onclick="document.getElementById('msg').textContent='month changed'"><span></span></button></div>`)
// Real pages the flow used to mislabel as "no application form found" (which removes the job): a posting taken down in
// the myHR wording (Nutrien), an edge "Access Denied" (Tesla), and a form the app cannot read (one box and a Browse button).
pages['closedjob.test'] = () => '<h1>myHR</h1><p>This job cannot be viewed at this time. It has either been deleted or is no longer available for application.</p><button>Back to Job Listings</button>'
pages['denied.test'] = () => '<h1>Access Denied</h1><p>You don\'t have permission to access "http://denied.test/careers/job/1" on this server.</p><p>Reference #18.28182117.1796264350.f9995770</p>'
pages['unread.test'] = () => '<h1>Getting Started</h1><label for="r">How would you like to proceed?</label><input id="r" name="how"><p>Supported formats: .pdf, .docx</p><button>Browse</button><button disabled>Next</button>'
// False-success guards: the page already says "your application is complete" before Submit and Submit changes nothing;
// and a site whose host name contains "success" (SuccessFactors) that merely redraws the form at another address.
pages['preconfirm.test'] = () => form('<p>Make sure your application is complete before you submit.</p>', '')
pages['successfactors-fake.test'] = u => u.searchParams.get('s') === '2' ? form('', "msg.textContent = 'Please correct the highlighted entries.'") : form('', "location.href = 'https://successfactors-fake.test/?s=2'")
// A real confirmation reached only by its address (the page itself says nothing): the path carries "thank-you".
pages['urlconfirm.test'] = u => /thank-you/.test(u.pathname) ? '<h1>Done</h1>' : form('', "location.href = 'https://urlconfirm.test/thank-you'")
// "Already applied": help text on a page is not a statement about this person; the site's own message is.
pages['faq.test'] = () => form('<p>FAQ: If you have already applied, see the status of your application on the candidate page.</p>', "document.body.innerHTML = '<h1>Thank you for applying!</h1>'")
pages['already.test'] = () => form('<p class="error">* * * You have already applied to this requisition * * *</p>', '')
pages['alreadyp.test'] = () => '<h1>Welcome</h1><p>You have already applied to this job.</p><p>Thank you for your interest.</p>' + form('', "document.body.innerHTML = '<h1>Thank you for applying!</h1>'")
// After Submit the site moves to an e-mail confirmation page: not a confirmation of the application.
pages['emailconfirm.test'] = u => /email-confirmation/.test(u.pathname) ? '<h1>Almost there</h1>' : form('', "location.href = 'https://emailconfirm.test/email-confirmation'")
const startUrls: Record<string, string> = {
  'ttmtech.wd5.myworkdayjobs.com': 'https://ttmtech.wd5.myworkdayjobs.com/jobs/job/Stafford-Springs-CT/Engineering-Co-op--Advanced-Manufacturing-Group_R18243/apply',
  'stryker.wd1.myworkdayjobs.com': 'https://stryker.wd1.myworkdayjobs.com/StrykerCareers/job/Tempe-Arizona/R-D-Engineering-Intern_R572842',
  'iamgold-iacezv.fa.ocs.oraclecloud.com': 'https://iamgold-iacezv.fa.ocs.oraclecloud.com/hcmUI/CandidateExperience/en/sites/CX_1/job/16020/easy'
}
const profileDir = mkdtempSync(join(tmpdir(), 'ih-auto-'))
const first = await forAutoApply.newTab(profileDir, true)
await first.context().route('**/*', route => { const u = new URL(route.request().url()); const make = pages[u.hostname]; return make ? route.fulfill({ contentType: 'text/html', body: make(u) }) : route.fulfill({ status: 404, body: '' }) })
const ids: Record<string, string> = { 'oracle.test': 'oracle:ehaa:2425525', 'oracleother.test': 'oracle:ehaa:2425525' }
const job = (host: string): Job => ({ id: ids[host] || host, source: ids[host] ? 'oracle' : 'greenhouse', company: host, title: 'Test', location: '', url: startUrls[host] || `https://${host}/`, applyUrl: startUrls[host] || `https://${host}/`, description: '', region: 'usa', status: 'new' } as unknown as Job)
const results: AutoApplyResult[] = []
const deps = {
  profileDir, shotDir: join(profileDir, 'shots'),
  prepare: async (id: string) => [job(id), id.includes('oraclecloud') ? { ...emptyProfile(), email: 'test.user@example.com' } : emptyProfile(), emptyResume(), null, 'haiku'] as never,
  hooks: () => ({ getLogin: async () => null, isKnown: () => false, markKnown: () => {}, autoCreate: false, autoContinue: true, onUpdate: () => {} }),
  onResult: (r: AutoApplyResult) => { results.push(r) }, onProgress: () => {}
}
// Last night's evidence for a job must not survive tonight's failure.
mkdirSync(deps.shotDir, { recursive: true }); writeFileSync(join(deps.shotDir, 'noform_test.html'), 'STALE-LAST-NIGHT')
const t0 = Date.now()
const only = process.env.IH_AUTOAPPLY_ONLY   // optional: run only the stand-in hosts matching this pattern
const sum = await runAutoApply(Object.keys(pages).filter(k => !only || new RegExp(only).test(k)), deps)
const expect: Record<string, RegExp> = { 'good.test': /^applied:/, 'robot.test': /robot/, 'required.test': /required field left empty/, 'error.test': /did not accept|no confirmation/, 'noform.test': /no application form/, 'sso.test': /^flagged: account step needs you \(.*sign-in through another account/,'exists.test': /^flagged: account step needs you \(an account with this email already exists/, 'code.test': /^applied:/, 'badcode.test': /did not accept the emailed security code: "The security code is invalid/, 'oracle.test': /^applied:/, 'oracleother.test': /no confirmation/, 'ghretry.test': /^applied:/, 'gherror.test': /the site said: "There was an error processing your application\. Please try again\."/, 'cta.test': /^applied:/, 'tiles.oraclecloud.com': /^applied:/, 'badtiles.oraclecloud.com': /required field left empty: Unnamed Major/, 'endless.test': /longer than/,
  // Real captured pages: each used to end in "stuck", "no Submit button found" or a time-out before reaching sign-in / the next page.
  'ttmtech.wd5.myworkdayjobs.com': /no saved login/, 'stryker.wd1.myworkdayjobs.com': /no saved login/, 'iamgold-iacezv.fa.ocs.oraclecloud.com': /^applied:/, 'iconback.test': /no Submit button found/, 'splide.test': /^applied:/, 'datepick.test': /^applied:/,
  'closedjob.test': /posting has closed/, 'denied.test': /^flagged: the site refused or could not serve the page: "Access Denied/, 'unread.test': /^flagged: the application form on this page was not recognised/, 'preconfirm.test': /no confirmation after pressing Submit/, 'successfactors-fake.test': /^flagged: (no confirmation|site did not accept)/, 'urlconfirm.test': /^applied:/, 'faq.test': /^applied:/, 'already.test': /already applied/, 'alreadyp.test': /already applied/, 'emailconfirm.test': /no confirmation/ }
let bad = 0
for (const r of results) { const line = `${r.outcome}: ${r.reason}`; const ok = expect[r.jobId].test(line); if (!ok) bad++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${r.jobId.padEnd(14)} ${line}${r.shot ? ' [screenshot]' : ''}`) }
// Every failed job keeps its page HTML next to the screenshot (<same name>.html), whatever the debug setting.
for (const r of results) if (r.shot) { const h = r.shot.replace(/\.png$/, '.html'); const ok = existsSync(h) && readFileSync(h, 'utf8').length > 50; if (!ok) bad++; if (!ok) console.log(`FAIL ${r.jobId.padEnd(14)} no page HTML saved next to the screenshot`) }
const stale = results.find(r => r.jobId === 'noform.test')
if (stale && stale.shot && /STALE-LAST-NIGHT/.test(readFileSync(stale.shot.replace(/\.png$/, '.html'), 'utf8'))) { bad++; console.log('FAIL stale page HTML from an earlier run was left in place') }
const slow = results.find(r => r.jobId === 'endless.test')
const okSlow = !slow ? !!only : /^flagged: took longer than .*\(last step: .+, \d+ s in it\)$/.test(`${slow.outcome}: ${slow.reason}`)
if (!okSlow) bad++
console.log(`${okSlow ? 'ok  ' : 'FAIL'} time-limit flag names the step: ${slow?.reason}`)
console.log(`summary ${JSON.stringify(sum)} in ${Math.round((Date.now() - t0) / 1000)}s`)
// The stop switch ends a run part-way.
const stopped: AutoApplyResult[] = []
setTimeout(() => stopAll(), 6000)
const s2 = await runAutoApply(['endless.test', 'good.test'], { ...deps, onResult: r => { stopped.push(r) } })
const okStop = s2.left >= 1 && stopped.some(r => /stopped by you/.test(r.reason))
if (!okStop) bad++
console.log(`${okStop ? 'ok  ' : 'FAIL'} stop switch: ${JSON.stringify(s2)} ${stopped.map(r => r.reason).join(' | ')}`)
await first.context().close()
console.log(bad ? `${bad} FAILED` : 'all passed'); process.exit(bad ? 1 : 0)
