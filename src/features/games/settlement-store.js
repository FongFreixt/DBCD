function defaultRequestId() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`
}

export function createSettlementStore(api, { makeRequestId = defaultRequestId } = {}) {
  const state = { roundId: '', requestId: '', preview: null, result: null, loading: false }
  return {
    state,
    async preview(roundId) {
      state.roundId = roundId
      state.requestId = state.requestId || makeRequestId()
      state.loading = true
      try { state.preview = await api.previewSettlement({ roundId }); return state.preview }
      finally { state.loading = false }
    },
    async confirm() {
      if (!state.preview) throw new Error('请先预览结算')
      if (state.result) return state.result
      const lines = state.preview.lines || []
      const total = lines.reduce((sum, line) => sum + BigInt(line.finalScore), 0n)
      if (total !== 0n) throw Object.assign(new Error('结算总分不为零'), { code: 'NON_ZERO_SUM' })
      state.result = await api.confirmSettlement({ roundId: state.roundId, requestId: state.requestId })
      return state.result
    },
  }
}
