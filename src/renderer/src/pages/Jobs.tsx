import { ai } from '../ai'
import { isBigTech } from '../../../shared/bigtech'
import { AnswerQuestions } from '../components/AnswerQuestions'
import { GuessNotes } from '../components/GuessNotes'
import { useEffect, useMemo, useState, useRef } from 'react'
import { diffWordsWithSpace } from 'diff'
import type { AiStatus, AppState } from '../../../shared/api'
import type { AutoApplyResult, Job, JobStatus, PrefillResult, Resume, Tailored } from '../../../shared/types'
import { resumeToText } from '../../../shared/types'
import { FLAG_TAG_LABEL, flagTag } from '../../../shared/flags'
import { ResumeEditor } from '../components/ResumeEditor'
import { errText, type PageId, type Toast } from '../App'
import { STATUS_LABEL } from '../labels'
import { Menu, MenuItem } from '../components/Menu'
import { More } from '../components/Section'
import type { FieldId } from '../../../shared/fields'
import { blockedLinks } from './SettingsPage'

import { SetupCard, setupMissing, SETUP_REASON, NO_AI_HELP } from '../components/SetupCard'
const SITE_LABEL: Record<string, string> = { workday: 'Workday', successfactors: 'SuccessFactors', greenhouse: 'Greenhouse', lever: 'Lever', ashby: 'Ashby', linkedin: 'LinkedIn alert', meta: 'Meta careers', ibm: 'IBM careers', email: 'Job alert emails' }
const siteOf = (j: Job): string => (SITE_LABEL[j.source] ? j.source : 'other')
const REGION_LABEL: Record<string, string> = { ontario: 'Ontario', canada: 'Canada', usa: 'USA', uk: 'UK', other: 'Other' }
const scoreClass = (s: number | null): string => (s == null ? '' : s >= 75 ? ' hi' : s >= 50 ? ' mid' : ' lo')

// "Ignore scores" is a per-computer view preference, remembered between launches.
const NO_SCORES_KEY = 'jobs.ignoreScores'
const readNoScores = (): boolean => { try { return localStorage.getItem(NO_SCORES_KEY) === '1' } catch { return false } }
const writeNoScores = (on: boolean): void => { try { localStorage.setItem(NO_SCORES_KEY, on ? '1' : '0') } catch { /* not stored */ } }
// "Hide flagged" (jobs auto-apply flagged stay out of the list) is remembered the same way.
const HIDE_FLAGGED_KEY = 'jobs.hideFlagged'
const readHideFlagged = (): boolean => { try { return localStorage.getItem(HIDE_FLAGGED_KEY) === '1' } catch { return false } }
const writeHideFlagged = (on: boolean): void => { try { localStorage.setItem(HIDE_FLAGGED_KEY, on ? '1' : '0') } catch { /* not stored */ } }
/** Newest first: the posting date when the source gives one, otherwise when the app found it. */
const newest = (a: Job, b: Job): number => (b.postedAt || b.fetchedAt || '').localeCompare(a.postedAt || a.fetchedAt || '')

interface Props { aiInfo: AiStatus | null; state: AppState; jobs: Job[]; selected: string | null; setSelected: (id: string | null) => void; reload: () => Promise<void>; notify: Toast; busy: boolean; go: (p: PageId) => void }

