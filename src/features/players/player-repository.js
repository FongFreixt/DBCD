export function makePlayerRepository({ db, getUserId, requireAuth }) {
  async function ownerId() {
    await requireAuth()
    const id = getUserId()
    if (!id) throw Object.assign(new Error('请先登录'), { code: 'AUTH_REQUIRED' })
    return id
  }

  return {
    async list() {
      const owner_id = await ownerId()
      const query = db.collection('mahjong_players')
        .where({ owner_id })
        .orderBy('created_at', 'desc')
      const { data = [] } = await (typeof query.limit === 'function' ? query.limit(200) : query).get()
      return data
    },

    async create({ nickname, avatarUrl = '' } = {}) {
      const owner_id = await ownerId()
      const name = typeof nickname === 'string' ? nickname.trim() : ''
      if (!name) throw Object.assign(new Error('请输入玩家昵称'), { code: 'INVALID_PLAYER_NAME' })
      const result = await db.collection('mahjong_players').add({
        owner_id,
        nickname: name,
        avatar_url: avatarUrl || '',
      })
      return { _id: result.id, owner_id, nickname: name, avatar_url: avatarUrl || '' }
    },
  }
}
