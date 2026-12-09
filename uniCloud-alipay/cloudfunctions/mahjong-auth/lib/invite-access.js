function accessError() {
  return Object.assign(new Error('登录状态无效，请重新登录'), { code: 'UNAUTHORIZED' })
}

function createInviteAccess({ db }) {
  return {
    async assertAllowed(uid) {
      if (typeof uid !== 'string' || !uid) throw accessError()
      const invite = await db.findInviteByUidAnyStatus(uid)
      if (!invite) return { kind: 'phone' }
      if (invite.enabled !== true) throw accessError()
      const user = await db.findUser(uid)
      if (!user || user._id !== uid || user.status !== 0) throw accessError()
      return { kind: 'invite', invite, user }
    },
  }
}

module.exports = { createInviteAccess }