export function JobsPage({ aiInfo, state, jobs, selected, setSelected, reload, notify, busy, go }: Props) {
  const needsSetup = setupMissing(state.profile)
  const noAi = !!aiInfo && !aiInfo.claude && !aiInfo.codex
  const [q, setQ] = useState('')
  const [region, setRegion] = useState('all')
  const [site, setSite] = useState('all')
  const [show, setShow] = useState<'open' | 'new' | 'saved' | 'applied' | 'hidden' | 'flagged'>('open')
  const [auto, setAuto] = useState<Record<string, AutoApplyResult>>(state.autoApply || {})
  const [confirmAuto, setConfirmAuto] = useState(false)
  useEffect(() => { setAuto(state.autoApply || {}) }, [state.autoApply])
  useEffect(() => window.api.onAutoApply(r => setAuto(a => ({ ...a, [r.jobId]: r }))), [])
  const [minScore, setMinScore] = useState(0)
  const [bigTech, setBigTech] = useState(false)
  const [noScores, setNoScoresState] = useState(readNoScores)
  const setNoScores = (on: boolean): void => { setNoScoresState(on); writeNoScores(on) }
  const [hideFlagged, setHideFlaggedState] = useState(readHideFlagged)
  const setHideFlagged = (on: boolean): void => { setHideFlaggedState(on); writeHideFlagged(on) }
  const [adding, setAdding] = useState(false)
  const [summary, setSummary] = useState<string | null>(null)
  const [errors, setErrors] = useState<string[]>([])

  const visible = useMemo(() => jobs.filter(j => {
    if (show === 'flagged') { if (auto[j.id]?.outcome !== 'flagged' && auto[j.id]?.outcome !== 'dryrun') return false }
    else if (show === 'hidden') { if (j.status !== 'hidden') return false }
    else if (j.status === 'hidden') return false
    else if (hideFlagged && (auto[j.id]?.outcome === 'flagged' || auto[j.id]?.outcome === 'dryrun')) return false
    else if (show === 'applied') { if (!['applied', 'interview', 'offer', 'rejected'].includes(j.status)) return false }
    else if (show === 'new' && j.status !== 'new') return false
    else if (show === 'saved' && j.status === 'new') return false
    else if (show === 'open' && ['applied', 'interview', 'offer', 'rejected'].includes(j.status)) return false
    if (region !== 'all' && j.region !== region) return false
    if (state.settings.hideCanada && (j.region === 'ontario' || j.region === 'canada')) return false   // Settings: Hide jobs in Canada
    if (site !== 'all' && siteOf(j) !== site) return false
    if (bigTech && !isBigTech(j.company)) return false
    if (!noScores && minScore && (j.score ?? 0) < minScore) return false
    if (q && !`${j.title} ${j.company} ${j.location}`.toLowerCase().includes(q.toLowerCase())) return false
    return true
  }).sort(noScores ? newest : () => 0), [jobs, q, region, site, show, minScore, noScores, hideFlagged, auto, bigTech, state.settings.hideCanada])
  const current = jobs.find(j => j.id === selected) || null
  const filtered = !!q || show !== 'open' || region !== 'all' || site !== 'all' || minScore !== 0 || bigTech
  // Auto-apply takes every job under the current filters that has not been applied to, hidden, or flagged.
  const autoTargets = visible.filter(j => !['applied', 'interview', 'offer', 'rejected', 'hidden'].includes(j.status) && !auto[j.id] && j.source !== 'email')
  const runAuto = async (): Promise<void> => {
    setConfirmAuto(false); setSummary(null)
    try {
      const r = await window.api.autoApply(autoTargets.map(j => j.id))
      await reload()
      setSummary(`Auto-apply finished. Applied to ${r.applied}. Needs you: ${r.flagged}${r.flagged ? ' (choose "Needs you" in the status filter to see them)' : ''}.${r.left ? ` ${r.left} not started (stopped).` : ''}`)
    } catch (e) { await reload(); notify(errText(e), true) }
  }

  const refresh = async (recheckRejected = false): Promise<void> => {
    setSummary(null); setErrors([])
    try {
      const r = await window.api.refresh(recheckRejected)
      await reload()
      setSummary(`Checked ${r.fetched.toLocaleString()} postings. ${r.passed} matched your rules and ${r.added} ${r.added === 1 ? 'is' : 'are'} new.${r.removed ? ` ${r.removed} older ${r.removed === 1 ? 'job was' : 'jobs were'} removed because ${r.removed === 1 ? 'it no longer fits' : 'they no longer fit'} your rules (location, U.S. persons only, or term length).` : ''}${r.closed ? ` ${r.closed} closed ${r.closed === 1 ? 'posting was' : 'postings were'} hidden.` : ''} Nothing was sent to ${ai()}: choose Score jobs (under More) when you want match scores.`)
      setErrors(r.errors)
    } catch (e) { notify(errText(e), true) }
  }

  const unscored = jobs.filter(j => j.score == null && j.status !== 'hidden').length
  const score = async (): Promise<void> => {
    setSummary(null)
    try { const n = await window.api.score(); await reload(); setSummary(`${ai()} scored ${n} ${n === 1 ? 'job' : 'jobs'}.`) } catch (e) { await reload(); notify(errText(e), true) }
  }
  const quick = async (e: { stopPropagation(): void }, j: Job, status: JobStatus): Promise<void> => {
    e.stopPropagation()
    await window.api.updateJob(j.id, { status })
    if (selected === j.id && (status === 'hidden' || status === 'applied')) setSelected(null)
    await reload()
    notify(status === 'hidden' ? `Removed "${j.title}". Find it under Hidden to bring it back.` : status === 'applied' ? `Marked "${j.title}" as applied. It is now under Applications.` : 'Moved back to your list.')
  }

  return (
    <>
      <div style={{ padding: '4px 20px 0 20px' }}>
        <div className="head" style={{ marginBottom: 8 }}>
          <div><h1>Jobs</h1><p className="muted small">{state.lastRefresh ? `Last refreshed ${new Date(state.lastRefresh).toLocaleString()}` : 'Not refreshed yet'}</p></div>
          <div className="rowx">
            <button className="btn primary" onClick={() => refresh()} disabled={busy || needsSetup} title={needsSetup ? SETUP_REASON : undefined}>{busy && <span className="spin" />}{busy ? 'Working…' : 'Get jobs'}</button>
            <Menu label="More">
              <MenuItem onClick={() => setAdding(a => !a)}>Add a job by link</MenuItem>
              {!noScores && <MenuItem onClick={score} disabled={busy || needsSetup || noAi || !unscored || !state.hasResume} title={needsSetup ? SETUP_REASON : noAi ? NO_AI_HELP : state.hasResume ? `About ${Math.ceil(unscored / 15)} ${ai()} calls` : 'Add your resume first'}>
                {unscored ? `Score jobs (${unscored} unscored)` : 'Score jobs (all scored)'}</MenuItem>}
              <MenuItem onClick={() => refresh(true)} disabled={busy || needsSetup} title={needsSetup ? SETUP_REASON : "Gets jobs and also re-reads postings turned down in the last two weeks, against your current profile and rules. Slower than Get jobs."}>Re-check turned-down jobs</MenuItem>
              <MenuItem onClick={() => setConfirmAuto(true)} disabled={busy || needsSetup || noAi || !autoTargets.length || !state.hasResume} title={needsSetup ? SETUP_REASON : noAi ? NO_AI_HELP : 'Tailors, fills and submits every job under the current filters'}>Auto-apply to {autoTargets.length} {autoTargets.length === 1 ? 'job' : 'jobs'}…</MenuItem>
            </Menu>
          </div>
        </div>
        {needsSetup && <SetupCard state={state} aiInfo={aiInfo} reload={reload} notify={notify} />}
        {!needsSetup && noAi && <div className="banner warn"><span>{NO_AI_HELP}</span></div>}
        {!state.hasResume && !noScores && <div className="banner info"><span>Add your resume so {ai()} can score how well each job fits you.</span><button className="btn sm" onClick={() => go('resume')}>Add resume</button></div>}
        {summary && <div className="banner good"><span>{summary}</span><button className="btn ghost sm" onClick={() => setSummary(null)}>Dismiss</button></div>}
        {errors.length > 0 && <div className="banner warn"><details><summary>{errors.length} {errors.length === 1 ? 'source' : 'sources'} could not be read this time</summary><ul className="plain small">{errors.map((e, i) => <li key={i}>{e}</li>)}</ul></details><button className="btn ghost sm" onClick={() => setErrors([])}>Dismiss</button></div>}
        {confirmAuto && (
          <div className="dialog-back" role="presentation" onClick={() => setConfirmAuto(false)}>
            <div className="dialog" role="dialog" aria-modal="true" aria-labelledby="auto-title" onClick={e => e.stopPropagation()}>
              <h2 id="auto-title">Auto-apply to {autoTargets.length} {autoTargets.length === 1 ? 'job' : 'jobs'}?</h2>
              <p>For each job under your current filters, the app tailors your resume, fills the application and <b>presses Submit</b>. This cannot be undone.</p>
              <ul className="plain small">{autoTargets.slice(0, 6).map(j => <li key={j.id}>{j.company}: {j.title}</li>)}{autoTargets.length > 6 && <li className="muted">and {autoTargets.length - 6} more</li>}</ul>
              <p className="small muted">About 3 to 6 {ai()} calls per job. A job that stalls (over 8 minutes, robot check, email verification, error or a question it cannot answer) is skipped and marked Needs you. Stop everything (bottom left) ends the run.</p>
              <div className="rowx" style={{ justifyContent: 'flex-end', marginTop: 12 }}>
                <button className="btn" onClick={() => setConfirmAuto(false)} autoFocus>Cancel</button>
                <button className="btn primary" onClick={runAuto}>Start and submit</button>
              </div>
            </div>
          </div>
        )}
        {adding && <AddJob field={state.profile.field} notify={notify} done={async id => { setAdding(false); await reload(); if (id) setSelected(id) }} />}
      </div>
      <div className="split">
        <div className="list">
          <div className="filters">
            <input placeholder="Search title, company, place" value={q} onChange={e => setQ(e.target.value)} />
            <select value={show} onChange={e => setShow(e.target.value as typeof show)}><option value="open">Not applied yet</option><option value="new">New only</option><option value="saved">Tailored or saved</option><option value="applied">Applied</option><option value="flagged">Needs you</option><option value="hidden">Hidden (not interested)</option></select>
            <select value={region} onChange={e => setRegion(e.target.value)}><option value="all">Everywhere</option><option value="ontario">Ontario</option><option value="canada">Rest of Canada</option><option value="usa">USA</option><option value="uk">UK</option><option value="other">Europe / other</option></select>
            <select value={site} onChange={e => setSite(e.target.value)} title="The job site the application is on">
              <option value="all">Any site</option>
              {[...Object.keys(SITE_LABEL), 'other'].filter(k => jobs.some(j => siteOf(j) === k)).map(k => <option key={k} value={k}>{SITE_LABEL[k] || 'Other sites'}</option>)}
            </select>
            {!noScores && <select value={minScore} onChange={e => setMinScore(Number(e.target.value))}><option value={0}>Any match</option><option value={50}>50+</option><option value={75}>75+</option></select>}
            <Menu label="View">
              <label className="check small" style={{ padding: '6px 10px' }} title="Only Apple, Google, Amazon, Microsoft, Meta, NVIDIA, Tesla, SpaceX and other large tech companies"><input type="checkbox" checked={bigTech} onChange={e => setBigTech(e.target.checked)} />Big tech</label>
              <label className="check small" style={{ padding: '6px 10px' }} title={`Hides ${ai()}'s scores and lists the newest jobs first`}><input type="checkbox" checked={noScores} onChange={e => setNoScores(e.target.checked)} />Ignore scores</label>
              {show !== 'flagged' && <label className="check small" style={{ padding: '6px 10px' }} title="Leaves jobs that need you out of this list. They are still under Needs you."><input type="checkbox" checked={hideFlagged} onChange={e => setHideFlagged(e.target.checked)} />Hide jobs that need you</label>}
            </Menu>
            {filtered && <button className="btn ghost sm" onClick={() => { setQ(''); setShow('open'); setRegion('all'); setSite('all'); setMinScore(0); setBigTech(false) }} title="Back to every job you have not applied to">Clear filters</button>}
          </div>
          {visible.length === 0 && <div className="empty"><h2>{jobs.length ? 'No jobs match these filters' : 'No jobs yet'}</h2><p>{jobs.length ? 'Loosen a filter above.' : 'Press Get jobs to search about ' + state.boards.length + ' company job boards. The first run takes a few minutes.'}</p></div>}
          {visible.map(j => {
            const applied = ['applied', 'interview', 'offer', 'rejected'].includes(j.status)
            return (
              <div key={j.id} role="button" tabIndex={0} className={'job' + (j.id === selected ? ' on' : '') + (noScores ? ' noscore' : '')} onClick={() => setSelected(j.id)}
                onKeyDown={e => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); setSelected(j.id) } }}>
                {!noScores && <div className={'score' + scoreClass(j.score)}>{j.score ?? '–'}</div>}
                <div><div className="t">{j.title}</div><div className="c">{j.company} · {j.location || 'Location not given'}</div>
                  <div style={{ marginTop: 4 }}><span className="pill">{REGION_LABEL[j.region]}</span>{j.status !== 'new' && <span className="pill accent">{STATUS_LABEL[j.status]}</span>}{(auto[j.id]?.outcome === 'flagged' || auto[j.id]?.outcome === 'dryrun') && <span className="pill flag" title={auto[j.id].reason}>{auto[j.id].outcome === 'flagged' && flagTag(auto[j.id]) !== 'other' ? FLAG_TAG_LABEL[flagTag(auto[j.id])] : 'Needs you: ' + auto[j.id].reason.slice(0, 40)}</span>}</div></div>
                <div className="acts">
                  {j.status === 'hidden'
                    ? <button className="icon ok" title="Bring back" aria-label={`Bring back ${j.title}`} onClick={e => quick(e, j, 'new')}>↩</button>
                    : <button className="icon" title="Not interested" aria-label={`Not interested in ${j.title}`} onClick={e => quick(e, j, 'hidden')}>✕</button>}
                  {j.status !== 'hidden' && <button className={'icon ok' + (applied ? ' done' : '')} title={applied ? 'Applied. Click to undo.' : 'I already applied'} aria-label={applied ? `Undo applied for ${j.title}` : `Mark ${j.title} as applied`}
                    onClick={e => quick(e, j, applied ? 'saved' : 'applied')}>✓</button>}
                </div>
              </div>
            )
          })}
        </div>
        <div className="detail">
          {current ? <JobDetail key={current.id} job={current} flag={auto[current.id]} clearFlag={async () => { await window.api.clearAutoApplyFlag(current.id); setAuto(a => { const n = { ...a }; delete n[current.id]; return n }) }} noScores={noScores} state={state} reload={reload} notify={notify} go={go} />
            : <div className="empty"><h2>Pick a job</h2><p>Jobs are ranked by how well they fit your resume.</p></div>}
        </div>
      </div>
    </>
  )
}

