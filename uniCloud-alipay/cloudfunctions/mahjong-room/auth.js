function reject(code = 'UNAUTHORIZED', message = code) {
  return Object.assign(new Error(message), { code, errCode: code, errMsg: message })
}

async function authorize(context, { db, checkToken }) {
  const token = context.getUniIdToken()
  if (typeof token !== 'string' || !token.trim()) throw reject()
  const result = await checkToken(token)
  if (result?.errCode) throw reject(result.errCode, result.errMsg || result.errCode)
  if (typeof result?.uid !== 'string' || !result.uid.trim()) throw reject()
  const user = await db.get('uni-id-users', result.uid)
  const invite = await db.get('mahjong_invites', result.uid)
  if (!user || user.status !== 0 || (invite && invite.enabled !== true)) throw reject()
  return { uid: result.uid, nickname: typeof user.nickname === 'string' ? user.nickname.trim().slice(0, 24) : '',
    ...(typeof user.avatar_file?.url === 'string' && user.avatar_file.url ? { avatarUrl: user.avatar_file.url } : {}),
    ...(result.token && Number.isFinite(result.tokenExpired)
    ? { newToken: { token: result.token, tokenExpired: result.tokenExpired } } : {}) }
}
module.exports = { authorize }
