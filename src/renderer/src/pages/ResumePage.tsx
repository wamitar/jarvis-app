import { ai } from '../ai'
import { useEffect, useState } from 'react'
import type { AppState } from '../../../shared/api'
import type { Resume } from '../../../shared/types'
import { ResumeEditor } from '../components/ResumeEditor'
import { More } from '../components/Section'
import { errText, type PageId, type Toast } from '../App'

export function ResumePage({ state, reload, notify, go }: { state: AppState; reload: () => Promise<void>; notify: Toast; go: (p: PageId) => void }) {
  const [resume, setResume] = useState<Resume>(state.resume)
  const [version, setVersion] = useState(0)
  const [busy, setBusy] = useState(false)
  const [dirty, setDirty] = useState(false)
  const pr = state.profile
  const profileIncomplete = !(pr.firstName || pr.lastName) || !pr.email
  useEffect(() => { setResume(state.resume) }, [state.resume])

  const importPdf = async (): Promise<void> => {
    setBusy(true)
    try {
      const r = await window.api.importResume()
      if (r) { setResume(r); setVersion(v => v + 1); setDirty(false); await reload(); notify(`Resume read. Check it below and fix anything ${ai()} got wrong.`) }
    } catch (e) { notify(errText(e), true) } finally { setBusy(false) }
  }
  const choosePdf = async (): Promise<void> => {
    try { const r = await window.api.chooseResumePdf(); if (r) { await reload(); notify(`${r.name} will be attached to applications that have no tailored resume.`) } }
    catch (e) { notify(errText(e), true) }
  }
  const save = async (): Promise<void> => { await window.api.saveResume(resume); setDirty(false); await reload(); notify('Resume saved.') }

  return (
    <div className="page narrow">
      <div className="head">
        <div><h1>Your resume</h1><p>The source for every tailored version; {ai()} may reword it but never add to it. Use **two asterisks** for bold.</p></div>
        <div className="rowx">
          <button className="btn" onClick={importPdf} disabled={busy}>{busy && <span className="spin" />}{busy ? 'Reading PDF…' : state.hasResume ? 'Replace from PDF' : 'Import PDF'}</button>
          {state.hasResume && <button className="btn primary" onClick={save} disabled={!dirty}>Save changes</button>}
        </div>
      </div>
      {!state.cliFound && <div className="banner bad">{state.settings.aiProvider === 'codex' ? 'Codex was not found on this Mac. Install it and sign in (codex login), or switch to Claude in Settings.' : 'Claude Code was not found on this Mac. Install it and sign in with your Claude account, then reopen this app.'}</div>}
      {!state.hasResume ? (
        <div className="empty"><h2>Start with your resume</h2><p>Import your PDF. {ai()} reads it once and turns it into editable sections.<br />Reading takes about a minute.</p></div>
      ) : (<>
        {profileIncomplete && <div className="banner info"><span>Next: fill in your <a onClick={() => go('profile')}>Profile</a> so application forms can be pre-filled, then find jobs.</span>
          <button className="btn sm" onClick={() => go('jobs')}>Go to Jobs</button></div>}
        <ResumeEditor key={version} value={resume} onChange={r => { setResume(r); setDirty(true) }} />
        <More summary="Resume PDF file">
          <p className="muted small" style={{ margin: '4px 0 10px' }}>Attached to applications as-is when a job has no tailored resume. Changing it here leaves the text above untouched.</p>
          <div className="rowx">
            <span style={{ flex: 1 }}>{state.resumePdf ? state.resumePdf.name : <span className="muted">No PDF saved yet</span>}</span>
            {state.resumePdf && <button className="btn sm" onClick={() => window.api.revealResumePdf()}>Show in Finder</button>}
            <button className="btn sm" onClick={choosePdf}>{state.resumePdf ? 'Replace PDF' : 'Choose PDF'}</button>
          </div>
        </More>
      </>)}
    </div>
  )
}
