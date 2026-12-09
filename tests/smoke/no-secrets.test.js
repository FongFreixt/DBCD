import { expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'

function sourceFiles(directory) {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    const full = path.join(directory, entry.name)
    return entry.isDirectory() ? sourceFiles(full) : /\.(js|vue|json)$/.test(entry.name) ? [full] : []
  })
}

it('contains no obvious hard-coded API secrets in client source', () => {
  const text = sourceFiles('src').map(file => fs.readFileSync(file, 'utf8')).join('\n')
  expect(text).not.toMatch(/sk-[A-Za-z0-9_-]{20,}|api[_-]?key\s*[:=]\s*['"][^'"]+/i)
})

it('registers the settlement and history detail pages', () => {
  const pages = JSON.parse(fs.readFileSync('src/pages.json', 'utf8'))
  expect(pages.pages.map(page => page.path)).toEqual(expect.arrayContaining([
    'pages/games/settlement', 'pages/games/detail',
  ]))
})

it('documents device-session deployment and safe invite disable order', () => {
  const guide = fs.readFileSync('docs/deployment/alipay-login.md', 'utf8')
  expect(guide).toContain('mahjong_device_sessions')
  expect(guide).toContain('restoreInviteSession')
  expect(guide).toContain('enabled=false')
  expect(guide).toContain('revoked_at')
  expect(guide).not.toMatch(/[a-f0-9]{64}\.[a-f0-9]{64}/)
})
