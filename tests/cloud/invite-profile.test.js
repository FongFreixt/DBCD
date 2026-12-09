import { describe, expect, it, vi } from 'vitest'
import { createCompleteProfile } from '../../uniCloud-alipay/cloudfunctions/mahjong-auth/lib/invite-profile.js'

describe('first-time invite nickname', () => {
  it('updates only the authenticated invite account and marks setup complete', async () => {
    const db = {
      findInviteByUid: vi.fn(async () => ({ uid: 'my-id', enabled: true, profile_initialized: false })),
      findUser: vi.fn(async () => ({ _id: 'my-id', status: 0 })),
      updateUserNickname: vi.fn(async () => {}),
      markProfileInitialized: vi.fn(async () => {}),
    }
    await expect(createCompleteProfile({ db, uid: 'my-id' })({ nickname: ' 竹影 ' }))
      .resolves.toMatchObject({ errCode: 0, userInfo: { _id: 'my-id', nickname: '竹影' } })
    expect(db.updateUserNickname).toHaveBeenCalledWith('my-id', '竹影')
    expect(db.markProfileInitialized).toHaveBeenCalledWith('my-id')
  })

  it('rejects missing identity, non-invite account and invalid names', async () => {
    const db = { findInviteByUid: vi.fn(async () => null), findUser: vi.fn(async () => null) }
    await expect(createCompleteProfile({ db, uid: '' })({ nickname: '甲乙' })).rejects.toMatchObject({ code: 'UNAUTHORIZED' })
    await expect(createCompleteProfile({ db, uid: 'other' })({ nickname: '甲乙' })).rejects.toMatchObject({ code: 'INVITE_ACCOUNT_REQUIRED' })
    await expect(createCompleteProfile({ db, uid: 'other' })({ nickname: ' ' })).rejects.toMatchObject({ code: 'INVALID_NICKNAME' })
  })

  it('initializes the display name of a registered username account', async () => {
    const db = {
      findInviteByUid: vi.fn(async () => null),
      findUser: vi.fn(async () => ({ _id: 'my-id', status: 0, mahjong_account: true })),
      updateAccountProfile: vi.fn(async () => {}),
    }
    await expect(createCompleteProfile({ db, uid: 'my-id' })({ nickname: '竹影' }))
      .resolves.toMatchObject({ errCode: 0, profileInitialized: true })
    expect(db.updateAccountProfile).toHaveBeenCalledWith('my-id', '竹影')
  })
})
