// Offline checks for creating accounts and resetting passwords on any job site, on synthetic stand-in pages served
// from made-up hosts. No real site, no real password, no Gmail, no Claude calls.
// Run: node --no-warnings --import ./scripts/resolve-ts.mjs scripts/test-accounts.ts
import { chromium } from 'playwright-core'
import type { Route } from 'playwright-core'
import { _test } from '../src/main/apply/prefill.ts'
import { resetLinkOk, registrable } from '../src/main/mail/gmail.ts'

let bad = 0
const check = (name: string, ok: boolean, note = ''): void => { if (!ok) bad++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${note ? ` — ${note.slice(0, 150)}` : ''}`) }

// ---- Pure decisions
const tick = _test.mayTickAgreement
check('required terms box is ticked', tick({ text: 'I agree to the Terms and Privacy Statement *', required: true }))
check('required privacy notice is ticked', tick({ text: 'I have read and accept the Privacy Notice', required: true }))
check('optional terms box is left alone', !tick({ text: 'I agree to the Terms of Use', required: false }))
check('optional box is ticked when the button stays disabled without it', tick({ text: 'I agree to the Terms of Use', required: false, gatesButton: true }))
check('newsletter is never ticked, even when required', !tick({ text: 'Send me our newsletter', required: true, gatesButton: true }))
check('job alerts are never ticked', !tick({ text: 'Email me about new job openings', required: true }))
check('talent community is never ticked', !tick({ text: 'Join our Talent Community and agree to receive updates', required: true }))
check('marketing / SMS are never ticked', !tick({ text: 'I agree to receive marketing messages and text messages', required: true }) && !tick({ text: 'I consent to SMS messages', required: true, gatesButton: true }))
check('a factual question is never ticked', !tick({ text: 'I confirm I am authorized to work and do not need sponsorship', required: true }))
check('a required box with no agreement wording is left alone', !tick({ text: 'Remember me', required: true }))

const kind = _test.classifyAccountField
check('field kinds', kind('firstName First Name') === 'first' && kind('family_name') === 'last' && kind('email Email Address', 'email') === 'email' &&
  kind('confirmEmail Confirm Email') === 'emailConfirm' && kind('Mobile phone', 'tel') === 'phone' && kind('fullName') === 'full' && kind('Country') === 'other')
check('password rules read from the page', _test.passwordGap('abc', 'Password must be at least 8 characters and contain an uppercase letter and a number') === 'at least 8 characters, an uppercase letter, a number' &&
  _test.passwordGap('Stand-in-pass1', 'at least 8 characters, an uppercase letter, a number and a symbol') === '' && _test.passwordGap('x', 'Create a password') === '')
check('create button choice', _test.pickCreateButton(['Sign in with Google', 'Cancel', 'Create Account']) === 2 && _test.pickCreateButton(['Sign In', 'Continue']) === 1 && _test.pickCreateButton(['Sign In', 'Already have an account?']) === -1)
check('site hints', _test.siteHints(['careers.dynonobel.com', 'phh.tbe.taleo.net']).join() === 'dynonobel,phh', _test.siteHints(['careers.dynonobel.com', 'phh.tbe.taleo.net']).join())
const now = 1_800_000_000_000
check('reset blocked: not https', /secure/.test(_test.resetBlock({ url: 'http://a.test/', captcha: false, mailConnected: true, lastResetAt: 0, now })))
check('reset blocked: robot check', /robot/.test(_test.resetBlock({ url: 'https://a.test/', captcha: true, mailConnected: true, lastResetAt: 0, now })))
check('reset blocked: no Gmail', /Gmail/.test(_test.resetBlock({ url: 'https://a.test/', captcha: false, mailConnected: false, lastResetAt: 0, now })))
check('reset blocked: once per 24h', /24 hours/.test(_test.resetBlock({ url: 'https://a.test/', captcha: false, mailConnected: true, lastResetAt: now - 3600_000, now })) &&
  _test.resetBlock({ url: 'https://a.test/', captcha: false, mailConnected: true, lastResetAt: now - 25 * 3600_000, now }) === '')
check('account-exists wording', _test.saysAccountExists('An account with this email already exists') && _test.saysAccountExists('Email is already in use') && !_test.saysAccountExists('Invalid email or password'))
check('reset link safety', resetLinkOk('https://careers.acme.com/reset?t=1', 'no-reply@acme.com', ['acme.com']) && !resetLinkOk('http://acme.com/reset', 'no-reply@acme.com', ['acme.com']) &&
  !resetLinkOk('https://evil.example/reset', 'no-reply@acme.com', ['acme.com'], true) && resetLinkOk('https://x.wd5.myworkdayjobs.com/a/passwordreset', 'x@y.z', []) && registrable('a.b.acme.co.uk') === 'acme.co.uk')

// ---- Stand-in sites
const login = { email: 'test.user@example.com', password: 'Stand-in-pass1' }
const profile = { firstName: 'Test', lastName: 'User', phone: '5555550100', country: 'Canada' } as unknown as Parameters<typeof _test.siteSignIn>[2]
const mailLinks: string[] = []
const resets: string[] = []
let mailAnswer: { link: string } | null = null
const lookups: unknown[] = []
const baseHooks = {
  getLogin: async () => login, isKnown: () => false, markKnown: () => {}, autoCreate: true, onUpdate: () => {},
  resetToSavedPassword: false,
  mail: { connected: () => true, findReset: async (o: unknown) => { lookups.push(o); return mailAnswer } },
  lastReset: (_h: string) => lastReset, markReset: (h: string) => { resets.push(h) }
}
let lastReset = 0

const form = (o: { pwhint?: string; terms?: string; extra?: string; button?: string; captcha?: boolean; disabledUntilTerms?: boolean; action?: string }): string => `<h1>Create your account</h1>
<form id="f" onsubmit="event.preventDefault(); window.sent = { email: email.value, pw: p1.value === p2.value ? p1.value : 'MISMATCH', first: fn.value, last: ln.value, terms: !!document.getElementById('terms')?.checked, news: news.checked, alerts: alerts.checked }; ${o.action ?? "document.body.innerHTML = '<h1>Application</h1>'"}">
  <input name="firstName" id="fn" placeholder="First name"><input name="lastName" id="ln" placeholder="Last name">
  <input type="email" name="email" id="email" placeholder="Email"><input type="password" name="p1" id="p1" placeholder="Password"><input type="password" name="p2" id="p2" placeholder="Confirm password">${o.pwhint ?? ''}
  ${o.terms ?? '<label><input type="checkbox" id="terms" required> I agree to the Terms and the Privacy Statement *</label>'}
  <label><input type="checkbox" id="news"> Send me the newsletter</label><label><input type="checkbox" id="alerts"> Email me about new job openings</label>
  ${o.captcha ? '<div class="g-recaptcha"></div>' : ''}${o.extra ?? ''}
  <button type="submit" id="go" ${o.disabledUntilTerms ? 'disabled' : ''}>${o.button ?? 'Create Account'}</button></form>
  ${o.disabledUntilTerms ? '<script>terms.onchange = () => { go.disabled = !terms.checked }</script>' : ''}`

// A site with a working password store, for the reset flow.
const site = { password: 'Old-pass1!', signins: [] as string[], forgot: 0, setTo: '' as string, forgotCaptcha: false }
const resetSite = (): Record<string, string> => ({
  '/': `<h1>Sign In</h1><form onsubmit="event.preventDefault(); fetch('/api/signin', { method: 'POST', body: JSON.stringify([u.value, pw.value]) }).then(r => r.json()).then(j => { if (j.ok) document.body.innerHTML = '<h1>Application</h1>'; else err.textContent = 'Invalid email or password' })">
    <input name="username" id="u"><input type="password" id="pw"><div id="err" class="error"></div><button type="submit">Sign In</button></form><a href="/forgot">Forgot your password?</a> <a href="/create">Create an account</a>`,
  '/create': form({ action: "fetch('/api/create', { method: 'POST' }).then(r => r.json()).then(j => { if (j.ok) document.body.innerHTML = '<h1>Application</h1>'; else { msg.textContent = 'An account with this email already exists.' } })", extra: '<div id="msg" class="error"></div>' }),
  '/forgot': `<h1>Reset password</h1>${site.forgotCaptcha ? '<div class="g-recaptcha"></div>' : ''}<form onsubmit="event.preventDefault(); fetch('/api/forgot', { method: 'POST', body: email.value }).then(() => document.body.innerHTML = '<p>Check your email</p>')"><input type="email" id="email"><button type="submit">Send reset link</button></form>`,
  '/new': `<h1>Choose a new password</h1><form onsubmit="event.preventDefault(); fetch('/api/setpw', { method: 'POST', body: a.value + '|' + b.value }).then(() => document.body.innerHTML = '<p>Your password has been reset.</p>')"><input type="password" id="a"><input type="password" id="b"><button type="submit">Save password</button></form>`
})

const browser = await chromium.launch({ channel: 'chrome', headless: true })
const ctx = await browser.newContext({ ignoreHTTPSErrors: true })
const pages: Record<string, string> = {
  'https://create.test/': form({}),
  'https://gate.test/': form({ terms: '<label><input type="checkbox" id="terms"> I accept the terms and conditions</label>', disabledUntilTerms: true }),
  'https://off.test/': form({}),
  'https://robot.test/': form({ captcha: true }),
  'http://plain.test/': form({}),
  'https://rules.test/': form({ pwhint: '<p class="password-hint">Password must be at least 20 characters.</p>' }),
  'https://combined.test/': form({ button: 'Apply now' }),
  'https://phone.test/': form({ extra: '<label>Phone number <input name="phone2"></label>', pwhint: '', action: "msg.textContent = 'Please check the form'" }).replace('<h1>Create your account</h1>', '<h1>Create your account</h1><a href="/signin">Already have an account? Sign in</a><div id="msg" class="error"></div>'),
  'https://needs.test/': form({ extra: '<select name="country" required><option value="">Country *</option><option>Canada</option></select>' }),
}
const rs = resetSite()
await ctx.route('**/*', async (route: Route) => {
  const url = new URL(route.request().url())
  const body = pages[url.href]
  if (body) return route.fulfill({ contentType: 'text/html', body })
  if (url.hostname.startsWith('reset') || url.hostname.startsWith('exists') || url.hostname.startsWith('robotreset') || url.hostname.startsWith('nomail')) {
    if (url.pathname.startsWith('/api/')) {
      const post = route.request().postData() || ''
      if (url.pathname === '/api/signin') { const [u, pw] = JSON.parse(post) as string[]; site.signins.push(pw); return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ ok: u === login.email && pw === site.password }) }) }
      if (url.pathname === '/api/create') return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ ok: false }) })
      if (url.pathname === '/api/forgot') { site.forgot++; return route.fulfill({ body: 'ok' }) }
      if (url.pathname === '/api/setpw') { const [a, b] = post.split('|'); if (a === b) site.password = a; site.setTo = a; return route.fulfill({ body: 'ok' }) }
    }
    const html = rs[url.pathname]
    if (html) return route.fulfill({ contentType: 'text/html', body: url.hostname.startsWith('robotreset') && url.pathname === '/forgot' ? html.replace('<form', '<div class="g-recaptcha"></div><form') : html })
  }
  return route.fulfill({ status: 404, body: '' })
})
const page = await ctx.newPage()
const sent = (): Promise<Record<string, unknown> | null> => page.evaluate(() => (window as unknown as { sent?: Record<string, unknown> }).sent ?? null)

// 1. Create form: fills, ticks only the required agreement, presses Create.
await page.goto('https://create.test/')
let r = await _test.siteSignIn(page, baseHooks, profile)
let s = await sent()
check('create form: fields, required terms ticked, marketing left, button pressed', !!s && s.email === login.email && s.pw === login.password && s.first === 'Test' && s.last === 'User' && s.terms === true && s.news === false && s.alerts === false, JSON.stringify(s))
check('create form: note says what happened', /^Created your account with your saved email and password/.test(r.note) && !/yourself|verif/i.test(r.note), r.note)
await page.goto('https://create.test/')
r = await _test.siteSignIn(page, baseHooks, profile)
check('one create attempt per site per run', (await sent()) === null && /already tried/.test(r.note), r.note)

// 2. Button disabled until terms ticked (no required attribute).
await page.goto('https://gate.test/')
r = await _test.siteSignIn(page, baseHooks, profile)
s = await sent()
check('terms that gate the button are ticked, marketing is not', !!s && s.terms === true && s.news === false && s.alerts === false, `${JSON.stringify(s)} ${r.note}`)

// 3. Setting off: filled, nothing pressed.
await page.goto('https://off.test/')
r = await _test.siteSignIn(page, { ...baseHooks, autoCreate: false }, profile)
check('setting off: nothing pressed or ticked', (await sent()) === null && (await page.locator('#terms').isChecked()) === false && /yourself/.test(r.note), r.note)

// 4. CAPTCHA: stop.
await page.goto('https://robot.test/')
r = await _test.siteSignIn(page, baseHooks, profile)
check('robot check: stops, presses nothing', (await sent()) === null && /robot/i.test(r.note) && (await page.locator('#terms').isChecked()) === false, r.note)

// 5. Not https: stop before typing the password.
await page.goto('http://plain.test/')
r = await _test.siteSignIn(page, baseHooks, profile)
check('not https: nothing typed', (await sent()) === null && /not on a secure/.test(r.note) && (await page.locator('#p1').inputValue()) === '', r.note)

// 6. Password rules shown on the page that the saved password fails.
await page.goto('https://rules.test/')
r = await _test.siteSignIn(page, baseHooks, profile)
check('password rules not met: stops with a clear note', (await sent()) === null && /needs a password with at least 20 characters/.test(r.note), r.note)

// 7. No create button (account made with the application): left as before.
await page.goto('https://combined.test/')
r = await _test.siteSignIn(page, baseHooks, profile)
check('combined account + application page: still stops, account fields filled', (await sent()) === null && /together with the application/.test(r.note) && (await page.locator('#email').inputValue()) === login.email, r.note)

// 7b. "Already have an account? Sign in" link plus a validation error is not "account exists"; a phone label sets no password rule.
await page.goto('https://phone.test/')
r = await _test.siteSignIn(page, baseHooks, profile)
check('"Already have an account?" link + validation error: not treated as exists', !/already exists/.test(r.note) && !/reset/i.test(r.note) && /The site says: "Please check the form"/.test(r.note) && !/password with/.test(r.note), r.note)
check('exists wording: link text alone does not match', !_test.saysAccountExists('Already have an account? Sign in') && !_test.saysAccountExists('Already a user? Sign in') && _test.saysAccountExists('This email is already registered.') && _test.saysAccountExists('A user already exists with this email'))

// 8. A required box the app has no value for.
await page.goto('https://needs.test/')
r = await _test.siteSignIn(page, baseHooks, profile)
check('required field the app cannot fill: stops and names it', (await sent()) === null && /also asks for: country/i.test(r.note), r.note)

// 9. Existing account, reset on, fake Gmail: reset the password, sign in once.
site.password = 'Old-pass1!'; site.signins.length = 0; site.forgot = 0; mailAnswer = { link: 'https://reset.test/new?t=1' }; lookups.length = 0; resets.length = 0
await page.goto('https://reset.test/')
r = await _test.siteSignIn(page, { ...baseHooks, resetToSavedPassword: true }, profile)
check('existing account: password reset to the saved one and signed in', (await page.locator('h1').innerText().catch(() => '')) === 'Application' && site.password === login.password && site.forgot === 1 &&
  /^Reset this site's password to your saved one and signed in/.test(r.note), `${r.note} | pw=${site.password === login.password}`)
check('reset: one refused try, then exactly one sign-in with the new password', site.signins.length === 2 && site.signins[1] === login.password, JSON.stringify(site.signins))
check('reset: marked for the 24-hour limit and Gmail asked once, with the site as hint', resets.join() === 'reset.test' && lookups.length === 1 && JSON.stringify(lookups[0]).includes('reset.test'), JSON.stringify(lookups))

// 10. Within 24 hours: no second reset.
lastReset = Date.now() - 3600_000
site.password = 'Other-pass2!'; site.forgot = 0; site.signins.length = 0
const pg2 = await ctx.newPage()
await pg2.goto('https://reset2.test/')
r = await _test.siteSignIn(pg2, { ...baseHooks, resetToSavedPassword: true }, profile)
check('second reset within 24h: not requested', site.forgot === 0 && /24 hours/.test(r.note), r.note)
lastReset = 0

// 11. Reset option off: says exactly what is left, does not touch Forgot password.
site.password = 'Other-pass2!'; site.forgot = 0
const pg3 = await ctx.newPage()
await pg3.goto('https://exists.test/')
r = await _test.siteSignIn(pg3, baseHooks, profile)
check('reset off: no reset, plain note', site.forgot === 0 && /already exists/.test(r.note) && /reset option/.test(r.note), r.note)

// 12. CAPTCHA on the reset page: stop before asking for mail.
site.forgot = 0; lookups.length = 0
const pg4 = await ctx.newPage()
await pg4.goto('https://robotreset.test/')
r = await _test.siteSignIn(pg4, { ...baseHooks, resetToSavedPassword: true }, profile)
check('robot check on the reset page: stops, no mail lookup, nothing submitted', site.forgot === 0 && lookups.length === 0 && /robot/i.test(r.note), r.note)

// 13. No reset email arrives.
site.forgot = 0; mailAnswer = null; lookups.length = 0
const pg5 = await ctx.newPage()
await pg5.goto('https://nomail.test/')
r = await _test.siteSignIn(pg5, { ...baseHooks, resetToSavedPassword: true }, profile)
check('no reset email: stops with a clear note, password untouched', site.forgot === 1 && site.password === 'Other-pass2!' && /no reset email arrived/.test(r.note), r.note)

// 14. Gmail not connected: no reset.
site.forgot = 0
const pg6 = await ctx.newPage()
await pg6.goto('https://reset3.test/')
r = await _test.siteSignIn(pg6, { ...baseHooks, resetToSavedPassword: true, mail: { connected: () => false, findReset: async () => null } }, profile)
check('Gmail not connected: no reset requested', site.forgot === 0 && /Gmail/.test(r.note), r.note)

// 15. SuccessFactors: sign-in refused, account created; when the session has run out later, Sign In is pressed again.
pages['https://sf.test/'] = `<h1>Sign In</h1><form onsubmit="event.preventDefault(); err.textContent = 'Invalid login'"><input name="username"><input type="password"><div id="err" class="error"></div><button type="submit">Sign In</button></form><a href="/create">Create an account</a>`
pages['https://sf.test/create'] = `<h1>Create an Account</h1><input id="fbclc_userName"><input id="fbclc_emailConf"><input type="password" id="fbclc_pwd"><input type="password" id="fbclc_pwdConf"><button id="fbclc_createAccountButton" onclick="document.body.innerHTML = '<h1>Application</h1>'">Create Account</button>`
await page.goto('https://sf.test/')
r = await _test.siteSignIn(page, baseHooks, profile)
check('SuccessFactors: refused sign-in leads to a created account', /^Created your account/.test(r.note), r.note)
const realNow = Date.now
Date.now = () => realNow() + 3 * 60_000
await page.goto('https://sf.test/')
r = await _test.siteSignIn(page, baseHooks, profile)
Date.now = realNow
check('SuccessFactors: a later job signs in again after the account was created', r.filled.includes('Pressed Sign In'), r.note)

await browser.close()
console.log(bad ? `${bad} FAILED` : 'all passed')
process.exit(bad ? 1 : 0)
