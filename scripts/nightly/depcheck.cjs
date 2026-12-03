// usage: node depcheck.js <repo> <app.asar>  -> exit 1 and list if production packages are missing from the asar
const { execFileSync } = require('child_process'); const path = require('path')
const repo = process.argv[2], asarFile = process.argv[3]
const asar = require(path.join(repo, 'node_modules/@electron/asar'))
const out = execFileSync('npm', ['ls', '--omit=dev', '--all', '--parseable'], { cwd: repo, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
const need = new Set(out.split('\n').filter(l => l.includes('/node_modules/')).map(l => l.slice(l.lastIndexOf('/node_modules/') + 14)))
const have = new Set(asar.listPackage(asarFile).filter(x => x.startsWith('/node_modules/')).map(x => { const s = x.slice(14).split('/'); return s[0].startsWith('@') ? s[0] + '/' + s[1] : s[0] }))
const miss = [...need].filter(n => !have.has(n) && !n.startsWith('electron'))
console.log(`${need.size} production packages, ${miss.length} missing${miss.length ? ': ' + miss.slice(0, 15).join(', ') : ''}`)
process.exit(miss.length ? 1 : 0)
