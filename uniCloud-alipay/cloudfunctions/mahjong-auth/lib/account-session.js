function unauthorized() {
  return Object.assign(new Error('登录状态无效，请重新登录'), { code: 'UNAUTHORIZED' })
}

function createStartAccountSession({ db, deviceSessions, uniIdCommon, token, clientInfo = {} }) {
  return async function startAccountSession() {
    if (typeof token !== 'string' || !token) throw unauthorized()
    let checked
    try { checked = await uniIdCommon.createInstance({ clientInfo }).checkToken(token) }
    catch { throw unauthorized() }
    if (checked?.errCode || typeof checked?.uid !== 'string' || !checked.uid) throw unauthorized()
    const user = await db.findUser(checked.uid)
    if (!user || user._id !== checked.uid || user.status !== 0 || user.mahjong_account !== true) throw unauthorized()
    return { errCode: 0, uid: checked.uid, deviceCredential: await deviceSessions.issue(checked.uid),
      userInfo: { _id: checked.uid, nickname: user.nickname || '', username: user.username || '',
        ...(user.avatar_file?.url ? { avatar_file: user.avatar_file } : {}) },
      profileInitialized: user.profile_initialized === true }
  }
}

module.exports = { createStartAccountSession }
