// One-time dependency import from the pinned, public DCloud repository.
// Refuses to overwrite existing modules or cloud configuration.
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'

const source = path.resolve(process.argv[2] || '.vendor-cache/uni-starter')
const commit = 'f32b26cda8b1e55822d1bd42264a9abdaf93fc2f'
if (execFileSync('git', ['-C', source, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim() !== commit) {
  throw new Error('Official source revision does not match the reviewed revision')
}
const selected = new Map()
function collect(id) {
  if (!/^uni-[a-z0-9-]+$/.test(id)) throw new Error('Invalid dependency name')
  if (selected.has(id)) return
  const metadata = JSON.parse(fs.readFileSync(path.join(source, 'uni_modules', id, 'package.json')))
  selected.set(id, metadata)
  for (const dependency of metadata.uni_modules?.dependencies || []) collect(dependency)
}
collect('uni-id-pages')
const cloudRoot = path.resolve('uniCloud-alipay')
const packages = []
function copyFresh(from, to, filter = () => true) {
  if (fs.existsSync(to)) throw new Error(`Refusing to overwrite ${to}`)
  fs.cpSync(from, to, { recursive: true, filter })
}
for (const [id] of selected) {
  const moduleRoot = path.join(source, 'uni_modules', id)
  const target = path.resolve('src/uni_modules', id)
  copyFresh(moduleRoot, target, item => !path.relative(moduleRoot, item).split(path.sep).some(part => ['uniCloud', 'node_modules', '.git'].includes(part)))
  const functions = path.join(moduleRoot, 'uniCloud/cloudfunctions')
  if (fs.existsSync(functions)) {
    for (const entry of fs.readdirSync(functions)) {
      if (entry === 'common') {
        for (const name of fs.readdirSync(path.join(functions, entry))) {
          const from = path.join(functions, entry, name)
          const to = path.join(cloudRoot, 'cloudfunctions/common', name)
          // Never import the starter's unrelated services or sample secrets.
          copyFresh(from, to, item => name !== 'uni-config-center' || item === from || path.dirname(item) === from && fs.statSync(item).isFile())
          packages.push(path.join(to, 'package.json'))
        }
      } else {
        const to = path.join(cloudRoot, 'cloudfunctions', entry)
        copyFresh(path.join(functions, entry), to)
        packages.push(path.join(to, 'package.json'))
      }
    }
  }
  const database = path.join(moduleRoot, 'uniCloud/database')
  if (fs.existsSync(database)) {
    for (const name of fs.readdirSync(database)) {
      // Import definitions, never starter accounts or demo data.
      if (/\.(schema|index)\.json$/.test(name)) copyFresh(path.join(database, name), path.join(cloudRoot, 'database', name))
    }
  }
}
for (const file of packages) {
  const metadata = JSON.parse(fs.readFileSync(file))
  for (const [name, version] of Object.entries(metadata.dependencies || {})) {
    if (!version.startsWith('file:')) continue
    const target = path.join(cloudRoot, 'cloudfunctions/common', name)
    if (!fs.existsSync(path.join(target, 'package.json'))) throw new Error(`Missing cloud module: ${name}`)
    metadata.dependencies[name] = `file:${path.relative(path.dirname(file), target).split(path.sep).join('/')}`
  }
  fs.writeFileSync(file, JSON.stringify(metadata, null, 2) + '\n')
}
fs.mkdirSync('docs/third-party', { recursive: true })
copyFresh(path.join(source, 'LICENSE'), 'docs/third-party/dcloud-uni-starter.LICENSE')
fs.writeFileSync('docs/third-party/uni-auth-source.json', JSON.stringify({
  repository: 'https://github.com/dcloudio/uni-starter', commit,
  modules: Object.fromEntries([...selected].map(([id, metadata]) => [id, metadata.version])),
  layout: 'Front-end in src/uni_modules, cloud resources consolidated in uniCloud-alipay. Starter config and initial data excluded.'
}, null, 2) + '\n')
console.log(`Imported ${selected.size} official modules and ${packages.length} cloud packages.`)
