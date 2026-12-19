// Undo and redo in the editable SQL boxes. A box re-colors its text when it loses focus (after Run, for example),
// which wipes the browser's own undo history, so each box keeps its own:
// Ctrl/⌘ + Z undoes, Ctrl/⌘ + Shift + Z or Ctrl + Y redoes. Snapshots are taken at pauses and word breaks.
function setCaret(box, offset) {
  if (document.activeElement !== box && !box.contains(document.activeElement)) return
  const walk = document.createTreeWalker(box, NodeFilter.SHOW_TEXT)
  let n, left = offset
  while ((n = walk.nextNode())) {
    if (left <= n.textContent.length) {
      const r = document.createRange(); r.setStart(n, left); r.collapse(true)
      const sel = (box.getRootNode()?.getSelection?.() ?? document.getSelection())
      sel?.removeAllRanges(); sel?.addRange(r); return
    }
    left -= n.textContent.length
  }
}

// where the caret goes after switching from text a to text b: the end of the part that changed
function caretAfter(a, b) {
  let p = 0
  while (p < a.length && p < b.length && a[p] === b[p]) p++
  let s = 0
  while (s < a.length - p && s < b.length - p && a[a.length - 1 - s] === b[b.length - 1 - s]) s++
  return b.length - s
}

export function attachUndo(box, getText, setHtmlFromText) {
  const hist = [getText()]
  let at = 0, timer = null
  const snap = () => {
    clearTimeout(timer); timer = null
    const t = getText()
    if (t === hist[at]) return
    hist.splice(at + 1); hist.push(t); at = hist.length - 1
    if (hist.length > 300) { hist.shift(); at-- }
  }
  box.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(snap, 600) })
  box.addEventListener('blur', snap)
  box.addEventListener('keydown', (e) => {
    const mod = e.ctrlKey || e.metaKey
    if (!mod) { if (e.key === ' ' || e.key === 'Enter' || e.key === 'Backspace' && timer === null) snap(); return }
    const k = (e.key || '').toLowerCase()
    const undo = k === 'z' && !e.shiftKey
    const redo = (k === 'z' && e.shiftKey) || k === 'y'
    if (!undo && !redo) return
    e.preventDefault(); e.stopPropagation()
    snap()
    const to = undo ? at - 1 : at + 1
    if (to < 0 || to >= hist.length) return
    const from = hist[at]; at = to
    setHtmlFromText(hist[at])
    setCaret(box, caretAfter(from, hist[at]))
  })
  return { record: snap }
}
