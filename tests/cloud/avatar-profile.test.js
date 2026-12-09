import { describe, expect, it } from 'vitest'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const { normalizeAvatarFile } = require('../../uniCloud-alipay/cloudfunctions/mahjong-auth/lib/avatar-profile.js')

describe('uploaded avatar metadata', () => {
  it('accepts a cloud file for the authenticated user and drops extra fields', () => {
    expect(normalizeAvatarFile({ name: 'mahjong-avatars/user-1/photo.jpg', extname: 'jpg',
      url: 'cloud://bucket/mahjong-avatars/user-1/photo.jpg', admin: true }, 'user-1')).toEqual({
      name: 'mahjong-avatars/user-1/photo.jpg', extname: 'jpg', url: 'cloud://bucket/mahjong-avatars/user-1/photo.jpg',
    })
  })
  it('rejects another user path, unsafe URL and unsupported extension', () => {
    for (const file of [
      { name: 'mahjong-avatars/other/photo.jpg', extname: 'jpg', url: 'cloud://bucket/mahjong-avatars/other/photo.jpg' },
      { name: 'mahjong-avatars/user-1/photo.jpg', extname: 'jpg', url: 'cloud://bucket/mahjong-avatars/other/photo.jpg' },
      { name: 'mahjong-avatars/user-1/photo.jpg', extname: 'jpg', url: 'javascript:alert(1)' },
      { name: 'mahjong-avatars/user-1/photo.jpg', extname: 'jpg', url: 'https://other.example/track.jpg' },
      { name: 'mahjong-avatars/user-1/photo.svg', extname: 'svg', url: 'cloud://bucket/photo.svg' },
    ]) expect(() => normalizeAvatarFile(file, 'user-1')).toThrowError(/头像文件无效/)
  })
})
