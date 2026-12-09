import { useMemo, useEffect, useRef } from 'react'
import { spanText } from '../lib/dataStore'

// 手机版搜索（2026-12-09）：整屏，「条目」只搜名字，「全文」连简介、名词解释的内容一起搜
// 点结果交给 onPick(编号)，由 MobileView 打开卡片 / 名词解释
const KIND = { mv: '流派', event: '事件', person: '人物', gl: '名词解释' }
const MAX = 200

const strip = html => (html || '').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim()

// 搜到的地方前后各截一段
function snippet(text, i, len) {
  const a = Math.max(0, i - 16), b = Math.min(text.length, i + len + 36)
  return { pre: (a > 0 ? '…' : '') + text.slice(a, i), hit: text.slice(i, i + len), post: text.slice(i + len, b) + (b < text.length ? '…' : '') }
}

export default function MobileSearch({ movements, artists, glossary, colorOf, query, setQuery, scope, setScope, onPick, onClose }) {
  const inputRef = useRef(null)
  useEffect(() => { inputRef.current?.focus() }, [])

  // 所有能搜的东西：名字（中文 + 英文）、简介纯文字
  const items = useMemo(() => [
    ...movements.map(m => ({ id: m.id, kind: m.isEvent ? 'event' : 'mv', name: m.zh, names: [m.zh, m.en], text: strip(m.description),
      span: spanText(m.start, m.end, !!m.ongoing), start: m.start, color: colorOf(m, 'movement') })),
    ...artists.map(a => ({ id: a.id, kind: 'person', name: a.zh, names: [a.zh, a.en], text: strip(a.description),
      span: spanText(a.birth, a.death, !!a.alive), start: a.birth, color: colorOf(a, 'artist') })),
    ...glossary.map(g => ({ id: g.id, kind: 'gl', name: g.zh, names: [g.zh, g.en], text: strip(g.description),
      span: g.start != null ? spanText(g.start, g.end ?? g.start, false) : '', start: g.start ?? 9999, color: null })),
  ], [movements, artists, glossary, colorOf])

  const results = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return []
    const byName = [], byText = []
    for (const it of items) {
      if (it.names.some(n => n && n.toLowerCase().includes(q))) { byName.push({ it }); continue }
      if (scope !== 'all') continue
      const i = it.text.toLowerCase().indexOf(q)
      if (i >= 0) byText.push({ it, snip: snippet(it.text, i, q.length) })
    }
    // 名字对上的排前面：完全相同 → 开头相同 → 其余；同一档按年份
    const rank = it => {
      const n = it.names.filter(Boolean).map(s => s.toLowerCase())
      return n.includes(q) ? 0 : n.some(s => s.startsWith(q)) ? 1 : 2
    }
    byName.sort((a, b) => rank(a.it) - rank(b.it) || a.it.start - b.it.start)
    byText.sort((a, b) => a.it.start - b.it.start)
    return [...byName, ...byText]
  }, [items, query, scope])

  return (
    <div className="m-search" role="dialog" aria-label="搜索">
      <div className="m-search-head">
        <div className="m-search-row">
          <div className="m-search-box">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
            <input ref={inputRef} type="search" value={query} placeholder={scope === 'all' ? '搜名字和内容' : '搜名字'}
              onChange={e => setQuery(e.target.value)} enterKeyHint="search"
              onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }} />
            {query && <button className="m-search-x" onClick={() => { setQuery(''); inputRef.current?.focus() }} aria-label="清除">×</button>}
          </div>
          <button className="m-text-btn" onClick={onClose}>取消</button>
        </div>
        <div className="m-seg m-search-seg" role="radiogroup" aria-label="搜索范围">
          <button role="radio" aria-checked={scope !== 'all'} className={scope !== 'all' ? 'on' : ''} onClick={() => setScope('name')}>条目</button>
          <button role="radio" aria-checked={scope === 'all'} className={scope === 'all' ? 'on' : ''} onClick={() => setScope('all')}>全文</button>
        </div>
      </div>
      <div className="m-search-list">
        {query.trim() && !results.length && <div className="m-search-empty">没有找到「{query.trim()}」{scope !== 'all' && '，试试「全文」'}</div>}
        {results.length > 0 && <div className="m-search-n">{results.length} 条</div>}
        {results.slice(0, MAX).map(({ it, snip }) => (
          <button key={it.id} className="m-search-item" onClick={() => onPick(it.id)}>
            <span className="m-search-top">
              <i className={'m-search-dot' + (it.color ? '' : ' gl')} style={it.color ? { background: it.color } : undefined} />
              <span className="m-search-name">{it.name}</span>
              {it.span && <span className="m-search-yr">{it.span}</span>}
              <span className="m-search-kind">{KIND[it.kind]}</span>
            </span>
            {snip && <span className="m-search-snip">{snip.pre}<mark>{snip.hit}</mark>{snip.post}</span>}
          </button>
        ))}
        {results.length > MAX && <div className="m-search-empty">只显示前 {MAX} 条，再多打几个字</div>}
      </div>
    </div>
  )
}
