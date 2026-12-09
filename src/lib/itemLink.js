import { useEffect, useState } from 'react'

// 条目专属链接（2026-12-09）：网址后面加 #id=编号，打开就直接弹出那一条
//   流派/事件 mvNN、人物 arNN、名词解释 glNN，例：https://art-timeline.moncar8012.workers.dev/#id=mv84
export function readHashId() {
  const m = /^#id=([A-Za-z0-9_-]+)$/.exec(window.location.hash)
  return m ? m[1] : null
}

// 处理完就把 #id 去掉，下次再点同一个链接还能触发
export function clearHash() {
  if (window.location.hash) history.replaceState(null, '', window.location.pathname + window.location.search)
}

// 返回 [待打开的编号, 处理完调用的函数]；页面开着时网址里的 #id 改了也会收到
export function useHashId() {
  const [id, setId] = useState(readHashId)
  useEffect(() => {
    const f = () => setId(readHashId())
    window.addEventListener('hashchange', f)
    return () => window.removeEventListener('hashchange', f)
  }, [])
  return [id, () => { setId(null); clearHash() }]
}
