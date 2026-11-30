// 用本机的无头 Chrome 按步骤操作页面并截图（验证交互、给作品集截图用）。
// 用法：node scripts/shot.mjs <网址> <输出文件夹> [--desktop] "<第1步 JS>" "<第2步 JS>" ...
//   默认手机尺寸 390×844（2 倍图）；--desktop 用 1280×800。
//   每一步是在页面里执行的一段 JS（可以返回 Promise）；开始前和每步之后各截一张 s0.png、s1.png…
//   某一步返回值不是 undefined 就打印出来，出错会打印错误信息。
import { spawn } from 'node:child_process'
import { writeFileSync, mkdirSync } from 'node:fs'

const args = process.argv.slice(2)
const desktop = args.includes('--desktop')
const [url, outDir, ...steps] = args.filter(a => a !== '--desktop')
mkdirSync(outDir, { recursive: true })
const port = 9300 + Math.floor(Math.random() * 500)
const chrome = spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${outDir}/.prof`, '--no-first-run', 'about:blank'],
  { stdio: 'ignore' })
const sleep = ms => new Promise(r => setTimeout(r, ms))
let ws
for (let i = 0; i < 40 && !ws; i++) {
  try {
    const list = await (await fetch(`http://127.0.0.1:${port}/json`)).json()
    const page = list.find(t => t.type === 'page')
    if (page) ws = new WebSocket(page.webSocketDebuggerUrl)
  } catch { /* Chrome 还没起来 */ }
  if (!ws) await sleep(250)
}
await new Promise(r => (ws.onopen = r))
let id = 0
const pending = new Map(), errors = []
ws.onmessage = e => {
  const m = JSON.parse(e.data)
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id) }
  if (m.method === 'Runtime.exceptionThrown') errors.push(JSON.stringify(m.params.exceptionDetails).slice(0, 300))
}
const send = (method, params = {}) => new Promise(r => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })) })
await send('Runtime.enable')
await send('Emulation.setDeviceMetricsOverride', desktop
  ? { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false }
  : { width: 390, height: 844, deviceScaleFactor: 2, mobile: true })
await send('Emulation.setTouchEmulationEnabled', { enabled: !desktop })
await send('Page.navigate', { url })
await sleep(3500)
let n = 0
for (const st of ['', ...steps]) {
  if (st) {
    const r = await send('Runtime.evaluate', { expression: st, awaitPromise: true })
    const ex = r.result?.exceptionDetails
    if (ex) errors.push(`第 ${n} 步出错：` + (ex.exception?.description || ex.text || '').slice(0, 300))
    else if (r.result?.result?.value !== undefined) console.log(`第 ${n} 步：`, r.result.result.value)
    await sleep(700)
  }
  const s = await send('Page.captureScreenshot', { format: 'png' })
  writeFileSync(`${outDir}/s${n++}.png`, Buffer.from(s.result.data, 'base64'))
}
console.log(errors.length ? '错误：\n' + errors.join('\n') : '没有错误')
ws.close(); chrome.kill()
