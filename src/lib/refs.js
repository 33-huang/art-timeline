// 名词解释和条目跳转：简介里写 <a data-ref="编号">词</a>
//   gl 开头 → 名词解释（glossary.json），mv / ar 开头 → 跳到时间轴上那一条
// 编号找不到（写错、条目被删）→ 显示成普通文字，点了没反应
const REF = /<a\s+data-ref="([^"]+)"\s*>(.*?)<\/a>/g

export function makeResolver(movements, artists, glossary) {
  const mv = new Map((movements || []).map(x => [x.id, x]))
  const ar = new Map((artists || []).map(x => [x.id, x]))
  const gl = new Map((glossary || []).map(x => [x.id, x]))
  return id => {
    if (gl.has(id)) return { type: 'glossary', data: gl.get(id) }
    if (mv.has(id)) return { type: 'movement', data: mv.get(id) }
    if (ar.has(id)) return { type: 'artist', data: ar.get(id) }
    return null
  }
}

// 渲染前把 data-ref 换成带样式的链接（名词解释点线，跳条目实线加 ›），找不到的去掉链接
export function prepRefs(html, resolve) {
  if (!html || !resolve) return html
  return html.replace(REF, (m, id, txt) => {
    const r = resolve(id)
    if (!r) return txt
    return `<a data-ref="${id}" class="${r.type === 'glossary' ? 'ref-gl' : 'ref-item'}" role="button" tabindex="0">${txt}</a>`
  })
}

// 事件代理：点到 data-ref 链接就交给 onRef(编号, 词的位置)
export function handleRefClick(e, onRef) {
  const a = e.target.closest?.('a[data-ref]')
  if (!a || !onRef) return false
  e.preventDefault()
  e.stopPropagation()
  onRef(a.dataset.ref, a.getBoundingClientRect())
  return true
}
