export function relativeSeat(seat, viewer = 0) {
  return ['bottom', 'right', 'top', 'left'][((seat - viewer) % 4 + 4) % 4]
}

/** HTML5+ App APIs lock native orientation; H5 browsers fall back to Web Screen Orientation API + CSS portrait rotation. */
export function enterLandscape(runtime = globalThis.plus, environment = globalThis) {
  const screen = runtime?.screen
  const navigator = runtime?.navigator
  if (!screen?.lockOrientation) {
    const webOrientation = environment?.screen?.orientation
    let locked = false
    if (typeof webOrientation?.lock === 'function') {
      try {
        locked = true
        Promise.resolve(webOrientation.lock('landscape')).catch(() => { locked = false })
      } catch { locked = false }
    }
    return () => {
      if (!locked) return
      locked = false
      try { webOrientation?.unlock?.() } catch { /* ignore unsupported unlock */ }
    }
  }
  let orientation = 'portrait-primary', fullscreen = false, changed = false, cleaned = false
  try {
    // App service contexts may not expose the DOM Screen object.
    if (environment.uni?.getDeviceInfo?.().deviceOrientation === 'landscape') orientation = 'landscape-primary'
  } catch { /* older runtime: retain portrait tab default */ }
  try {
    const previous = environment.screen?.orientation?.type
    if (['portrait-primary', 'portrait-secondary', 'landscape-primary', 'landscape-secondary'].includes(previous)) orientation = previous
  } catch { /* older WebView defaults to the portrait tab layout */ }
  try { fullscreen = navigator?.isFullscreen?.() ?? false } catch { /* old App runtime */ }
  const cleanup = () => {
    if (cleaned || !changed) return
    cleaned = true
    try { screen.lockOrientation(orientation) } catch { /* do not block navigation */ }
    try { navigator?.setFullscreen?.(fullscreen) } catch { /* do not block navigation */ }
  }
  try {
    changed = true
    screen.lockOrientation('landscape-primary')
    navigator?.setFullscreen?.(true)
  } catch { cleanup() }
  return cleanup
}
