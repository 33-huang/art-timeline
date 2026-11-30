import { createContext } from 'react'

// 简介里 data-ref 链接用：resolve(编号) 查条目，onRef(编号, 位置) 处理点击。
// 手机视图和电脑版各自传入自己的 onRef；没传时链接照样显示样式，点了没反应。
export const RefContext = createContext({ resolve: null, onRef: null })
