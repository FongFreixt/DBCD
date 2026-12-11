export const SOCIAL_METHODS = [
  'sendFriendRequest',
  'respondFriendRequest',
  'removeFriend',
  'listFriends',
  'getFriendStats',
  'inviteFriend',
  'listRoomInvites',
  'declineRoomInvite',
]

export function makeFriendsApi(cloudObject) {
  if (!cloudObject) throw new TypeError('A mahjong-room cloud object is required')
  return Object.fromEntries(SOCIAL_METHODS.map(method => [method, async input => {
    const response = await cloudObject[method](input)
    if (response?.errCode) {
      throw Object.assign(new Error(response.errMsg || String(response.errCode)), response,
        { code: response.errCode || response.code })
    }
    return response?.ok === true ? response.data : response
  }]))
}

export function getFriendsApi() {
  if (typeof uniCloud === 'undefined') throw new Error('uniCloud is unavailable')
  return makeFriendsApi(uniCloud.importObject('mahjong-room', { customUI: true }))
}

export function explainSocialError(error) {
  const code = error?.errCode || error?.code
  const known = ({
    USER_NOT_FOUND: '未找到该用户名，请核对后重试',
    CANNOT_ADD_SELF: '不能添加自己为好友',
    INVALID_TARGET: '请输入有效的目标账号',
    FRIENDSHIP_REQUIRED: '仅好友可查看历史战绩或接收对局邀请',
    REQUEST_NOT_FOUND: '该好友申请已处理或不存在',
    FRIENDSHIP_NOT_FOUND: '好友关系不存在或已解除',
    ALREADY_IN_ROOM: '对方已经在这个房间里了',
    ROOM_NOT_FOUND: '房间不存在或已关闭',
    ROOM_FULL: '房间座位已满，暂无空位',
    ROOM_FULL_PLAYING: '当前 4 位真人正在对局，暂无空位或人机可接管',
    NOT_IN_ROOM: '你当前不在这个房间中',
    INVALID_ROOM_CODE: '房间码格式无效',
    INVALID_CHAT_TEXT: '聊天内容需为 1–60 个字符',
    CHAT_LIMIT_REACHED: '本局聊天条数已达上限',
    RATE_LIMITED: '操作太频繁，请稍后再试',
    UNAUTHORIZED: '登录已失效，请重新登录',
    AUTH_REQUIRED: '请先登录',
  })[code]
  return known || error?.errMsg || error?.message || '操作失败，请稍后重试'
}
