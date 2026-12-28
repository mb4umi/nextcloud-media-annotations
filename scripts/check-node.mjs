import { readFileSync } from 'node:fs'
const version = readFileSync(new URL('../.nvmrc', import.meta.url), 'utf8').trim()
if (process.versions.node !== version) throw new Error(`Use Node.js ${version} (nvm install && nvm use); got ${process.versions.node}`)
