module.exports = {
  async recommend(context) {
    if (!context || typeof context !== 'object' || Array.isArray(context)) {
      throw Object.assign(new Error('推荐上下文格式错误'), { code: 'INVALID_CONTEXT' })
    }
    throw Object.assign(new Error('AI 推荐接口尚未配置'), { code: 'AI_NOT_CONFIGURED' })
  },
}
