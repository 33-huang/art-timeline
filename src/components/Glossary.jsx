import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { prepRefs, handleRefClick } from '../lib/refs'
import { spanText } from '../lib/dataStore'

// 名词解释小卡片。
//   手机（variant="modal"）：屏幕中间弹出，底部「看懂了」，点卡片外面也关。
//   电脑（variant="popover"）：浮在词旁边，Esc / × / 点别处关。
// 解释里的词还能再点：名词解释在卡片里换成新词，左上「‹ 返回」；跳条目的交给外面处理。
export default function GlossaryCard({ variant, stack, anchor, resolve, onRef, onBack, onClose, onImage }) {
  const entry = stack[stack.length - 1]
  const boxRef = useRef(null)
  const [pos, setPos] = useState(null)

  // Esc 关掉（电脑版）：在捕获阶段拦下，免得同时把后面固定的卡片也关了
  useEffect(() => {
    if (variant !== 'popover') return
    const onKey = e => { if (e.key === 'Escape') { e.stopPropagation(); onClose() } }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [variant, onClose])

  // 电脑版：放在词的下方，放不下就放上方，左右不出屏
  useLayoutEffect(() => {
    if (variant !== 'popover' || !anchor || !boxRef.current) return
    const el = boxRef.current, w = el.offsetWidth, h = el.offsetHeight
    let left = Math.min(Math.max(8, anchor.left), window.innerWidth - w - 8)
    let top = anchor.bottom + 6
    if (top + h > window.innerHeight - 8) top = Math.max(8, anchor.top - h - 6)
    setPos({ left, top })
  }, [variant, anchor, entry])

  if (!entry) return null

  function onBodyClick(e) {
    if (handleRefClick(e, onRef)) return
    const img = e.target.closest?.('a[data-img]')
    if (img && onImage) {
      e.preventDefault()
      onImage({ src: img.dataset.img, title: img.textContent, page: img.dataset.src })
    }
  }

  const years = entry.start != null ? spanText(entry.start, entry.end ?? entry.start, false) : null
  const card = (
    <div ref={boxRef} className={`gl-card ${variant}`} role="dialog" aria-label={entry.zh}
      style={variant === 'popover' ? (pos || { left: -9999, top: 0 }) : undefined}
      onClick={e => e.stopPropagation()}>
      <div className="gl-head">
        {stack.length > 1
          ? <button className="gl-back" onClick={onBack}>‹ 返回</button>
          : <span className="gl-kind">名词解释</span>}
        {variant === 'popover' && <button className="gl-x" onClick={onClose} aria-label="关闭">×</button>}
      </div>
      <div className="gl-title">
        {entry.zh}
        {entry.en && <span className="gl-en">{entry.en}</span>}
        {years && <span className="gl-en">{years}</span>}
      </div>
      <div className="gl-body" onClick={onBodyClick}
        dangerouslySetInnerHTML={{ __html: prepRefs(entry.description || '', resolve) }} />
      {entry.aiWritten && <div className="gl-ai">解释由 AI 撰写</div>}
      {variant === 'modal' && <button className="gl-ok" onClick={onClose}>看懂了</button>}
    </div>
  )

  return (
    <>
      <div className={`gl-overlay ${variant}`} onClick={onClose} />
      {card}
    </>
  )
}
