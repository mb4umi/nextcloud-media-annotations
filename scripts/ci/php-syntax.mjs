import { execFileSync } from 'node:child_process'
const files = execFileSync('git', ['ls-files', '-z', '*.php'], { encoding: 'utf8' }).split('\0').filter(p => /^(lib|appinfo|templates|tests)\//.test(p))
for (const file of files) execFileSync(process.env.PHP_BINARY ?? 'php', ['-l', file], { stdio: 'pipe' })
console.log(`PHP syntax passed: ${files.length} files`)