function AddJob({ field, notify, done }: { field: FieldId | ''; notify: Toast; done: (id: string | null) => void }) {
  const [url, setUrl] = useState(''); const [text, setText] = useState(''); const [busy, setBusy] = useState(false)
  const add = async (): Promise<void> => {
    setBusy(true)
    try { const j = await window.api.addJob({ url, text }); notify(`Added ${j.title} at ${j.company}.`); done(j.id) } catch (e) { notify(errText(e), true) } finally { setBusy(false) }
  }
  return (
    <div className="card" style={{ marginBottom: 14 }}>
      <h3>Add a job from anywhere</h3>
      <p className="muted small" style={{ marginBottom: 8 }}>Paste a posting link. If the site blocks the app, also paste the posting text.</p>
      <More summary="Which sites can't be read?">
        <p className="muted small" style={{ marginBottom: 8 }}>Works for LinkedIn, Indeed or a company site. Tesla does not allow apps to read its job site. Browse it yourself and paste the posting link here: {blockedLinks(field).map(([name, link], i) => <span key={name}>{i > 0 && ' · '}<a onClick={() => window.api.openExternal(link)}>{name} internships</a></span>)}</p>
      </More>
      <div className="stack" style={{ marginTop: 8 }}>
        <input placeholder="https://…" value={url} onChange={e => setUrl(e.target.value)} />
        <textarea rows={3} placeholder="Posting text (optional if the link can be read)" value={text} onChange={e => setText(e.target.value)} />
        <div className="rowx"><button className="btn primary" onClick={add} disabled={busy || (!url.trim() && !text.trim())}>{busy && <span className="spin" />}Add job</button><button className="btn ghost" onClick={() => done(null)}>Cancel</button></div>
      </div>
    </div>
  )
}

