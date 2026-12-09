import { useState, useMemo, useEffect, useLayoutEffect, useRef, useCallback } from 'react'
import { MovementView, ArtistView } from './detail/PublicViews'
import { ViewStyleContext } from './detail/viewStyle'
import { sMobile } from './detail/styles'
import ImageViewer from './ImageViewer'
import { spanText } from '../lib/dataStore'
import GlossaryCard from './Glossary'
import { RefContext } from './detail/refContext'
import { makeResolver } from '../lib/refs'
import MobileSearch from './MobileSearch'
import { useHashId } from '../lib/itemLink'

// 手机视图：时间轴全宽、可横向滑动，名字在每条轴上方、不跟着左右滑。
// 右上角标签决定显示哪些条目；点名字=时间轴滑到它的位置，点轴上那一行=弹出卡片。只读。
// 对比（2026-12-03）：右上角「对比」图标 → 勾选几条 → 只显示这几条，比例尺自动缩放到刚好装下，方便比长短。
const MIN_YEAR = 800
const MAX_YEAR = 2030
const PX = 3                 // 每年多少像素
const PAD = 12               // 时间轴左右留白
const AXIS_W = PAD + (MAX_YEAR - MIN_YEAR) * PX + 80   // 右边多留一点给年份文字
const EVENT_GRAY = '#8a8a8a'
const ORPHAN_PALETTE = ['#D45858','#D4924A','#C8A832','#4EAA72','#48B8A0','#5B9FD4','#9B7DC8']
function autoColor(id) {
  let h = 0
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0
  return ORPHAN_PALETTE[Math.abs(h) % ORPHAN_PALETTE.length]
}
// 平时的比例尺：800–2030，每年 3px，可以左右滑
const NORMAL = { min: MIN_YEAR, max: MAX_YEAR, px: PX, pad: PAD, width: AXIS_W, step: 50 }
const xIn = (sc, yr) => sc.pad + (Math.min(Math.max(yr, sc.min), sc.max) - sc.min) * sc.px
const xOf = yr => xIn(NORMAL, yr)
// 对比模式：只显示选中的几条，比例尺自动缩放到刚好装下它们，不用左右滑
const CMP_PAD = 16
const CMP_KEY = 'm_compare_v1'
const TICK_STEPS = [1, 2, 5, 10, 20, 25, 50, 100]
function loadPicked() {
  try {
    const v = JSON.parse(localStorage.getItem(CMP_KEY))
    if (Array.isArray(v)) return v
  } catch { /* 读不到就是空的 */ }
  return []
}
const yearsText = (start, end) => (end - start > 0 ? ` · ${end - start} 年` : '')

// 标签：数据里没有 tags 的条目按类型给默认值
// 侧栏里分两组显示；数据里新出现的标签（如以后的「英国史」）放进「其他」
const TAG_GROUPS = [
  { title: '流派和事件', tags: ['艺术和设计', '建筑', '历史大事件', '艺术相关事件'] },
  { title: '人物', tags: ['艺术家', '其他人物和团体'] },
]
const TAG_ORDER = TAG_GROUPS.flatMap(g => g.tags)
const DEFAULT_ON = ['艺术和设计']
const mvTags = m => m.tags?.length ? m.tags : [m.isEvent ? '历史大事件' : '艺术和设计']
const artTags = a => a.tags?.length ? a.tags : ['艺术家']
const LS_KEY = 'm_tags_v2'   // 2026-11-25 默认改为只选「艺术和设计」，换 key 让旧的选择失效

