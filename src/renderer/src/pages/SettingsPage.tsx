import { useState } from 'react'
import type { AppState } from '../../../shared/api'
import type { Board, Settings, WorkdayLogin } from '../../../shared/types'
import { errText, type Toast } from '../App'
import { Section, More } from '../components/Section'
import { searchTerms, type FieldId } from '../../../shared/fields'
import { AiNotice } from '../components/SetupCard'
import type { AiStatus } from '../../../shared/api'

const BIG_TECH = ['Amazon', 'AMD', 'Apple', 'Google', 'Microsoft', 'Netflix', 'NVIDIA', 'Intel', 'Qualcomm', 'OpenAI', 'Anthropic', 'SpaceX']
// Sites that forbid or block automated readers. The app links to their own search instead.
// The search is built from the person's field ("mechanical intern" for mechanical, "finance intern" for finance).
export const blockedLinks = (field: FieldId | ''): [string, string][] => {
  const q = encodeURIComponent(field ? searchTerms(field, '').workday[0] : 'intern')
  return [
    ['Tesla', `https://www.tesla.com/careers/search/?query=${q}&site=US`]
  ]
}

/** What the last "Get jobs" run found at each company: proof a company was searched even when nothing matched. */
function Coverage({ state }: { state: AppState }) {
  const field = state.profile.field
  const cov = state.coverage
  if (!cov.length) return <p className="muted small" style={{ marginTop: 10 }}>Press Get jobs once to see what each company returned.</p>
  const row = (c: (typeof cov)[number]) => (
    <tr key={c.company}><td>{c.company}</td><td className="num">{c.error ? '–' : c.skipped ? `${(c.lastRead || 0).toLocaleString()}*` : c.read.toLocaleString()}</td><td className="num">{c.error ? '–' : c.interns}</td><td className="num"><b>{c.matched}</b></td>
      <td className="muted small">{c.error ? `Could not be read: ${c.error}` : c.skipped ? `* Not re-read this time (${c.skipped}); the count and postings are from its last read` : c.matched ? '' : c.interns ? `Internships posted, but none are ${field === 'mechanical' ? 'mechanical-related' : 'in your field'} undergrad roles in the USA or Canada` : 'No internships posted for these searches right now'}</td></tr>
  )
  const head = <thead><tr><th>Company</th><th>Postings read</th><th>Internships</th><th>In your list</th><th /></tr></thead>
  const big = BIG_TECH.map(n => cov.find(c => c.company === n)).filter((c): c is (typeof cov)[number] => !!c)
  const rest = cov.filter(c => !BIG_TECH.includes(c.company)).sort((a, b) => b.matched - a.matched || a.company.localeCompare(b.company))
  return (
    <div style={{ marginTop: 14 }}>
      <h3>Big tech in the last search</h3>
      <table>{head}<tbody>
        {big.map(row)}
        {blockedLinks(field).map(([name, url]) => <tr key={name}><td>{name}</td><td>–</td><td>–</td><td>–</td>
          <td className="small">Its site does not allow automated reading. <a onClick={() => window.api.openExternal(url)}>Open {name}'s internship search</a>, then use Add a job by link.</td></tr>)}
      </tbody></table>
      <details style={{ marginTop: 10 }}><summary className="small" style={{ cursor: 'pointer' }}>All {rest.length} other companies</summary><table>{head}<tbody>{rest.map(row)}</tbody></table></details>
    </div>
  )
}

export function SettingsPage({ aiInfo, state, reload, notify }: { aiInfo: AiStatus | null; state: AppState; reload: () => Promise<void>; notify: Toast }) {
  const [s, setS] = useState<Settings>(state.settings)
  const [nb, setNb] = useState<Board>({ company: '', ats: 'greenhouse', id: '', big: false })
  const [busy, setBusy] = useState(false)
  const codex = s.aiProvider === 'codex'
  const [confirmReset, setConfirmReset] = useState(false)
  const resetTokens = async (): Promise<void> => { setConfirmReset(false); await window.api.resetUsage(); await reload(); notify('Token count reset to zero.') }
  const save = async (next: Settings, msg = 'Settings saved.'): Promise<void> => { setS(next); await window.api.saveSettings(next); await reload(); notify(msg) }
  const addBoard = (): void => {
    if (!nb.company.trim() || !nb.id.trim()) return notify('Enter the company name and its board id.', true)
    save({ ...s, customBoards: [...s.customBoards, { ...nb, company: nb.company.trim(), id: nb.id.trim() }] }, `${nb.company} added. It is read on the next refresh.`)
    setNb({ company: '', ats: 'greenhouse', id: '', big: false })
  }
  const rescore = async (): Promise<void> => {
    setBusy(true)
    try { const n = await window.api.rescore(); await reload(); notify(`Rescored ${n} jobs.`) } catch (e) { notify(errText(e), true) } finally { setBusy(false) }
  }
  const [wd, setWd] = useState<WorkdayLogin>(state.workday)
  const [wdEmail, setWdEmail] = useState(state.workday.email)
  const [wdPass, setWdPass] = useState('')
  const saveWd = async (): Promise<void> => {
    try { const r = await window.api.setWorkdayLogin(wdEmail, wdPass); setWd(r); setWdPass(''); await reload(); notify('Workday login saved. The password is in your Mac Keychain.') } catch (e) { notify(errText(e), true) }
  }
  const clearWd = async (): Promise<void> => { const r = await window.api.clearWorkdayLogin(); setWd(r); setWdEmail(''); setWdPass(''); await reload(); notify('Workday login removed from this app and from the Keychain.') }
  const curated = state.boards.length - s.customBoards.length
  const [gm, setGm] = useState(state.gmail.email)
  const [gmId, setGmId] = useState(s.gmailClientId || '')
  const [gmSecret, setGmSecret] = useState(s.gmailClientSecret || '')
  const [gmBusy, setGmBusy] = useState(false)
  const connectGm = async (): Promise<void> => {
    setGmBusy(true)
    try { const r = await window.api.connectGmail(gmId, gmSecret); setGm(r.email); await reload(); notify(`Gmail connected read-only: ${r.email}.`) } catch (e) { notify(errText(e), true) } finally { setGmBusy(false) }
  }
  const disconnectGm = async (): Promise<void> => { await window.api.disconnectGmail(); setGm(''); await reload(); notify('Gmail disconnected, and the access was revoked at Google.') }

  return (
    <div className="page narrow">
      <div className="head"><div><h1>Settings</h1></div></div>

      <Section title="AI" hint="Which AI does the work, and how heavy a model to use for each job.">
        <label className="f" style={{ marginBottom: 10 }}><span>AI that does the work</span>
          <select style={{ width: '100%' }} value={s.aiProvider || 'claude'} onChange={e => save({ ...s, aiProvider: e.target.value as Settings['aiProvider'] }, e.target.value === 'codex' ? 'Using Codex (your ChatGPT plan) from now on.' : 'Using Claude from now on.')}>
            <option value="claude">Claude (Claude Code sign-in, your Claude plan)</option>
            <option value="codex">ChatGPT (Codex sign-in, your ChatGPT plan)</option>
          </select></label>
        {aiInfo && <p className="muted small" style={{ marginBottom: 10 }}>Found on this Mac: Claude Code {aiInfo.claude ? 'yes' : 'no'}, Codex {aiInfo.codex ? 'yes' : 'no'}.</p>}
        <AiNotice info={aiInfo} />
        <div className="grid2">
          <label className="f"><span>Model for scoring jobs</span>
            <select style={{ width: '100%' }} value={s.scoreModel} onChange={e => save({ ...s, scoreModel: e.target.value })}><option value="haiku">{codex ? 'GPT Luna' : 'Haiku'} (lightest on your plan)</option><option value="sonnet">{codex ? 'GPT Sol' : 'Sonnet'}</option><option value="opus">{codex ? 'GPT Astra' : 'Opus'}</option></select></label>
          <label className="f"><span>Model for resumes and answers</span>
            <select style={{ width: '100%' }} value={s.writeModel} onChange={e => save({ ...s, writeModel: e.target.value })}><option value="haiku">{codex ? 'GPT Luna' : 'Haiku'}</option><option value="sonnet">{codex ? 'GPT Sol' : 'Sonnet'} (recommended)</option><option value="opus">{codex ? 'GPT Astra' : 'Opus'} (heaviest on your plan)</option></select></label>
        </div>
        <div className="rowx" style={{ marginTop: 12 }}>
          <button className="btn" onClick={rescore} disabled={busy}>{busy && <span className="spin" />}Score all jobs again</button>
          <span className="muted small">Clears every score and scores again. Use after you change your resume.</span>
        </div>
        <div className="rowx" style={{ marginTop: 12 }}>
          <span className="muted small">{(state.usage.input + state.usage.output).toLocaleString()} tokens used, {state.usage.calls.toLocaleString()} calls so far.</span>
          {!confirmReset
            ? <button className="btn ghost sm" onClick={() => setConfirmReset(true)}>Reset token count</button>
            : <><button className="btn primary sm" onClick={resetTokens}>Yes, reset to zero</button><button className="btn ghost sm" onClick={() => setConfirmReset(false)}>Cancel</button></>}
        </div>
        <More summary="How the AI is used">
          <p className="muted" style={{ marginBottom: 10 }}>{codex
            ? 'The app uses the Codex sign-in on this Mac, so usage counts against your ChatGPT plan. Codex runs with every tool switched off: it only reads and answers.'
            : 'The app uses the Claude Code sign-in on this Mac, so usage counts against your Claude plan.'} There is no API key and no extra bill. Model choices are matched between the two: light, balanced, strongest.{codex ? ' Codex uses the newest version of each (e.g. GPT-6.2-Sol) that your Codex install supports, falling back to the one before (GPT-6.1-Sol).' : ''}</p>
          <p className="muted">The tokens-used counter at the bottom left adds up every AI call since it was last reset. Resetting only sets the counter back to zero; it does not change your plan's limits.</p>
        </More>
      </Section>

      <Section title="Connections" hint="Gmail (Workday verification emails, LinkedIn job alerts and rejection checks) and the login the app uses on job sites.">
        <h3>Gmail</h3>
        <div className="rowx" style={{ marginTop: 6 }}>
          {!gm && <button className="btn primary" onClick={connectGm} disabled={gmBusy || !gmId.trim() || !gmSecret.trim()}>{gmBusy && <span className="spin" />}{gmBusy ? 'Finish in your browser…' : 'Connect Gmail'}</button>}
          {gm && <button className="btn" onClick={disconnectGm}>Disconnect</button>}
          <span className={'pill' + (gm ? ' good' : '')}>{gm ? `Connected read-only: ${gm}` : 'Not connected'}</span>
        </div>
        {!gm && <div className="grid2" style={{ marginTop: 12 }}>
          <label className="f"><span>OAuth client ID</span><input autoComplete="off" value={gmId} placeholder="….apps.googleusercontent.com" onChange={e => setGmId(e.target.value)} /></label>
          <label className="f"><span>OAuth client secret</span><input type="password" autoComplete="off" value={gmSecret} onChange={e => setGmSecret(e.target.value)} /></label>
        </div>}
        <label className="check small" style={{ marginTop: 12, alignItems: 'flex-start' }}>
          <input type="checkbox" style={{ marginTop: 3 }} checked={s.useLinkedInAlerts !== false} onChange={e => save({ ...s, useLinkedInAlerts: e.target.checked })} />
          <span><b>LinkedIn job alerts (needs Gmail).</b> Reads the job-alert emails LinkedIn sends you. LinkedIn itself is never opened.</span>
        </label>
        <More summary="About Gmail and LinkedIn alerts">
          <p className="muted" style={{ marginBottom: 10 }}>Job sites often email a code or a link before you can sign in. With Gmail connected, auto-apply reads that email and finishes the step itself instead of stopping.</p>
          <ul className="plain small muted" style={{ marginBottom: 12 }}>
            <li><b>Read-only.</b> Google grants only the <code>gmail.readonly</code> permission: the app can never send, change or delete mail.</li>
            <li><b>Narrow use.</b> It only looks at mail that arrived after the application started, from a job site, about verifying. Nothing is sent to the AI.</li>
            <li><b>Your own Google client.</b> Create a free OAuth client (Desktop app) in Google Cloud and paste its ID and secret here. Steps are in REMOTE_AUTOMATION.md in the app folder. The sign-in token is kept in your Mac Keychain.</li>
          </ul>
          <p className="muted small">LinkedIn alerts: a job also found on the company's careers site uses that copy; the rest link to LinkedIn for you to apply there. To get more: on LinkedIn, search e.g. "{state.profile.field === 'mechanical' ? 'mechanical engineering intern' : state.profile.field ? searchTerms(state.profile.field, '').jobbank[0] : 'engineering intern'}", set a place, and turn on the job alert (daily, by email).</p>
        </More>

        <h3 style={{ marginTop: 20 }}>Job site login</h3>
        <div className="grid2" style={{ marginTop: 6 }}>
          <label className="f"><span>Email</span><input type="email" autoComplete="off" value={wdEmail} onChange={e => setWdEmail(e.target.value)} /></label>
          <label className="f"><span>{wd.hasPassword ? 'New password (leave empty to keep the saved one)' : 'Password'}</span>
            <input type="password" autoComplete="new-password" value={wdPass} placeholder={wd.hasPassword ? 'Saved in Keychain' : 'At least 8 characters, with a capital, a digit and a symbol'} onChange={e => setWdPass(e.target.value)} /></label>
        </div>
        <div className="rowx" style={{ marginTop: 12 }}>
          <button className="btn primary" onClick={saveWd} disabled={!wdEmail.trim() || !wdPass}>Save to Keychain</button>
          {wd.hasPassword && <button className="btn" onClick={clearWd}>Remove login</button>}
          <span className={'pill' + (wd.hasPassword ? ' good' : '')}>{wd.hasPassword ? `Saved for ${wd.email}` : 'No login saved'}</span>
        </div>
        <More summary="How the login is used">
          <p className="muted" style={{ marginBottom: 10 }}>Most employers make you create an account before applying (Workday, SuccessFactors and others). Store one email and password here and the app uses them on every job site it opens for an application.</p>
          <ul className="plain small muted">
            <li><b>Stored once.</b> The password is kept in your Mac Keychain, not in the app's database, and is never shown again or sent to the AI.</li>
            <li><b>Sign-in pages.</b> On any job site's sign-in form the app types the email and password and presses Sign In, once. If the site rejects it, the app stops trying there so the account cannot get locked.</li>
            <li><b>New accounts.</b> On a create-account form it fills the email, password, confirm-password and your name. With "Create job-site accounts for me" on (see Auto-apply) it also ticks the required agreements and presses Create on any site; otherwise you press the button.</li>
            <li><b>Where it is typed.</b> Only on a secure (https) page reached from a job you chose to pre-fill.</li>
            <li><b>Then the form.</b> Once you are in, it fills each application page as it appears. Pre-fill never submits: Submit is yours. Auto-apply does press Submit, but only after you confirm it on the Jobs page.</li>
          </ul>
        </More>
      </Section>

      <Section title="Auto-apply" hint="What the app may do for you while filling an application. Pre-fill never presses Submit; Auto-apply does, after you confirm it.">
        <label className="check small" style={{ alignItems: 'flex-start' }}>
          <input type="checkbox" style={{ marginTop: 3 }} checked={s.workdayAutoCreate} onChange={e => save({ ...s, workdayAutoCreate: e.target.checked }, e.target.checked ? 'The app will press Create Account for you.' : 'You press Create Account yourself.')} />
          <span><b>Create job-site accounts for me (all sites).</b> On a create-account form (Workday, Taleo, Oracle, SuccessFactors, iCIMS, Phenom, Avature and others) the app fills your saved email and password and your name, ticks only the agreements the site requires (never newsletters, job alerts or marketing), and presses Create. This accepts that employer's terms on your behalf. Robot checks and unsecure pages are always left to you.</span>
        </label>
        <label className="check small" style={{ marginTop: 10, alignItems: 'flex-start' }}>
          <input type="checkbox" style={{ marginTop: 3 }} checked={s.resetToSavedPassword !== false} onChange={e => save({ ...s, resetToSavedPassword: e.target.checked }, e.target.checked ? 'If a site refuses the saved password, the app may reset it (once per site per day).' : 'The app never resets a site\'s password.')} />
          <span>If an account already exists and the saved password is refused, reset that site's password to my saved one using the reset email in Gmail. Needs Gmail connected. At most one reset per site per day; never on a robot check.</span>
        </label>
        <label className="check small" style={{ marginTop: 10, alignItems: 'flex-start' }}>
          <input type="checkbox" style={{ marginTop: 3 }} checked={s.workdayAutoContinue !== false} onChange={e => save({ ...s, workdayAutoContinue: e.target.checked }, e.target.checked ? 'The app will press Save and Continue between pages.' : 'You press Save and Continue yourself.')} />
          <span>Press <b>Save and Continue</b> for me after each page is filled. It holds back when a required field is still empty, and in Pre-fill it stops at the Review page: <b>Submit</b> is yours. (Auto-apply presses Submit itself, after you confirm.)</span>
        </label>
        <label className="rowx small" style={{ marginTop: 10, alignItems: 'center', flexWrap: 'nowrap' }}>
          <span>Auto-apply's Chrome:</span>
          <select style={{ width: 'auto' }} value={s.autoApplyWindow || 'hidden'} onChange={e => save({ ...s, autoApplyWindow: e.target.value as Settings['autoApplyWindow'] }, e.target.value === 'hidden' ? 'Auto-apply runs with no window at all.' : 'Auto-apply uses a minimized Chrome window.')}>
            <option value="hidden">Hidden: no window or tab at all</option>
            <option value="minimized">Minimized window (in the Dock)</option>
          </select>
        </label>
      </Section>

      <Section title="Job sources" hint={`${curated} company boards and Job Bank Canada are built in. Add more here.`}>
        <label className="check small" style={{ alignItems: 'flex-start' }}>
          <input type="checkbox" style={{ marginTop: 3 }} checked={s.useSimplify !== false} onChange={e => save({ ...s, useSimplify: e.target.checked })} />
          <span><b>SimplifyJobs internship list.</b> A public, community-kept list of thousands of internships, linked straight to each company's own careers page (most of what shows up on LinkedIn). Well-known employers it reveals are added to the boards above automatically.</span>
        </label>
        <label className="check small" style={{ alignItems: 'flex-start', marginTop: 10 }}>
          <input type="checkbox" style={{ marginTop: 3 }} checked={s.useCanadaLists !== false} onChange={e => save({ ...s, useCanadaLists: e.target.checked })} />
          <span><b>Canadian internship lists on GitHub.</b> Three community-kept lists of Canadian internships and co-ops (Canadian-Internships-2027, frogg-canadian-internships and Canadian-Tech-Internships-2027), linked to each employer's own careers site. Postings already found elsewhere are not repeated.</span>
        </label>
        <label className="check small" style={{ alignItems: 'flex-start', marginTop: 10 }}>
          <input type="checkbox" style={{ marginTop: 3 }} checked={!!s.hideCanada} onChange={e => save({ ...s, hideCanada: e.target.checked }, e.target.checked ? 'Jobs in Canada will be left out from the next Get jobs.' : 'Jobs in Canada will be included again.')} />
          <span><b>Hide jobs in Canada.</b> Leaves out every job in Ontario and the rest of Canada, so only the USA and UK are searched and shown. Takes effect on the next Get jobs.</span>
        </label>
        <More summary="What is searched">
          <p className="muted">{curated} company job boards are built in, plus Job Bank Canada for Ontario. They include Amazon, AMD, Apple, Meta, IBM, Google, Microsoft, Netflix, NVIDIA, OpenAI, Anthropic, SpaceX and Y Combinator-backed hardware companies. Household names such as SpaceX, Apple, NVIDIA and Boeing are searched across the USA and Canada. Other large employers and startups are kept in Canada, and in the USA only for California, Texas, Florida and New York City. Small companies are kept only for Ontario jobs. Tesla blocks automated readers, so add its postings with Add a job by link. AMD's careers site is not reachable from some networks and may show an error in the company list.</p>
        </More>

        <h3 style={{ marginTop: 16 }}>Add a company</h3>
        <p className="muted small" style={{ marginBottom: 8 }}>Works for companies whose careers page runs on Greenhouse, Lever or Ashby. The board id is the company part of the careers link, e.g. <b>boards.greenhouse.io/<u>acme</u></b> or <b>jobs.lever.co/<u>acme</u></b>.</p>
        <div className="rowx">
          <input style={{ width: 170 }} placeholder="Company name" value={nb.company} onChange={e => setNb({ ...nb, company: e.target.value })} />
          <select value={nb.ats} onChange={e => setNb({ ...nb, ats: e.target.value as Board['ats'] })}><option value="greenhouse">Greenhouse</option><option value="lever">Lever</option><option value="ashby">Ashby</option></select>
          <input style={{ width: 130 }} placeholder="Board id" value={nb.id} onChange={e => setNb({ ...nb, id: e.target.value })} />
          <label className="check small"><input type="checkbox" checked={nb.big} onChange={e => setNb({ ...nb, big: e.target.checked })} />Large employer</label>
          <button className="btn" onClick={addBoard}>Add</button>
        </div>
        {s.customBoards.length > 0 && <table style={{ marginTop: 12 }}><tbody>
          {s.customBoards.map((b, i) => (
            <tr key={i}><td>{b.company}</td><td className="muted">{b.ats} / {b.id}</td><td className="muted">{b.big ? 'USA and Canada' : 'Ontario only'}</td>
              <td style={{ textAlign: 'right' }}><button className="btn ghost sm" onClick={() => save({ ...s, customBoards: s.customBoards.filter((_, n) => n !== i) }, 'Removed.')}>Remove</button></td></tr>
          ))}</tbody></table>}

        <More summary="Optional: Adzuna for wider Ontario coverage">
          <p className="muted" style={{ marginBottom: 10 }}>Adds a wider search of Ontario listings from smaller companies. It needs a free app id and key from developer.adzuna.com. Leave blank to skip it.</p>
          <div className="grid2">
            <label className="f"><span>App id</span><input value={s.adzunaAppId} onChange={e => setS({ ...s, adzunaAppId: e.target.value })} onBlur={() => save(s)} /></label>
            <label className="f"><span>App key</span><input value={s.adzunaAppKey} onChange={e => setS({ ...s, adzunaAppKey: e.target.value })} onBlur={() => save(s)} /></label>
          </div>
        </More>
        <More summary="Coverage of company boards">
          <Coverage state={state} />
        </More>
      </Section>
    </div>
  )
}