function JobDetail({ job, flag, clearFlag, noScores, state, reload, notify, go }: { job: Job; flag?: AutoApplyResult; clearFlag: () => Promise<void>; noScores: boolean; state: AppState; reload: () => Promise<void>; notify: Toast; go: (p: PageId) => void }) {
  const [tab, setTab] = useState<'posting' | 'resume' | 'apply'>('posting')
  const [tailored, setTailored] = useState<Tailored | null>(null)
  const [notes, setNotes] = useState(job.notes)
  useEffect(() => { window.api.getJob(job.id).then(r => setTailored(r?.tailored || null)) }, [job.id])
  const setStatus = async (status: JobStatus): Promise<void> => { await window.api.updateJob(job.id, { status }); await reload() }

  return (
    <div>
      <div className="rowx" style={{ justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'nowrap' }}>
        <div><h2>{job.title}</h2><p className="muted">{job.company} · {job.location || 'Location not given'}</p>
          <p style={{ marginTop: 6 }}><span className="pill">{REGION_LABEL[job.region]}</span><span className="pill">{job.source === 'manual' ? 'Added by you' : job.source === 'linkedin' ? 'LinkedIn alert' : job.source === 'simplify' ? 'SimplifyJobs' : job.source === 'ghlist' ? 'Canadian GitHub list' : job.source}</span>
            {job.postedAt && <span className="pill">Posted {new Date(job.postedAt).toLocaleDateString()}</span>}<span className="pill accent">{STATUS_LABEL[job.status]}</span></p></div>
        {!noScores && <div className={'score' + scoreClass(job.score)} style={{ width: 52, height: 52, fontSize: 16, flex: 'none' }}>{job.score ?? '–'}</div>}
      </div>
      {flag && flag.outcome !== 'applied' && (
        <div className="banner warn" style={{ marginTop: 12 }}><span><b>Needs you:</b> {flag.reason}{flag.page ? ` (on "${flag.page}")` : ''}, {new Date(flag.at).toLocaleString()}.</span>
          <span className="actions">{flag.shot && <button className="btn sm" onClick={() => window.api.showAutoApplyShot(job.id)}>Show screenshot</button>}<button className="btn ghost sm" onClick={clearFlag}>Clear flag</button></span></div>
      )}
      {flag && <GuessNotes notes={flag.notes} />}
      {flag && flag.outcome !== 'applied' && flag.questions && flag.questions.length > 0 && (
        <div className="card" style={{ marginTop: 8 }}><b>Answer once, and auto-apply reuses it everywhere</b>
          <AnswerQuestions key={flag.questions.join('|')} jobId={job.id} questions={flag.questions} onSaved={async () => { await clearFlag(); await reload(); notify('Saved. Auto-apply will use these answers from now on.') }} /></div>
      )}
      <div className="rowx" style={{ marginTop: 12 }}>
        {job.url && <button className="btn" onClick={() => window.api.openExternal(job.url)}>Open posting</button>}
        {job.status === 'new' && <button className="btn" onClick={() => setStatus('saved')}>Save</button>}
        {job.status !== 'hidden' ? <button className="btn ghost" onClick={() => setStatus('hidden')}>Hide</button> : <button className="btn ghost" onClick={() => setStatus('new')}>Unhide</button>}
      </div>
      <div className="tabs">
        <button className={tab === 'posting' ? 'on' : ''} onClick={() => setTab('posting')}>Posting</button>
        <button className={tab === 'resume' ? 'on' : ''} onClick={() => setTab('resume')}>Tailored resume{tailored?.pdfPath && <span className="pill good" style={{ marginLeft: 6, marginRight: 0 }}>Tailored</span>}</button>
        <button className={tab === 'apply' ? 'on' : ''} onClick={() => setTab('apply')}>Apply</button>
      </div>
      {tab === 'posting' && (<>
        {!noScores && job.score != null && (job.reasons.length > 0 || job.missing.length > 0) && (
          <div className="card why" style={{ marginBottom: 14 }}>
            <div><b>Why it fits</b><ul>{job.reasons.map((r, i) => <li key={i}>{r}</li>)}</ul></div>
            <div><b>Gaps</b>{job.missing.length ? <ul>{job.missing.map((r, i) => <li key={i}>{r}</li>)}</ul> : <p className="muted">None found.</p>}</div>
          </div>
        )}
        <label className="f" style={{ marginBottom: 14 }}><span>Your notes</span>
          <input value={notes} placeholder="Referral, deadline, anything to remember" onChange={e => setNotes(e.target.value)} onBlur={async () => { if (notes !== job.notes) { await window.api.updateJob(job.id, { notes }); await reload() } }} /></label>
        <div className="posting">{job.description || 'This posting has no text saved. Open the posting to read it.'}</div>
      </>)}
      {tab === 'resume' && <ResumeTab job={job} state={state} tailored={tailored} setTailored={setTailored} reload={reload} notify={notify} go={go} />}
      {tab === 'apply' && <ApplyTab needsSetup={setupMissing(state.profile)} job={job} ownPdf={state.resumePdf?.name || ''} tailored={tailored} setStatus={setStatus} notify={notify} goResume={() => setTab('resume')} />}
    </div>
  )
}

