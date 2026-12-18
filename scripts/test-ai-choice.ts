// Offline proof of which AI answers: fake "claude" and "codex" programs in temp folders, HOME and the search folders
// pointed at them, one child process per case. No real AI call is made.
// Run: node --no-warnings --import ./scripts/resolve-ts.mjs scripts/test-ai-choice.ts
import { spawnSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

if (process.argv[2] === 'child') {
  const { aiStatus, askJson, setProvider } = await import('../src/main/ai/claude')
  setProvider(process.argv[3] as 'claude' | 'codex')
  if (process.argv[4] === 'misses') { for (let i = 0; i < 5; i++) aiStatus(); console.log('RESULT {}'); process.exit(0) }
  const status = aiStatus()
  let answer = '', error = ''
  try { answer = JSON.stringify(await askJson<unknown>('say ok', { timeoutMs: 20000, other: process.argv[4] === 'other' })) } catch (e) { error = String((e as Error).message) }
  console.log('RESULT ' + JSON.stringify({ status, answer, error }))
  process.exit(0)
}

type P = 'claude' | 'codex'
let failed = 0
const check = (name: string, ok: boolean, extra = ''): void => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : ' ' + extra}`); if (!ok) failed++ }

function scenario(installed: P[], chosen: P, other = false): { status: any; answer: string; error: string; calls: string[] } {
  const root = mkdtempSync(join(tmpdir(), 'ih-aichoice-'))
  const home = join(root, 'home'), bin = join(root, 'bin'), log = join(root, 'calls.log')
  mkdirSync(home); mkdirSync(bin); writeFileSync(log, '')
  const fake: Record<P, string> = {
    claude: `#!/bin/sh\ncat >/dev/null\necho claude >> "${log}"\necho '{"result":"{\\"from\\":\\"claude\\"}","usage":{"input_tokens":1,"output_tokens":1}}'\n`,
    codex: `#!/bin/sh\ncat >/dev/null\necho codex >> "${log}"\necho '{"type":"item.completed","item":{"type":"agent_message","text":"{\\"from\\":\\"codex\\"}"}}'\n`
  }
  for (const p of installed) { const f = join(bin, p); writeFileSync(f, fake[p]); chmodSync(f, 0o755) }
  const env = { ...process.env, HOME: home, IH_CLI_DIRS: bin, PATH: `${bin}:/usr/bin:/bin:${process.execPath.replace(/\/node$/, '')}` }
  const r = spawnSync(process.execPath, ['--no-warnings', '--import', './scripts/resolve-ts.mjs', fileURLToPath(import.meta.url), 'child', chosen, other ? 'other' : ''], { env, encoding: 'utf8', cwd: process.cwd(), timeout: 60000 })
  const line = (r.stdout || '').split('\n').find(l => l.startsWith('RESULT '))
  if (!line) throw new Error('child gave no result: ' + r.stdout + r.stderr)
  const calls = existsSync(log) ? readFileSync(log, 'utf8').split('\n').filter(Boolean) : []
  rmSync(root, { recursive: true, force: true })
  return { ...JSON.parse(line.slice(7)), calls }
}

const cases: { installed: P[]; chosen: P; other?: boolean; using: P | ''; switched: boolean; label: string }[] = [
  { installed: ['claude'], chosen: 'claude', using: 'claude', switched: false, label: 'claude only, chose claude' },
  { installed: ['claude'], chosen: 'codex', using: 'claude', switched: true, label: 'claude only, chose codex -> uses claude' },
  { installed: ['codex'], chosen: 'codex', using: 'codex', switched: false, label: 'codex only, chose codex' },
  { installed: ['codex'], chosen: 'claude', using: 'codex', switched: true, label: 'codex only, chose claude -> uses codex' },
  { installed: ['claude', 'codex'], chosen: 'claude', using: 'claude', switched: false, label: 'both, chose claude' },
  { installed: ['claude', 'codex'], chosen: 'codex', using: 'codex', switched: false, label: 'both, chose codex' },
  { installed: ['claude', 'codex'], chosen: 'claude', other: true, using: 'codex', switched: false, label: 'both, chose claude, second opinion -> codex' },
  { installed: ['codex'], chosen: 'claude', other: true, using: 'codex', switched: true, label: 'codex only, second opinion stays on codex' },
  { installed: [], chosen: 'claude', using: '', switched: false, label: 'neither, chose claude' },
  { installed: [], chosen: 'codex', using: '', switched: false, label: 'neither, chose codex' }
]
for (const c of cases) {
  const r = scenario(c.installed, c.chosen, c.other)
  check(`${c.label}: status`, r.status.claude === c.installed.includes('claude') && r.status.codex === c.installed.includes('codex') && (c.other ? true : r.status.using === c.using && r.status.switched === c.switched), JSON.stringify(r.status))
  if (c.using) {
    check(`${c.label}: answered by ${c.using}`, r.answer === JSON.stringify({ from: c.using }), r.answer + ' ' + r.error)
    check(`${c.label}: only ${c.using} was run`, r.calls.length === 1 && r.calls[0] === c.using, r.calls.join(','))
  } else {
    check(`${c.label}: fails with a plain error and runs nothing`, !!r.error && !r.answer && r.calls.length === 0, `${r.error} / ${r.calls.join(',')}`)
  }
}
// A missing CLI must not start the (slow) login shell on every call: 5 status checks, one lookup per CLI.
{
  const root = mkdtempSync(join(tmpdir(), 'ih-aimiss-'))
  const home = join(root, 'home'), bin = join(root, 'bin'), log = join(root, 'shell.log'), sh = join(root, 'fakeshell')
  mkdirSync(home); mkdirSync(bin); writeFileSync(log, '')
  writeFileSync(sh, `#!/bin/sh\necho "$2" >> "${log}"\nexit 1\n`); chmodSync(sh, 0o755)
  const env = { ...process.env, HOME: home, IH_CLI_DIRS: bin, IH_CLI_SHELL: sh, PATH: `${bin}:/usr/bin:/bin` }
  spawnSync(process.execPath, ['--no-warnings', '--import', './scripts/resolve-ts.mjs', fileURLToPath(import.meta.url), 'child', 'claude', 'misses'], { env, encoding: 'utf8', timeout: 60000 })
  const calls = readFileSync(log, 'utf8').split('\n').filter(Boolean)
  check('misses: login shell started once per missing CLI, not on every call', calls.length === 2, calls.join(' | '))
  rmSync(root, { recursive: true, force: true })
}
console.log(failed ? `\n${failed} FAILED` : '\nall ok')
process.exit(failed ? 1 : 0)