// 颜色模式（2026-12-08）：art=艺术彩色（流派各自的颜色、事件灰色）；tag=按标签上色
// 每个标签固定一种颜色，勾选别的标签时不变；没写在这里的新标签按名字从备用色里自动挑
const COLOR_KEY = 'm_color_v1'
const LEGEND_KEY = 'm_legend_folded_v1'
const TAG_COLORS = {
  '艺术和设计': '#D0745C', '建筑': '#8A7660', '历史大事件': '#6B7280', '艺术相关事件': '#C79A3A',
  '美国历史': '#3F6FB5', '英国历史': '#8E5AA8', '法国历史': '#2E9A8A',
  '艺术家': '#D58A9C', '其他人物和团体': '#7FA05A',
}
const EXTRA_COLORS = ['#5BA3C9', '#B5823F', '#A05A7A', '#4E8F5A', '#7A6BC0', '#C36A3A']
function tagColor(t) {
  if (TAG_COLORS[t]) return TAG_COLORS[t]
  let h = 0
  for (let i = 0; i < t.length; i++) h = (h * 31 + t.charCodeAt(i)) | 0
  return EXTRA_COLORS[Math.abs(h) % EXTRA_COLORS.length]
}
// 一条有几个标签时：只从已勾选的里挑（图例里找得到），国别历史（××历史）→ 艺术和设计 → 侧栏顺序
const isCountry = t => t.endsWith('历史')
const tagRank = t => (isCountry(t) ? 0 : t === '艺术和设计' ? 1 : 2 + (TAG_ORDER.includes(t) ? TAG_ORDER.indexOf(t) : 99))
function colorByTags(tags, on) {
  const checked = tags.filter(t => on.has(t))
  const pool = checked.length ? checked : tags   // 对比里可能有没勾选标签的条目
  return tagColor([...pool].sort((a, b) => tagRank(a) - tagRank(b))[0])
}
const loadLS = (k, d) => { try { return localStorage.getItem(k) ?? d } catch { return d } }
const saveLS = (k, v) => { try { localStorage.setItem(k, v) } catch { /* 忽略 */ } }

function loadTags() {
  try {
    const v = JSON.parse(localStorage.getItem(LS_KEY))
    if (Array.isArray(v) && v.length) return new Set(v)
  } catch { /* 读不到就用默认 */ }
  return new Set(DEFAULT_ON)
}