function Diff({ base, next }: { base: Resume; next: Resume }) {
  const parts = useMemo(() => diffWordsWithSpace(resumeToText(base), resumeToText(next)), [base, next])
  return <div className="diff">{parts.map((p, i) => (p.added ? <ins key={i}>{p.value}</ins> : p.removed ? <del key={i}>{p.value}</del> : <span key={i}>{p.value}</span>))}</div>
}

// Tailoring keeps running in the app when you switch tabs or jobs; this remembers which jobs are being tailored,
// so coming back shows it still writing and picks up the result.
const tailoring = new Map<string, Promise<Tailored>>()

function ResumeTab({ job, state, tailored, setTailored, reload, notify, go }: { job: Job; state: AppState; tailored: Tailored | null; setTailored: (t: Tailored) => void; reload: () => Promise<void>; notify: Toast; go: (p: PageId) => void }) {
  const [busy, setBusy] = useState<'' | 'tailor' | 'save'>('')
  const [withCover, setWithCover] = useState(true)
  const [view, setView] = useState<'diff' | 'edit'>('diff')
  const [draft, setDraft] = useState<Resume | null>(tailored?.resume || null)
  const [letter, setLetter] = useState(tailored?.coverLetter || '')
  const [version, setVersion] = useState(0)
  const [pages, setPages] = useState<number | null>(null)
  const [dirty, setDirty] = useState(false)
  useEffect(() => { if (tailored && !dirty) { setDraft(tailored.resume); setLetter(tailored.coverLetter) } }, [tailored])

  const alive = useRef(true)
  useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])
  const show = (t: Tailored): void => { setTailored(t); setDraft(t.resume); setLetter(t.coverLetter); setVersion(v => v + 1); setDirty(true); setPages(null) }
  const follow = (p: Promise<Tailored>): void => {
    setBusy('tailor')
    p.then(t => { if (alive.current) show(t) })
      .catch(e => { if (alive.current) notify(errText(e), true) })
      .finally(() => { if (alive.current) setBusy('') })
  }
  // Came back while it is still writing: show that, and the result when it arrives.
  useEffect(() => { const p = tailoring.get(job.id); if (p) follow(p) }, [job.id])
  const run = (): void => {
    const p = window.api.tailor(job.id, withCover)
    tailoring.set(job.id, p)
    const company = job.company
    p.then(() => { if (!alive.current) notify(`Tailored resume for ${company} is ready (open the job to see it).`) })
      .catch(e => { if (!alive.current) notify(`Tailoring for ${company} failed: ${errText(e)}`, true) })
      .finally(() => tailoring.delete(job.id))
    follow(p)
  }
  const save = async (): Promise<void> => {
    if (!draft) return
    setBusy('save')
    try { const t = await window.api.saveTailored(job.id, draft, letter); setTailored(t); setPages(t.pages); setDirty(false); await reload(); notify('PDF and .tex saved in Documents › J.A.R.V.I.S.') }
    catch (e) { notify(errText(e), true) } finally { setBusy('') }
  }
  if (!state.hasResume) return <div className="empty"><h2>Add your resume first</h2><p><a onClick={() => go('resume')}>Go to the Resume page</a> and import your PDF.</p></div>

  const controls = (
    <div className="rowx">
      <button className={'btn' + (tailored ? '' : ' primary')} onClick={run} disabled={!!busy || setupMissing(state.profile)} title={setupMissing(state.profile) ? SETUP_REASON : undefined}>{busy === 'tailor' && <span className="spin" />}{busy === 'tailor' ? `${ai()} is writing… about a minute` : tailored ? 'Tailor again' : 'Tailor my resume for this job'}</button>
      <label className="check small"><input type="checkbox" checked={withCover} onChange={e => setWithCover(e.target.checked)} />Also write a cover letter</label>
    </div>
  )
  if (!tailored || !draft) return <div><p className="muted" style={{ marginBottom: 12 }}>{ai()} rewords and reorders your resume for this posting. It is told never to add experience, skills or numbers you do not have, and the app flags anything that looks new.</p>{controls}</div>

  return (
    <div>
      {controls}
      {tailored.warnings.length > 0 && <div className="banner warn block" style={{ marginTop: 14 }}><b>Check these before you send it.</b> They do not appear in your original resume:
        <ul className="plain small" style={{ marginTop: 4 }}>{tailored.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul></div>}
      {tailored.changes.length > 0 && <div className="card" style={{ marginTop: 14 }}><h3>What {ai()} changed</h3><ul className="plain">{tailored.changes.map((c, i) => <li key={i}>{c}</li>)}</ul></div>}
      <div className="rowx" style={{ margin: '16px 0 10px', justifyContent: 'space-between' }}>
        <div className="rowx"><button className={'btn sm' + (view === 'diff' ? ' primary' : '')} onClick={() => setView('diff')}>Compare with original</button><button className={'btn sm' + (view === 'edit' ? ' primary' : '')} onClick={() => setView('edit')}>Edit</button></div>
        <div className="rowx">
          {pages != null && <span className={'small ' + (pages > 1 ? '' : 'muted')} style={pages > 1 ? { color: 'var(--warn)' } : {}}>{pages > 1 ? `PDF is ${pages} pages. Trim it in Edit to fit one.` : 'PDF is 1 page.'}</span>}
          {tailored.pdfPath && !dirty && <button className="btn sm" onClick={() => window.api.revealPdf(job.id)}>Show in Finder</button>}
          <button className="btn primary" onClick={save} disabled={!!busy || (!dirty && !!tailored.pdfPath)}>{busy === 'save' && <span className="spin" />}{tailored.pdfPath && !dirty ? 'PDF saved' : 'Save PDF'}</button>
        </div>
      </div>
      {view === 'diff' ? <Diff base={state.resume} next={draft} /> : <ResumeEditor key={version} value={draft} onChange={r => { setDraft(r); setDirty(true) }} />}
      <div className="card" style={{ marginTop: 14 }}><h3>Cover letter</h3>
        <textarea rows={letter ? 12 : 3} value={letter} placeholder="No cover letter. Tick the box above and tailor again, or write one here." onChange={e => { setLetter(e.target.value); setDirty(true) }} /></div>
    </div>
  )
}

