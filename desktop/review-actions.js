// Only the open desktop window owns these steps. Video revisions stay in the project history.
const reviewActions = (() => {
  let past = [],
    future = [],
    restoring = false,
    merge = null
  const MAX = 30
  function buttons() {
    for (const [action, stack] of [
      ['undo', past],
      ['redo', future],
    ]) {
      const b = $('[data-act=' + action + ']')
      if (!b) continue
      b.disabled = readonly || !stack.length || restoring || committing || !!saving
      b.dataset.hint = action === 'undo' ? '撤回上一步审阅操作' : '前进到已撤回的下一步'
      b.setAttribute('aria-label', b.dataset.hint)
    }
  }
  function reset() {
    past = []
    future = []
    merge = null
    buttons()
  }
  function push(entry) {
    merge = null
    past.push(entry)
    if (past.length > MAX) past.shift()
    future = []
    buttons()
  }
  function snapshot() {
    return { draft: clone(draft), dirty }
  }
  function record(before, kind, coalesce = false) {
    if (readonly) return
    const last = past.at(-1),
      after = snapshot()
    if (JSON.stringify(before.draft) === JSON.stringify(after.draft)) return
    if (coalesce && merge === kind && last?.type === 'draft' && last.after.draft.id === draft.id) {
      last.after = after
      future = []
      buttons()
      return
    }
    push({ type: 'draft', before, after })
    if (coalesce) merge = kind
  }
  function discard() {
    if (!dirty) return
    while (past.at(-1)?.type === 'draft' && past.at(-1).after.draft.id === draft.id) past.pop()
    future = future.filter((e) => e.type !== 'draft')
    merge = null
    buttons()
  }
  function committed(step, id, at, slot) {
    const entry = { type: 'saved', step, id, at }
    if (slot) {
      const index = past.indexOf(slot)
      if (index >= 0) past[index] = entry
    } else push(entry)
    buttons()
  }
  async function travel(forward) {
    const src = forward ? future : past,
      dst = forward ? past : future,
      entry = src.at(-1)
    if (
      !entry ||
      readonly ||
      restoring ||
      committing ||
      saving ||
      drag ||
      wait.open ||
      prefs.isOpen() ||
      modal.open ||
      zoom.open
    )
      return
    const focus = document.activeElement?.dataset?.act
    pause()
    merge = null
    restoring = true
    buttons()
    try {
      if (entry.type === 'saved') {
        const updated = await call('reviewRestore', { base: snap.rev, step: entry.step, forward })
        snap = updated
        await syncNotes()
        let n = notes.find((m) => m.id === entry.id) || notes.find((m) => m.id === sel)
        if (n && !match(n, filter)) filter = 'all'
        select(n?.id, entry.at)
        notify(updated.history[0].note)
      } else {
        const value = forward ? entry.after : entry.before
        saveError = ''
        draft = clone(value.draft)
        dirty = value.dirty
        current = notes.find((n) => n.id === draft.id)
        sel = current?.id
        if (current && !match(current, filter)) filter = 'all'
        tab = 'desk'
        frame = draft.f
        selectedMark = -1
        visible = true
        render()
      }
      src.pop()
      dst.push(entry)
    } finally {
      restoring = false
      buttons()
      if (['undo', 'redo'].includes(focus)) $('[data-act=' + focus + ']')?.focus({ preventScroll: true })
    }
  }
  function shortcut(forward) {
    const input = document.activeElement
    if (input?.matches('textarea,input:not([type=range]),[contenteditable=true]')) {
      document.execCommand(forward ? 'redo' : 'undo')
      return
    }
    if (tab !== 'proof') travel(forward).catch(fail)
  }
  return {
    record,
    snapshot,
    discard,
    reset,
    buttons,
    travel,
    shortcut,
    committed,
    endMerge: () => (merge = null),
    get locked() {
      return restoring
    },
    reserve() {
      const token = { type: 'pending', older: past.slice(), redo: future.slice() }
      push(token)
      return token
    },
    cancel(token) {
      if (past.at(-1) === token) {
        past = token.older
        future = token.redo
      } else past = past.filter((s) => s !== token)
      buttons()
    },
  }
})()

const holdFrame = (() => {
  let active = null
  const button = (e) => e.target.closest('[data-act=prev],[data-act=next]')
  function stop() {
    clearTimeout(active?.timer)
    active = null
  }
  function start(b, key) {
    if (!prepared || tab !== 'desk' || modal.open || wait.open || prefs.isOpen()) return
    stop()
    const state = (active = { b, key, start: performance.now(), delta: b.dataset.act === 'prev' ? -1 : 1 })
    function advance(initial) {
      if (active !== state || !b.isConnected || tab !== 'desk' || prefs.isOpen() || modal.open || wait.open)
        return stop()
      const next = frame + state.delta
      if (next < 0 || next >= duration()) return stop()
      const pending = !initial && video.seeking
      if (!pending) jump(next)
      if (active !== state) return
      // Never coalesce seeks: a slow decoder must finish displaying this frame first.
      const elapsed = performance.now() - state.start
      const delay = initial && key !== 'Space' ? 155 : pending ? 4 : Math.max(24, 46 - elapsed / 48)
      state.timer = setTimeout(() => advance(false), delay)
    }
    advance(true)
  }
  document.addEventListener(
    'pointerdown',
    (e) => {
      const b = button(e)
      if (b && e.button === 0) {
        start(b, 'mouse')
        b.addEventListener('pointerleave', stop, { once: true })
      }
    },
    true,
  )
  for (const event of ['pointerup', 'pointercancel', 'lostpointercapture'])
    window.addEventListener(event, stop, true)
  window.addEventListener('blur', stop)
  document.addEventListener('visibilitychange', stop)
  window.addEventListener(
    'keydown',
    (e) => {
      // This script is loaded before the desk globals. Ignore keys delivered
      // by the OS during navigation, before review.js has initialized.
      if (document.readyState === 'loading') return
      if (e.key === 'Escape') stop()
      if (
        e.isComposing ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        modal.open ||
        prefs.isOpen() ||
        zoom.open ||
        wait.open ||
        tab !== 'desk'
      )
        return
      const arrow =
        ['ArrowLeft', 'ArrowRight'].includes(e.code) &&
        !e.target.matches('textarea,input,select,[contenteditable=true]')
      const b = arrow ? $(e.code === 'ArrowLeft' ? '[data-act=prev]' : '[data-act=next]') : button(e)
      if (!b || (!arrow && !['Enter', 'Space'].includes(e.code))) return
      e.preventDefault()
      e.stopImmediatePropagation()
      if (e.repeat) return
      if (e.code === 'Space') {
        // A short Space always plays, even after clicking a step button.
        active = { b, key: e.code, tap: true, timer: setTimeout(() => start(b, e.code), 155) }
      } else start(b, e.code)
    },
    true,
  )
  window.addEventListener(
    'keyup',
    (e) => {
      if (active?.key === e.code) {
        const tap = active.tap
        stop()
        if (tap) {
          focusDesk()
          togglePlay().catch(fail)
        }
      }
    },
    true,
  )
  document.addEventListener('focusout', (e) => {
    if (active && active.key !== 'mouse' && active.b === e.target) stop()
  })
  document.addEventListener(
    'click',
    (e) => {
      if (button(e) && e.detail > 0) e.stopImmediatePropagation()
    },
    true,
  )
  return { stop }
})()
