// Workday's required "School or University" picker: when the candidate's school gets "No matches found", the app
// searches "Other" and picks the option that is exactly "Other" (or "Other - Not Listed"), never a different real school.
// Fully offline: applyAnswer is called directly, so no AI call is possible.
// Run: node --no-warnings --import ./scripts/resolve-ts.mjs scripts/test-school-picker.ts
import { chromium } from 'playwright-core'
import { _test } from '../src/main/apply/prefill'

const URL_ = 'https://acme.wd5.myworkdayjobs.com/en-US/careers/job/apply/applyManually'
// A Workday-style searchable picker: Enter searches the catalogue; no hit shows "No matches found".
const page = (label: string, catalogue: string[]): string => `<!doctype html><meta charset="utf-8"><body style="font:14px sans-serif;margin:20px">
<div data-automation-id="progressBar"><span data-automation-id="progressBarActiveStep">current step 3 of 6 My Experience</span></div>
<div class="fld"><label for="pk">${label} *</label>
  <input id="pk" data-uxi-widget-type="selectinput" aria-required="true" onkeydown="if(event.key==='Enter'){event.preventDefault();search()}">
  <ul id="pk-l" role="listbox" hidden></ul><span id="pk-v"></span></div>
<script>
  const all = ${JSON.stringify(catalogue)}
  function search() {
    const q = pk.value.toLowerCase(), l = document.getElementById('pk-l')
    const hits = all.filter(x => x.toLowerCase().includes(q))
    l.innerHTML = hits.length ? hits.map(x => '<li role="option">' + x + '</li>').join('') : '<li role="option" aria-disabled="true">No matches found</li>'
    l.hidden = false
    l.querySelectorAll('[role=option]').forEach(li => li.onclick = () => { document.getElementById('pk-v').innerHTML = '<span data-automation-id="selectedItem">' + li.textContent + '</span>'; l.hidden = true; pk.value = '' })
  }
  pk.addEventListener('focus', () => { document.getElementById('pk-l').hidden = true })
</script>`

// Drives applyAnswer directly with the school value (what the profile rule gives), so nothing here can reach an AI call.
const browser = await chromium.launch({ channel: 'chrome', headless: true })
let bad = 0
const run = async (name: string, label: string, catalogue: string[], want: string): Promise<void> => {
  const t0 = Date.now()
  const p = await browser.newPage()
  await p.route('**/*', r => r.fulfill({ contentType: 'text/html', body: page(label, catalogue) }))
  await p.goto(URL_)
  const res = { page: label, filled: [] as string[], skipped: [] as string[], drafted: [], note: '' } as never as { filled: string[]; skipped: string[] }
  const x = (await _test.collectAll(p)).find(c => c.f.kind === 'combobox')
  if (x) await _test.applyAnswer(x, 'Carleton University', true, res as never).catch(() => {})
  const got = await p.locator('#pk-v').innerText().catch(() => '')
  const ok = !!x && got === want
  if (!ok) bad++
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}: picked ${JSON.stringify(got)} (wanted ${JSON.stringify(want)}) in ${Math.round((Date.now() - t0) / 1000)}s ${ok ? '' : `| ${[...res.filled, ...res.skipped].join('; ').slice(0, 200)}`}`)
  await p.close()
}
const REAL = ['University of Waterloo', 'McGill University', 'Other Real University', 'Otherton College']
// Separate pages, run side by side (each no-match search waits out Workday-style option timeouts).
await Promise.all([
  run('school not listed, "Other" offered', 'School or University', [...REAL, 'Other'], 'Other'),
  run('school not listed, "Other - Not Listed" offered', 'School or University', [...REAL, 'Other - Not Listed'], 'Other - Not Listed'),
  run('school not listed, no exact "Other": never another school', 'School or University', REAL, ''),
  run('school listed: the school, not "Other"', 'School or University', [...REAL, 'Other', 'Carleton University'], 'Carleton University'),
  run('not a school field: no "Other" fallback', 'Institution Country', [...REAL, 'Other'], '')
])
await browser.close()
console.log(bad ? `${bad} FAILED` : 'all passed')
process.exit(bad ? 1 : 0)
