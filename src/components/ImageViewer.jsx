import { useState } from 'react'
import { wikiSized } from '../lib/wikiImg'

// 全屏看大图：半透明背景，× 贴在图片右上角，图片下方深色栏写作品名和来源。
// 手机视图里简介的带图链接、两端的「代表作」缩略图都用它。
// 加载（2026-12-02）：图片区一开始就占满屏宽，名字栏固定在下面，不会和「加载中」叠在一起；
// 先显示小图（代表作的缩略图，或维基 330px），1280px 大图下载好后淡入盖上；
// 1280px 打不开时退回数据里的原地址。
export default function ImageViewer({ src, thumb, title, page, onClose }) {
  const sized = wikiSized(src, 1280)
  const small = thumb || wikiSized(src, 330)
  const [big, setBig] = useState(sized)
  const [state, setState] = useState('loading')
  const [smallOk, setSmallOk] = useState(false)
  const [smallErr, setSmallErr] = useState(small === src)

  function onBigError() {
    if (big !== src) setBig(src)
    else setState('error')
  }

  const showSmall = !smallErr && state !== 'error'
  return (
    <div className="m-viewer" onClick={onClose} role="dialog" aria-label={title}>
      <div className="m-viewer-box">
        <div className={'m-viewer-stage' + (state === 'ok' || smallOk ? '' : ' empty')}>
          {showSmall && (
            <img src={small} alt="" aria-hidden="true"
              className={'m-viewer-small' + (smallOk ? ' on' : '') + (state === 'ok' ? ' under' : '')}
              onLoad={() => setSmallOk(true)} onError={() => setSmallErr(true)} />
          )}
          {state !== 'error' && (
            <img key={big} src={big} alt={title}
              className={'m-viewer-big' + (state === 'ok' ? ' on' : '')}
              onLoad={() => setState('ok')} onError={onBigError} />
          )}
          {state === 'loading' && <div className="m-viewer-msg">加载中…</div>}
          {state === 'error' && <div className="m-viewer-msg">图片打不开</div>}
          <button className="m-viewer-close" aria-label="关闭">×</button>
        </div>
        <div className="m-viewer-cap" onClick={e => e.stopPropagation()}>
          <span>{title}</span>
          {page && <a href={page} target="_blank" rel="noreferrer">来源 ↗&#xFE0E;</a>}
        </div>
      </div>
    </div>
  )
}
