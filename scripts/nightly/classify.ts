// Reads a JSON array of {outcome, reason} on stdin and prints a JSON array of the app's own flag actions
// (remove | applied | retry | keep), using flagAction from src/shared/flags.ts.
// Run from the repo root: node --no-warnings --import ./scripts/resolve-ts.mjs scripts/nightly/classify.ts
import { flagAction } from '../../src/shared/flags.ts'

let raw = ''
process.stdin.setEncoding('utf8')
process.stdin.on('data', (c) => { raw += c })
process.stdin.on('end', () => {
  const items = JSON.parse(raw) as Array<{ outcome?: string; reason?: string }>
  const out = items.map((i) => flagAction({ outcome: (i.outcome || 'flagged') as never, reason: String(i.reason || '') }))
  process.stdout.write(JSON.stringify(out) + '\n')
})
