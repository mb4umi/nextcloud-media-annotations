import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { resolve, basename } from 'node:path'

const root = resolve(import.meta.dirname, '..')
const target = resolve(process.argv[2] ?? `${root}/build/sign/mediaannotations`)
if (!target.startsWith(`${root}/build/`) || basename(target) !== 'mediaannotations') {
	throw new Error('Package staging must target build/.../mediaannotations')
}
if (!existsSync(`${root}/js/mediaannotations-init.js`)) throw new Error('Build assets first: npm run build')
const metadata = readFileSync(`${root}/appinfo/info.xml`, 'utf8')
const manifest = JSON.parse(readFileSync(`${root}/package.json`, 'utf8'))
if (!metadata.includes(`<version>${manifest.version}</version>`)) throw new Error('Version mismatch')
rmSync(target, { recursive: true, force: true })
mkdirSync(target, { recursive: true })
for (const name of ['appinfo', 'lib', 'js', 'css', 'img', 'templates', 'l10n', 'LICENSE', 'README.md', 'CHANGELOG.md', 'composer.json']) {
	const source = `${root}/${name}`
	if (existsSync(source)) cpSync(source, `${target}/${name}`, {
		recursive: true,
		filter: (path) => !/\.(?:map|scss|sass)$/.test(path) && basename(path) !== 'signature.json' && basename(path) !== '.DS_Store' && !basename(path).startsWith('._'),
	})
}
// Keep developer documentation in the source repository, with working README
// links pinned to the packaged commit. Runtime files and license links stay local.
const repository = metadata.match(/<repository(?:\s[^>]*)?>([^<]+)<\/repository>/)?.[1].replace(/\.git$/, '')
if (!repository) throw new Error('App metadata must provide a source repository URL')
const commit = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim()
const readme = readFileSync(`${target}/README.md`, 'utf8').replace(/\]\((?![a-z][a-z0-9+.-]*:|\/|#)([^)\s]+)\)/gi, (link, destination) => {
	return existsSync(resolve(target, destination.split('#')[0])) ? link : `](${repository}/blob/${commit}/${destination})`
})
writeFileSync(`${target}/README.md`, readme)
console.log(`Staged runtime package: ${target}`)