function ApplyTab({ needsSetup, job, ownPdf, tailored, setStatus, notify, goResume }: { needsSetup: boolean; job: Job; ownPdf: string; tailored: Tailored | null; setStatus: (s: JobStatus) => Promise<void>; notify: Toast; goResume: () => void }) {
  const [busy, setBusy] = useState(false)
  const [res, setRes] = useState<PrefillResult | null>(null)
  const [earlier, setEarlier] = useState<PrefillResult[]>([])
  // Workday applications are filled page by page; each later page reports here.
  useEffect(() => window.api.onPrefillUpdate(u => { if (u.jobId === job.id) setRes(prev => { if (prev) setEarlier(e => [prev, ...e].slice(0, 12)); return u.result }) }), [job.id])
  const run = async (again: boolean): Promise<void> => {
    setBusy(true)
    try { if (!again) setEarlier([]); const r = again ? await window.api.fillAgain(job.id) : await window.api.prefill(job.id); setRes(prev => { if (prev && again) setEarlier(e => [prev, ...e].slice(0, 12)); return r }) } catch (e) { notify(errText(e), true) } finally { setBusy(false) }
  }
  return (
    <div>
      {tailored && !tailored.pdfPath && <div className="banner info"><span>Your tailored resume{tailored.coverLetter ? ' and cover letter' : ''} will be saved as PDF and attached when you press Pre-fill.</span></div>}
      {!tailored && (ownPdf
        ? <div className="banner info"><span>No tailored resume for this job, so your own resume ({ownPdf}) will be attached.</span><button className="btn sm" onClick={goResume}>Tailor resume</button></div>
        : <div className="banner warn"><span>No resume PDF to attach: tailor one for this job, or add your PDF on the Resume page.</span><button className="btn sm" onClick={goResume}>Tailor resume</button></div>)}
      <p className="muted small">Opens the application in Chrome and fills it in. It never presses Submit.</p>
      <More summary="How it works"><p className="muted small">The app types in your profile, attaches the tailored PDF and drafts answers to written questions. CAPTCHAs are yours to do.{job.source === 'workday' && ' This one is on Workday: the app presses Apply, signs in or fills the account page with the login saved in Settings, then fills each page as you move through it.'}</p></More>
      <div style={{ height: 12 }} />
      <div className="rowx">
        <button className="btn primary" onClick={() => run(false)} disabled={busy || needsSetup} title={needsSetup ? SETUP_REASON : undefined}>{busy && <span className="spin" />}{busy ? 'Filling the form…' : 'Pre-fill application'}</button>
        {res && <button className="btn" onClick={() => run(true)} disabled={busy || needsSetup} title={needsSetup ? SETUP_REASON : undefined}>Fill this page again</button>}
        {job.status !== 'applied' ? <button className="btn" onClick={async () => { await setStatus('applied'); notify('Marked as applied.') }}>I submitted it: mark as applied</button> : <span className="pill good">Applied {job.appliedAt ? new Date(job.appliedAt).toLocaleDateString() : ''}</span>}
      </div>
      {res && (<div style={{ marginTop: 16 }}>
        <h3 style={{ marginBottom: 8 }}>{res.page}</h3>
        {res.note && <div className="banner info">{res.note}</div>}
        <div className="grid2">
          <div className="card" style={{ margin: 0 }}><h3>Filled ({res.filled.length})</h3>{res.filled.length ? <ul className="plain small">{res.filled.map((f, i) => <li key={i}>{f}</li>)}</ul> : <p className="muted small">Nothing yet.</p>}</div>
          <div className="card" style={{ margin: 0 }}><h3>Left for you ({res.skipped.length})</h3>{res.skipped.length ? <ul className="plain small">{res.skipped.map((f, i) => <li key={i}>{f}</li>)}</ul> : <p className="muted small">Nothing.</p>}</div>
        </div>
        {res.drafted.length > 0 && <div className="card"><h3>Answers {ai()} drafted: read these before you submit</h3>{res.drafted.map((d, i) => <div key={i} style={{ marginBottom: 10 }}><b className="small">{d.question}</b><div className="posting">{d.answer}</div></div>)}</div>}
      </div>)}
      {earlier.length > 0 && <div className="log"><b className="small muted">Earlier pages</b>{earlier.map((r, i) => (
        <div key={i} className="small" style={{ marginTop: 6 }}><b>{r.page}</b>: {r.filled.length ? r.filled.join(', ') : 'nothing filled'}{r.skipped.length ? `. Left for you: ${r.skipped.length}` : ''}</div>))}</div>}
    </div>
  )
}