export default function MobileView({ movements, artists, glossary }) {
  const [on, setOn] = useState(loadTags)
  const [stack, setStack] = useState([])   // 卡片里点名字会往下钻，可返回
  const [flash, setFlash] = useState(null)
  const [panel, setPanel] = useState(false)   // 右侧标签栏
  const [zoom, setZoom] = useState(null)      // 简介里点了带图的词：{ src, title, page }
  const [glStack, setGlStack] = useState([])  // 名词解释小卡片（可层层点进去，有返回）
  const [search, setSearch] = useState(false)  // 搜索页开着没
  const [query, setQuery] = useState('')       // 上次搜的字，再打开搜索时还在
  const [scope, setScope] = useState('name')   // name=条目（只搜名字），all=全文
  const vRef = useRef(null)      // 上下滚动区（名字列和时间轴一起动）
  const hRef = useRef(null)      // 左右滚动区（只有时间轴）
  const rulerRef = useRef(null)  // 顶部年份刻度，跟着 hRef 横移
  const anchorRef = useRef(null) // 切换标签前记下要固定的那一条，换完放回原位
  const touchedRef = useRef(null) // 最近点过的那一条（开过卡片或点过名字）
  // 对比：normal=平时，pick=勾选要对比的条目，compare=只看选中的几条
  const [mode, setMode] = useState('normal')
  const [picked, setPicked] = useState(loadPicked)   // 选中的条目 id，记在这台手机上
  const pickedBefore = useRef(null)  // 进入勾选时的选择，点「取消」时还原
  const pickFrom = useRef('normal')  // 从哪里进的勾选（平时 / 对比中点了「＋」）
  const normalPos = useRef(null)     // 进对比前平时时间轴的位置，退出时放回去
  const [vw, setVw] = useState(() => window.innerWidth)
  const [colorMode, setColorMode] = useState(() => (loadLS(COLOR_KEY, 'art') === 'tag' ? 'tag' : 'art'))
  const [legendFolded, setLegendFolded] = useState(() => loadLS(LEGEND_KEY, '0') === '1')
  const byTag = colorMode === 'tag'
  useEffect(() => saveLS(COLOR_KEY, colorMode), [colorMode])
  useEffect(() => saveLS(LEGEND_KEY, legendFolded ? '1' : '0'), [legendFolded])

  useEffect(() => {
    try { localStorage.setItem(CMP_KEY, JSON.stringify(picked)) } catch { /* 忽略 */ }
  }, [picked])
  useEffect(() => {
    const onResize = () => setVw(window.innerWidth)
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  useEffect(() => {
    try { localStorage.setItem(LS_KEY, JSON.stringify([...on])) } catch { /* 忽略 */ }
  }, [on])

  // 侧栏分组：固定分组在前，数据里新出现的标签放进「其他」；每个标签带条目数
  const tagGroups = useMemo(() => {
    const count = new Map()
    const add = t => count.set(t, (count.get(t) || 0) + 1)
    for (const m of movements) mvTags(m).forEach(add)
    for (const a of artists) artTags(a).forEach(add)
    const known = new Set(TAG_ORDER)
    const extra = [...count.keys()].filter(t => !known.has(t))
    const groups = extra.length ? [...TAG_GROUPS, { title: '其他', tags: extra }] : TAG_GROUPS
    return groups.map(g => ({ ...g, tags: g.tags.map(t => ({ t, n: count.get(t) || 0 })) }))
  }, [movements, artists])

  const mvMap = useMemo(() => new Map(movements.map(m => [m.id, m])), [movements])
  const artMap = useMemo(() => new Map(artists.map(a => [a.id, a])), [artists])

  // 把流派/人物变成一行（平时和对比共用）
  const mk = useMemo(() => {
    const colorOf = a => {
      if (a.color) return a.color
      const m = (a.movements ?? []).map(id => mvMap.get(id)).find(Boolean)
      return m ? m.color : autoColor(a.id)
    }
    const mvRow = m => ({ key: m.id, kind: m.isEvent ? 'event' : 'mv', name: m.zh, start: m.start, end: m.end, open: !!m.ongoing,
      color: byTag ? colorByTags(mvTags(m), on) : m.isEvent ? EVENT_GRAY : m.color, sel: { type: 'movement', data: m } })
    const personRow = (a, color, nested, keyPrefix = '') => ({ key: keyPrefix + a.id, kind: 'person', nested, name: a.zh,
      start: a.birth, end: a.death, open: !!a.alive, color: byTag ? colorByTags(artTags(a), on) : color, sel: { type: 'artist', data: a } })
    return { colorOf, mvRow, personRow }
  }, [mvMap, byTag, on])

  // 组装行：流派和人物同时显示时，人物缩进排在自己的流派下面；否则一律按开始年份排
  const rows = useMemo(() => {
    const hit = tags => tags.some(t => on.has(t))
    const mvs = movements.filter(m => hit(mvTags(m))).sort((a, b) => a.start - b.start || a.end - b.end)
    const people = artists.filter(a => hit(artTags(a))).sort((a, b) => a.birth - b.birth || a.death - b.death)
    const { colorOf, mvRow, personRow } = mk

    if (!mvs.length || !people.length) {
      return [...mvs.map(mvRow), ...people.map(a => personRow(a, colorOf(a), false))]
        .sort((a, b) => a.start - b.start || a.end - b.end)
    }
    const shownMv = new Set(mvs.map(m => m.id))
    const tops = [
      ...mvs.map(m => ({ start: m.start, end: m.end, m })),
      ...people.filter(a => !(a.movements ?? []).some(id => shownMv.has(id)))
        .map(a => ({ start: a.birth, end: a.death, a })),
    ].sort((x, y) => x.start - y.start || x.end - y.end)
    const out = []
    for (const t of tops) {
      if (t.a) { out.push(personRow(t.a, colorOf(t.a), false)); continue }
      out.push(mvRow(t.m))
      for (const a of people) {
        if ((a.movements ?? []).includes(t.m.id)) out.push(personRow(a, a.color || t.m.color, true, t.m.id + ':'))
      }
    }
    return out
  }, [movements, artists, on, mk])

  // 对比的行：选中的几条按开始年份排（数据里已删掉的跳过）
  const cmpRows = useMemo(() => picked.map(id => {
    const m = mvMap.get(id)
    if (m) return mk.mvRow(m)
    const a = artMap.get(id)
    return a ? mk.personRow(a, mk.colorOf(a), false) : null
  }).filter(Boolean).sort((a, b) => a.start - b.start || a.end - b.end), [picked, mvMap, artMap, mk])

  const comparing = mode === 'compare'
  const onList = TAG_ORDER.concat([...on].filter(t => !TAG_ORDER.includes(t))).filter(t => on.has(t))
  const shown = comparing ? cmpRows : rows

  // 对比时的比例尺：最早开始到最晚结束，两边各留一点，刚好铺满屏宽
  const scale = useMemo(() => {
    if (!comparing || !cmpRows.length) return NORMAL
    const lo = Math.min(...cmpRows.map(r => r.start))
    const hi = Math.max(...cmpRows.map(r => r.end))
    const padY = Math.max(2, (hi - lo) * 0.06)
    const min = lo - padY, max = hi + padY
    const px = (vw - CMP_PAD * 2) / (max - min)
    const step = TICK_STEPS.find(st => st * px >= 44) ?? 100
    return { min, max, px, pad: CMP_PAD, width: vw, step }
  }, [comparing, cmpRows, vw])
  const x = yr => xIn(scale, yr)

  // 进出对比时：保存 / 放回平时时间轴的位置
  const prevMode = useRef(mode)
  useLayoutEffect(() => {
    const prev = prevMode.current
    prevMode.current = mode
    const v = vRef.current, h = hRef.current
    if (!v || !h) return
    if (mode === 'compare' && prev !== 'compare') {
      v.scrollTop = 0
      h.scrollLeft = 0
      if (rulerRef.current) rulerRef.current.style.transform = 'none'
    } else if (mode === 'pick' && prev === 'compare') {
      // 对比中点「显示全部 · 加选」：停在已选那几条附近（要加的一般在附近）
      // 上下：第一条已选的放在屏幕上方约 1/4 处；左右：已选范围短的居中，长的让开头露出来
      const ids = new Set(picked)
      const first = [...v.querySelectorAll('.tl-name')].find(e => ids.has(e.dataset.id))
      if (first) v.scrollTop += first.getBoundingClientRect().top - v.getBoundingClientRect().top - v.clientHeight / 4
      if (cmpRows.length) {
        const x1 = xOf(Math.min(...cmpRows.map(r => r.start))), x2 = xOf(Math.max(...cmpRows.map(r => r.end)))
        const viewW = h.clientWidth
        h.scrollLeft = Math.max(0, x2 - x1 < viewW - 40 ? (x1 + x2) / 2 - viewW / 2 : x1 - 24)
      }
      if (rulerRef.current) rulerRef.current.style.transform = `translateX(${-h.scrollLeft}px)`
    } else if (mode !== 'compare' && prev === 'compare' && normalPos.current) {
      v.scrollTop = normalPos.current.top
      h.scrollLeft = normalPos.current.left
      if (rulerRef.current) rulerRef.current.style.transform = `translateX(${-h.scrollLeft}px)`
    }
  }, [mode]) // eslint-disable-line react-hooks/exhaustive-deps

  function startPick() {
    pickedBefore.current = picked
    pickFrom.current = mode
    setMode('pick')
  }
  function cancelPick() {
    setPicked(pickedBefore.current ?? picked)
    setMode(pickFrom.current === 'compare' && (pickedBefore.current ?? []).length ? 'compare' : 'normal')
  }
  function startCompare() {
    if (mode !== 'compare') normalPos.current = { top: vRef.current?.scrollTop ?? 0, left: hRef.current?.scrollLeft ?? 0 }
    setMode('compare')
  }
  function exitCompare() { setMode('normal') }
  // 对比页底栏「清空对比」：全部取消，回到进对比前的位置
  function clearCompare() { setPicked([]); exitCompare() }
  const togglePick = id => setPicked(p => (p.includes(id) ? p.filter(x => x !== id) : [...p, id]))
  function unpick(id) {
    const next = picked.filter(x => x !== id)
    setPicked(next)
    if (!next.length) exitCompare()
  }

  // 刚打开页面时，时间轴跳到最早的那一条，避免前面一大段空白（之后切换标签不再跳）
  useEffect(() => {
    const el = hRef.current
    if (!el || !rows.length) return
    const first = Math.min(...rows.map(r => r.start))
    el.scrollTo({ left: Math.max(0, xOf(first) - 16) })
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // 记下要固定的那一条：最近点过、且还在屏幕上的那条优先，否则用屏幕最上面那一条
  function captureAnchor() {
    const v = vRef.current
    if (!v) return null
    const { top, bottom } = v.getBoundingClientRect()
    const els = [...v.querySelectorAll('.tl-name')]
    const touched = els.find(e => e.dataset.id === touchedRef.current)
    if (touched) {
      const r = touched.getBoundingClientRect()
      if (r.bottom > top && r.top < bottom) return { id: touched.dataset.id, start: Number(touched.dataset.start), offset: r.top - top }
    }
    for (const el of els) {
      const r = el.getBoundingClientRect()
      if (r.bottom > top + 1) return { id: el.dataset.id, start: Number(el.dataset.start), offset: r.top - top }
    }
    return null
  }

  // 切换标签后：把记下的那一条放回原位；它被隐藏了就找年份最接近的一条。左右位置不动。
  useLayoutEffect(() => {
    const a = anchorRef.current
    const v = vRef.current
    anchorRef.current = null
    if (!a || !v) return
    const els = [...v.querySelectorAll('.tl-name')]
    if (!els.length) return
    const el = els.find(e => e.dataset.id === a.id)
      ?? els.reduce((best, e) => (Math.abs(Number(e.dataset.start) - a.start) < Math.abs(Number(best.dataset.start) - a.start) ? e : best))
    v.scrollTop += el.getBoundingClientRect().top - v.getBoundingClientRect().top - a.offset
  }, [rows])

  // 打开卡片时禁止背后的列表跟着滚
  useEffect(() => {
    const v = stack.length ? 'hidden' : 'auto'
    if (vRef.current) vRef.current.style.overflowY = v
    if (hRef.current) hRef.current.style.overflowX = v
  }, [stack.length])

  function toggle(t) {
    anchorRef.current = captureAnchor()
    setOn(prev => {
      const n = new Set(prev)
      if (n.has(t)) n.delete(t); else n.add(t)
      return n
    })
  }

  // 点名字：时间轴滑到这一条（短的居中，长的让开头露出来），并闪一下高亮
  function locate(r) {
    const el = hRef.current
    if (!el) return
    const viewW = el.clientWidth
    const x1 = x(r.start), x2 = x(r.end)
    const target = x2 - x1 < viewW - 40 ? (x1 + x2) / 2 - viewW / 2 : x1 - 24
    el.scrollTo({ left: Math.max(0, target), behavior: 'smooth' })
    touchedRef.current = r.sel.data.id
    setFlash(r.key)
    setTimeout(() => setFlash(f => (f === r.key ? null : f)), 1200)
  }

  // ── 名词解释 / 条目跳转 ────────────────────────────────
  const resolveRef = useMemo(() => makeResolver(movements, artists, glossary), [movements, artists, glossary])

  // 卡片后面的时间轴滑到那一条（上下 + 左右）并闪一下；那条的标签没勾选就不动
  function locateItem(id) {
    const r = shown.find(row => row.sel.data.id === id)
    const v = vRef.current
    if (!r || !v) return
    const el = v.querySelector(`.tl-name[data-id="${id}"]`)
    if (el) v.scrollTo({ top: v.scrollTop + el.getBoundingClientRect().top - v.getBoundingClientRect().top - 12, behavior: 'smooth' })
    locate(r)
  }
  // 底部卡片的简介里点了 data-ref
  function onRefSheet(id) {
    const r = resolveRef(id)
    if (!r) return
    if (r.type === 'glossary') { setGlStack([r.data]); return }
    push({ type: r.type, data: r.data })
    locateItem(id)
  }
  // 名词解释卡片里再点：名词解释在卡片里换词，流派/人物关掉小卡片、在底部卡片里打开
  function onRefGlossary(id) {
    const r = resolveRef(id)
    if (!r) return
    if (r.type === 'glossary') { setGlStack(st => [...st, r.data]); return }
    setGlStack([])
    push({ type: r.type, data: r.data })
    locateItem(id)
  }

  const open = sel => { touchedRef.current = sel.data.id; setStack([sel]) }
  // 按编号打开（搜索结果、条目链接）：流派/人物弹底部卡片、时间轴滑过去；名词解释弹小卡片
  function openById(id) {
    const r = resolveRef(id)
    if (!r) return false
    setSearch(false)
    if (r.type === 'glossary') { setStack([]); setGlStack([r.data]); return true }
    setGlStack([])
    open({ type: r.type, data: r.data })
    locateItem(id)
    return true
  }
  // 网址里带 #id=编号：打开那一条（名词解释晚一点才读到，读到了再开）
  const [hashId, hashDone] = useHashId()
  useEffect(() => {
    if (!hashId) return
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 跟着网址变（外部来源）
    if (openById(hashId) || glossary.length) hashDone()   // 编号写错就算了
  }, [hashId, resolveRef]) // eslint-disable-line react-hooks/exhaustive-deps
  // 搜索结果的色点：和时间轴上一样的颜色
  const searchColor = useCallback((d, type) => {
    if (type === 'movement') return byTag ? colorByTags(mvTags(d), on) : d.isEvent ? EVENT_GRAY : d.color
    return byTag ? colorByTags(artTags(d), on) : mk.colorOf(d)
  }, [byTag, on, mk])
  const push = sel => setStack(st => [...st, sel])
  const back = () => setStack(st => st.slice(0, -1))
  const close = () => setStack([])
  const cur = stack[stack.length - 1]

  // 时间轴横滑时，刻度跟着移动（刻度在滚动区外面，所以不会跟着上下动）
  const syncRuler = e => {
    if (rulerRef.current) rulerRef.current.style.transform = `translateX(${-e.currentTarget.scrollLeft}px)`
  }

  const ticks = []
  for (let y = Math.ceil(scale.min / scale.step) * scale.step; y <= scale.max; y += scale.step) ticks.push(y)
  const majorEvery = comparing ? scale.step * 5 : 100
  // 对比时网格竖线跟着刻度走（平时用 CSS 里写好的每 50 年一条）
  const gridStyle = comparing && ticks.length
    ? { backgroundSize: `${scale.step * scale.px}px 100%`, backgroundPosition: `${x(ticks[0])}px 0` }
    : undefined
  const cmpIcon = (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <path d="M4 7h9M4 12h16M4 17h6" />
    </svg>
  )

  return (
    <div className={'m-app' + (mode !== 'normal' ? ' picking' : '')}>
      <header className="m-header">
        {comparing ? (
          <>
            <div className="m-head-row">
              <div className="m-title">对比</div>
              <button className="m-text-btn" onClick={exitCompare}>退出对比</button>
            </div>
            <div className="m-chips">
              {cmpRows.map(r => (
                <span key={r.key} className="m-chip">
                  <i style={{ background: r.color }} />{r.name}
                  <button onClick={() => unpick(r.sel.data.id)} aria-label={'去掉' + r.name}>×</button>
                </span>
              ))}
            </div>
          </>
        ) : (
        <>
        <div className="m-head-row">
          <div className="m-title">{mode === 'pick' ? '选择要对比的条目' : '知识时间轴'}</div>
          <div className="m-head-btns">
          {mode === 'normal' && (
            <button className="m-tag-btn" onClick={() => setSearch(true)} aria-label="搜索">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
            </button>
          )}
          {mode === 'normal' && (
            <button className="m-tag-btn" onClick={picked.length >= 2 ? startCompare : startPick} aria-label="对比">
              {cmpIcon}
              {picked.length > 0 && <span className="m-tag-count">{picked.length}</span>}
            </button>
          )}
          <button className="m-tag-btn" onClick={() => setPanel(true)} aria-label="选择标签">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z" />
              <circle cx="7.5" cy="7.5" r="1.5" />
            </svg>
            <span className="m-tag-count">{on.size}</span>
          </button>
          </div>
        </div>
        {byTag && on.size ? (
          // 按标签上色时，这一行变成图例：色块＋名字，点一下收起成一排色点
          <div className={'m-on m-legend' + (legendFolded ? ' folded' : '')} onClick={() => setLegendFolded(f => !f)}
            role="button" aria-label={legendFolded ? '展开图例' : '收起图例'}>
            {mode === 'pick' && '点名字勾选 · '}
            {onList.map(t => (
              <span key={t} className="m-legend-item" title={t}>
                <i style={{ background: tagColor(t) }} />{!legendFolded && t}
              </span>
            ))}
            <span className="m-on-n"> · {rows.length} 条</span>
          </div>
        ) : (
        <div className="m-on" onClick={() => setPanel(true)}>
          {mode === 'pick' && '点名字勾选 · '}
          {on.size ? onList.join('、') : '未选标签'}
          <span className="m-on-n"> · {rows.length} 条</span>
        </div>
        )}
        </>
        )}
      </header>

      <div className="tl-ruler">
        <div className="tl-axis" ref={rulerRef} style={{ width: scale.width }}>
          {ticks.map(y => (
            <span key={y} className={'tl-tick' + (y % majorEvery === 0 ? ' major' : '')} style={{ left: x(y) }}>{y}</span>
          ))}
        </div>
      </div>

      {/* 上下滚动区里叠两层：下层是全宽、可左右滑的时间轴；上层是名字，只跟着上下动、不跟着左右滑 */}
      <div className="tl-v" ref={vRef}>
        {shown.length === 0 && <div className="tl-empty">没有选中的标签，点右上角的标签图标来选</div>}
        <div className="tl-body">
          <div className="tl-h" ref={hRef} onScroll={syncRuler}>
            <div style={{ width: scale.width }}>
              {shown.map(r => {
                const x1 = x(r.start)
                const w = Math.max(x(r.end) - x1, r.kind === 'event' ? 5 : 4)
                return (
                  <div key={r.key} style={gridStyle}
                    onClick={() => (mode === 'pick' ? togglePick(r.sel.data.id) : open(r.sel))}
                    className={`tl-track ${r.kind}${flash === r.key ? ' flash' : ''}`}>
                    <span className="tl-bar" style={{ left: x1, width: w, background: r.color }} />
                  </div>
                )
              })}
            </div>
          </div>
          <div className="tl-names">
            {shown.map(r => {
              const isPicked = mode === 'pick' && picked.includes(r.sel.data.id)
              return (
              <div key={r.key} data-id={r.sel.data.id} data-start={r.start}
                className={`tl-name ${r.kind}${r.nested ? ' nested' : ''}`}>
                <button className={'tl-name-btn' + (flash === r.key ? ' flash' : '') + (isPicked ? ' picked' : '')}
                  onClick={() => (mode === 'pick' ? togglePick(r.sel.data.id) : locate(r))}>
                  {mode === 'pick' && <span className={'tl-pick' + (isPicked ? ' on' : '')} aria-hidden="true" />}
                  {r.name}
                  <span className="tl-name-yr">{spanText(r.start, r.end, r.open)}{comparing && yearsText(r.start, r.end)}</span>
                </button>
              </div>
              )
            })}
          </div>
        </div>
      </div>

      {comparing && (
        <div className="m-pickbar">
          <span className="m-pickbar-n">对比 {cmpRows.length} 条</span>
          <button className="m-text-btn" onClick={clearCompare}>清空对比</button>
          <button className="m-pickbar-go" onClick={startPick}>显示全部 · 加选</button>
        </div>
      )}

      {mode === 'pick' && (
        <div className="m-pickbar">
          <span className="m-pickbar-n">已选 {picked.length} 条</span>
          {picked.length > 0 && <button className="m-text-btn" onClick={() => setPicked([])}>清空</button>}
          <button className="m-text-btn" onClick={cancelPick}>取消</button>
          <button className="m-pickbar-go" disabled={picked.length < 2} onClick={startCompare}>开始对比</button>
        </div>
      )}

      {panel && (
        <>
          <div className="m-overlay" onClick={() => setPanel(false)} />
          <aside className="m-panel" role="dialog" aria-label="标签">
            <div className="m-panel-head">
              <span>显示哪些</span>
              <button className="m-sheet-btn close" onClick={() => setPanel(false)} aria-label="关闭">×</button>
            </div>
            <div className="m-panel-body">
              <div className="m-color-row">
                <span>颜色</span>
                <div className="m-seg" role="radiogroup" aria-label="颜色">
                  <button role="radio" aria-checked={!byTag} className={!byTag ? 'on' : ''} onClick={() => setColorMode('art')}>艺术彩色</button>
                  <button role="radio" aria-checked={byTag} className={byTag ? 'on' : ''} onClick={() => setColorMode('tag')}>按标签</button>
                </div>
              </div>
              {tagGroups.map(g => (
                <section key={g.title}>
                  <h3>{g.title}</h3>
                  {g.tags.map(({ t, n }) => (
                    <button key={t} className={'m-panel-item' + (on.has(t) ? ' on' : '')} onClick={() => toggle(t)}>
                      <span className="m-check" aria-hidden="true">
                        {on.has(t) && <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M2.5 6.2 5 8.6l4.5-5" /></svg>}
                      </span>
                      <span className="m-panel-name">{t}</span>
                      {byTag && <i className="m-panel-dot" style={{ background: tagColor(t) }} />}
                      <span className="m-panel-n">{n}</span>
                    </button>
                  ))}
                </section>
              ))}
            </div>
          </aside>
        </>
      )}

      {cur && (
        <>
          <div className="m-overlay" onClick={close} />
          <div className="m-sheet" role="dialog">
            <div className="m-sheet-bar">
              {stack.length > 1
                ? <button className="m-sheet-btn" onClick={back}>‹ 返回</button>
                : <span />}
              <div className="m-sheet-right">
                <button className={'m-cmp-btn' + (picked.includes(cur.data.id) ? ' on' : '')}
                  onClick={() => (comparing && picked.includes(cur.data.id) ? (unpick(cur.data.id), close()) : togglePick(cur.data.id))}>
                  {picked.includes(cur.data.id) ? (comparing ? '移出对比' : '✓ 已加入对比') : '＋ 加入对比'}
                </button>
                <button className="m-sheet-btn close" onClick={close} aria-label="关闭">×</button>
              </div>
            </div>
            <div className="m-sheet-body" key={cur.data.id} onClick={openImageLink}>
              <ViewStyleContext.Provider value={sMobile}>
              <RefContext.Provider value={{ resolve: resolveRef, onRef: onRefSheet }}>
                {cur.type === 'movement'
                  ? <MovementView data={cur.data} artists={artists}
                      onPickArtist={a => push({ type: 'artist', data: a })} />
                  : <ArtistView data={cur.data} movements={movements}
                      onPickMovement={m => push({ type: 'movement', data: m })} />}
              </RefContext.Provider>
              </ViewStyleContext.Provider>
            </div>
          </div>
        </>
      )}

      {search && (
        <MobileSearch movements={movements} artists={artists} glossary={glossary} colorOf={searchColor}
          query={query} setQuery={setQuery} scope={scope} setScope={setScope}
          onPick={openById} onClose={() => setSearch(false)} />
      )}

      {glStack.length > 0 && (
        <GlossaryCard variant="modal" stack={glStack} resolve={resolveRef}
          onRef={onRefGlossary}
          onBack={() => setGlStack(st => st.slice(0, -1))}
          onClose={() => setGlStack([])}
          onImage={setZoom} />
      )}

      {zoom && <ImageViewer {...zoom} onClose={() => setZoom(null)} />}
    </div>
  )

  // 简介里带图的链接（<a data-img>）在页面里弹大图，不跳出去
  function openImageLink(e) {
    const a = e.target.closest('a[data-img]')
    if (!a) return
    e.preventDefault()
    setZoom({ src: a.dataset.img, title: a.textContent, page: a.dataset.src })
  }
}
