// Runs auto-apply on stand-in pages (made-up https hosts served locally). Every field is pre-filled or one Claude
// never answers, so no Claude calls are made. Run: IH_AUTOAPPLY_LIMIT_MS=40000 node --no-warnings --import ./scripts/resolve-ts.mjs scripts/try-autoapply.ts
import { mkdtempSync } from 'node:fs'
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
const profileDir = mkdtempSync(join(tmpdir(), 'ih-auto-'))
const first = await forAutoApply.newTab(profileDir, true)
await first.context().route('**/*', route => { const u = new URL(route.request().url()); const make = pages[u.hostname]; return make ? route.fulfill({ contentType: 'text/html', body: make(u) }) : route.fulfill({ status: 404, body: '' }) })
const ids: Record<string, string> = { 'oracle.test': 'oracle:ehaa:2425525', 'oracleother.test': 'oracle:ehaa:2425525' }
const job = (host: string): Job => ({ id: ids[host] || host, source: ids[host] ? 'oracle' : 'greenhouse', company: host, title: 'Test', location: '', url: `https://${host}/`, applyUrl: `https://${host}/`, description: '', region: 'usa', status: 'new' } as unknown as Job)
const results: AutoApplyResult[] = []
const deps = {
  profileDir, shotDir: join(profileDir, 'shots'),
  prepare: async (id: string) => [job(id), emptyProfile(), emptyResume(), null, 'haiku'] as never,
  hooks: () => ({ getLogin: async () => null, isKnown: () => false, markKnown: () => {}, autoCreate: false, autoContinue: true, onUpdate: () => {} }),
  onResult: (r: AutoApplyResult) => { results.push(r) }, onProgress: () => {}
}
const t0 = Date.now()
const sum = await runAutoApply(Object.keys(pages), deps)
const expect: Record<string, RegExp> = { 'good.test': /^applied:/, 'robot.test': /robot/, 'required.test': /required field left empty/, 'error.test': /did not accept|no confirmation/, 'noform.test': /no application form/, 'sso.test': /^flagged: account step needs you \(.*sign-in through another account/,'exists.test': /^flagged: account step needs you \(an account with this email already exists/, 'code.test': /^applied:/, 'badcode.test': /did not accept the emailed security code: "The security code is invalid/, 'oracle.test': /^applied:/, 'oracleother.test': /no confirmation/, 'ghretry.test': /^applied:/, 'gherror.test': /the site said: "There was an error processing your application\. Please try again\."/, 'cta.test': /^applied:/, 'tiles.oraclecloud.com': /^applied:/, 'badtiles.oraclecloud.com': /required field left empty: Unnamed Major/, 'endless.test': /longer than/ }
let bad = 0
for (const r of results) { const line = `${r.outcome}: ${r.reason}`; const ok = expect[r.jobId].test(line); if (!ok) bad++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${r.jobId.padEnd(14)} ${line}${r.shot ? ' [screenshot]' : ''}`) }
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
