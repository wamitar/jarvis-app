import { useState } from 'react'
import type { AppState, AiStatus } from '../../../shared/api'
import { FIELDS, parseKeywords, type FieldId, type HomeRegion } from '../../../shared/fields'
import { errText, type Toast } from '../App'
import { Section } from './Section'

export const HOME_REGIONS: [HomeRegion, string][] = [
  ['ontario', 'Ontario: small companies in Ontario count too'],
  ['canada', 'Anywhere in Canada'],
  ['none', 'Large employers only']
]
export const NO_AI_HELP = 'This app needs Claude Code or Codex installed and signed in. See SETUP-WITH-AI.md.'
export const setupMissing = (p: { field: string; major: string }): boolean => !p.field || !p.major.trim()
export const OTHER_HINT = "Type the words that appear in job titles you want, e.g. 'kinesiology, physiotherapy'"
export const SETUP_REASON = 'Choose your field and major first (Setup card on Jobs, or Profile).'

/** Plain-language line about which AI is used (shown on the setup card and in Settings); '' when nothing to say. */
export function AiNotice({ info }: { info: AiStatus | null }) {
  if (!info) return null
  if (!info.claude && !info.codex) return <p className="banner warn" style={{ marginTop: 10 }}><span>{NO_AI_HELP}</span></p>
  if (info.switched) return <p className="muted small" style={{ marginTop: 10 }}>{info.chosen === 'codex' ? 'Codex' : 'Claude'} is not installed on this Mac, so the app is using {info.using === 'codex' ? 'Codex' : 'Claude'} instead.</p>
  return null
}

/** First-launch card: field, major and home region. Shown until the field and major are saved. */
export function SetupCard({ state, aiInfo, reload, notify }: { state: AppState; aiInfo: AiStatus | null; reload: () => Promise<void>; notify: Toast }) {
  const [field, setField] = useState<FieldId | ''>(state.profile.field)
  const [major, setMajor] = useState(state.profile.major)
  const [words, setWords] = useState(state.profile.searchKeywords || '')
  const needWords = field === 'other' && !parseKeywords(words).length
  const [region, setRegion] = useState<HomeRegion>(state.profile.homeRegion || 'ontario')
  const [busy, setBusy] = useState(false)
  const save = async (): Promise<void> => {
    setBusy(true)
    try { await window.api.saveProfile({ ...state.profile, field, major: major.trim(), homeRegion: region, searchKeywords: field === 'other' ? words : (state.profile.searchKeywords || '') }); await reload(); notify('Saved. You can now press Get jobs.') }
    catch (e) { notify(errText(e), true) } finally { setBusy(false) }
  }
  return (
    <Section title="Welcome: set up your search" hint="The app searches for jobs in your field, and types your major into application forms, so it needs these three answers first.">
      <div className="stack">
        <div className="grid2">
          <label className="f"><span>Field</span>
            <select style={{ width: '100%' }} value={field} onChange={e => setField(e.target.value as FieldId | '')}>
              <option value="">Choose your field…</option>
              {FIELDS.map(f => <option key={f.id} value={f.id}>{f.label}</option>)}
            </select></label>
          <label className="f"><span>Major (exactly as on your transcript)</span>
            <input value={major} placeholder="e.g. Finance, Computer Science, Civil Engineering" onChange={e => setMajor(e.target.value)} /></label>
        </div>
        {field === 'other' && <label className="f"><span>Job search words (required for this field, comma-separated)</span>
          <input value={words} placeholder="e.g. kinesiology, physiotherapy" onChange={e => setWords(e.target.value)} />
          <span className="muted small">{OTHER_HINT}</span></label>}
        <label className="f"><span>Home region</span>
          <select style={{ width: '100%' }} value={region} onChange={e => setRegion(e.target.value as HomeRegion)}>{HOME_REGIONS.map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
        <div className="rowx"><button className="btn primary" onClick={save} disabled={busy || !field || !major.trim() || needWords}>{busy && <span className="spin" />}Save and continue</button>
          <span className="muted small">Get jobs, Score and Auto-apply stay off until this is saved. Change it any time in Profile.</span></div>
      </div>
      <AiNotice info={aiInfo} />
    </Section>
  )
}
