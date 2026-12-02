// 维基图片换尺寸：数据里存的是 1920px 缩略图或原图，手机看大图时按需换小，省流量、加载快。
// 缩略图地址 …/thumb/a/ab/名.jpg/1920px-名.jpg → 把 1920px 换成目标宽度
// 原图地址   …/wikipedia/commons/a/ab/名.jpg  → …/thumb/a/ab/名.jpg/1280px-名.jpg
// 不是维基的图、认不出的格式原样返回。换完的地址打不开时，ImageViewer 会退回原地址。
const THUMB_RE = /\/(\d+)px-([^/]+)$/
const ORIG_RE = /^(https:\/\/upload\.wikimedia\.org\/wikipedia\/[a-z]+\/)([0-9a-f]\/[0-9a-f]{2}\/)([^/]+\.(?:jpe?g|png))$/i

export function wikiSized(url, width) {
  if (!url || !/wikimedia\.org\//.test(url)) return url
  if (url.includes('/thumb/') && THUMB_RE.test(url)) {
    return url.replace(THUMB_RE, (m, w, name) => (Number(w) > width ? `/${width}px-${name}` : m))
  }
  const m = url.match(ORIG_RE)
  if (m) return `${m[1]}thumb/${m[2]}${m[3]}/${width}px-${m[3]}`
  return url
}
