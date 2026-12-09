import { describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { reactive } from 'vue'

const original = readFileSync(new URL('../../src/uni_modules/uni-id-pages/common/store.js', import.meta.url), 'utf8')
const source = original
  .replace(/\/\/ #ifdef VUE2[\s\S]*?\/\/ #endif/g, '')
  .replace(/^import[\s\S]*?from\s+['"][^'"]+['"];?\r?\n/gm, '')
  .replace(/export const /g, 'const ') + '\nglobalThis.api = { store, mutations }'

function deferred() {
  let resolve
  let reject
  const promise = new Promise((yes, no) => { resolve = yes; reject = no })
  return { promise, resolve, reject }
}

function loadStore(query = deferred()) {
  const session = { uid: 'user-a', tokenExpired: Date.now() + 60000 }
  const storage = new Map()
  const identity = { getRealNameInfo: vi.fn().mockResolvedValue({}) }
  const table = {
    where: () => table, field: () => table,
    get: () => query.promise, update: () => query.promise
  }
  const scope = {
    reactive,
    config: { setPasswordAfterLogin: false },
    pagesJson: {},
    console: { error: vi.fn(), log: vi.fn() },
    uni: {
      getStorageSync: key => storage.get(key),
      setStorageSync: (key, value) => storage.set(key, value),
      showToast: vi.fn()
    },
    uniCloud: {
      getCurrentUserInfo: () => ({ ...session }),
      importObject: () => identity,
      database: () => ({ collection: () => table })
    }
  }
  runInNewContext(source, scope)
  return { ...scope.api, query, session, storage, identity }
}

describe('official Uni-ID store phone-login integration', () => {
  it('hydrates profile without requiring unrelated real-name verification', async () => {
    const { mutations, store, query, identity } = loadStore()
    const request = mutations.updateUserInfo()
    query.resolve({ result: { data: [{ _id: 'user-a', mobile: '13800000000', nickname: '甲' }] } })
    await request
    expect(store.userInfo).toMatchObject({ _id: 'user-a', mobile: '13800000000', nickname: '甲' })
    expect(store.hasLogin).toBe(true)
    expect(identity.getRealNameInfo).not.toHaveBeenCalled()
  })

  it('keeps verified UID when profile loading temporarily fails', async () => {
    const { mutations, store, query } = loadStore()
    const request = mutations.updateUserInfo()
    query.reject(new Error('Temporary network failure'))
    await request
    expect(store.userInfo).toEqual({ _id: 'user-a' })
    expect(store.hasLogin).toBe(true)
  })

  it('ignores a previous account response after account switching', async () => {
    const { mutations, store, query, session } = loadStore()
    const request = mutations.updateUserInfo()
    session.uid = 'user-b'
    mutations.setUserInfo({ _id: 'user-b', nickname: '乙' }, { cover: true })
    query.resolve({ result: { data: [{ _id: 'user-a', nickname: '甲' }] } })
    await request
    expect(store.userInfo).toEqual({ _id: 'user-b', nickname: '乙' })
  })

  it('does not restore identity from an in-flight response after logout', async () => {
    const { mutations, store, query, session, storage } = loadStore()
    const request = mutations.updateUserInfo()
    session.uid = ''
    session.tokenExpired = 0
    mutations.setUserInfo({}, { cover: true })
    query.resolve({ result: { data: [{ _id: 'user-a', mobile: '13800000000' }] } })
    await request
    expect(store.hasLogin).toBe(false)
    expect(store.userInfo).toEqual({})
    expect(storage.get('uni-id-pages-userInfo')).toEqual({})
  })

  it('does not clear a new account when an older request fails', async () => {
    const { mutations, store, query, session } = loadStore()
    const request = mutations.updateUserInfo()
    session.uid = 'user-b'
    mutations.setUserInfo({ _id: 'user-b', nickname: '乙' }, { cover: true })
    query.reject(new Error('Old request failed'))
    await request
    expect(store.userInfo).toEqual({ _id: 'user-b', nickname: '乙' })
  })
})
