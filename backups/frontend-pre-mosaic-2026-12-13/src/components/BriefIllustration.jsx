import { useEffect, useRef } from 'react'

// Draw the source and brief on parallel isometric planes. All coordinates below
// are in document space until the context is restored for the callouts.
function draw(ctx) {
  const w = 178
  const h = 197
  const fold = 22
  function line(points, color, width = 1) {
    ctx.beginPath()
    for (const [i, [x, y]] of points.entries()) {
      if (i === 0) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    }
    ctx.strokeStyle = color
    ctx.lineWidth = width
    ctx.stroke()
  }
  function sheetPath() {
    ctx.beginPath()
    ctx.moveTo(0, 0)
    ctx.lineTo(w - fold, 0)
    ctx.lineTo(w, fold)
    ctx.lineTo(w, h)
    ctx.lineTo(0, h)
    ctx.closePath()
  }
  function sheet(depth, palette, type) {
    ctx.save()
    ctx.transform(.96, .345, -.77, .48, 243, 22 + depth)
    ctx.save()
    ctx.translate(3.3, 4.2)
    sheetPath()
    ctx.fillStyle = palette.edge
    ctx.fill()
    ctx.restore()
    sheetPath()
    const surface = ctx.createLinearGradient(0, 0, w, h)
    surface.addColorStop(0, palette.top)
    surface.addColorStop(1, palette.bottom)
    ctx.fillStyle = surface
    ctx.fill()
    ctx.strokeStyle = palette.border
    ctx.lineWidth = 1.3
    ctx.stroke()
    const ink = palette.ink
    line([[w - fold, 0], [w - fold, fold], [w, fold]], palette.border)
    if (type === 'brief') {
      ctx.fillStyle = '#344969'
      ctx.fillRect(17, 18, 10, 10)
      ctx.font = 'bold 8px monospace'
      ctx.fillText('BRIEFREADY', 33, 26)
      ctx.font = 'bold 19px Georgia'
      ctx.fillText('Project brief', 17, 54)
      line([[17, 65], [w - 17, 65]], ink, 1)
      for (const [index, length] of [89, 111, 76, 98].entries()) {
        const y = 80 + index * 22
        ctx.fillStyle = index === 0 ? '#a8bce3' : '#e2e7ef'
        ctx.fillRect(16, y - 5, 12, 12)
        line([[19, y], [22, y + 3], [26, y - 2]], '#53698c', 1.3)
        ctx.fillStyle = ink
        ctx.fillRect(37, y - 2, length, 2.5)
        ctx.fillStyle = '#b7c2d3'
        ctx.fillRect(37, y + 4, length * .66, 1.8)
      }
      line([[17, 170], [w - 17, 170]], '#b1bfd4')
      ctx.fillStyle = '#91a4c3'
      ctx.fillRect(17, 180, 36, 2)
      ctx.fillRect(140, 180, 18, 2)
    } else {
      for (let y = 24; y < 178; y += 12) {
        ctx.fillStyle = type === 'source' && y === 144 ? '#b3c8fa' : ink
        ctx.fillRect(17, y, (y / 12) % 3 === 0 ? 89 : 135, y === 144 ? 5 : 2)
      }
    }
    ctx.restore()
  }
  const blue = '#839dc8'
  ctx.save()
  ctx.setLineDash([3, 5])
  for (const [x, y] of [[91.5, 116.6], [243, 22], [398, 76], [262, 178]]) {
    line([[x, y], [x, y + 76]], '#7189ad', .8)
  }
  line([[48, 188], [239, 260], [454, 126]], '#526e98', .7)
  ctx.restore()
  sheet(69, { top: '#45628d', bottom: '#30496d', edge: '#233951', border: '#7994be', ink: '#849abd' }, 'source')
  sheet(38, { top: '#adc3e5', bottom: '#859ec5', edge: '#6e89ad', border: '#ccdcf5', ink: '#667fa6' }, 'notes')
  sheet(0, { top: '#fbfcf9', bottom: '#e3eaf3', edge: '#abbad0', border: '#eef4fe', ink: '#7e91ae' }, 'brief')
  function callout(label, x, y, points) {
    line(points, blue, .9)
    const [anchor] = points
    ctx.beginPath()
    ctx.arc(...anchor, 2.5, 0, 2 * Math.PI)
    ctx.fillStyle = '#d0ddff'
    ctx.fill()
    ctx.fillStyle = '#b8c9e7'
    ctx.font = '10px monospace'
    ctx.fillText(label, x, y)
  }
  callout('PROJECT BRIEF', 390, 39, [[369, 67], [387, 49], [465, 49]])
  callout('SOURCE TEXT', 17, 221, [[115, 190], [91, 210], [17, 210]])
}

export default function BriefIllustration() {
  const ref = useRef(null)
  useEffect(() => {
    const canvas = ref.current
    function paint() {
      const bounds = canvas.getBoundingClientRect()
      const ratio = Math.min(window.devicePixelRatio || 1, 3)
      canvas.width = Math.round(bounds.width * ratio)
      canvas.height = Math.round(bounds.height * ratio)
      if (!bounds.width || !bounds.height) return
      const ctx = canvas.getContext('2d')
      if (!ctx) return
      const scale = Math.min(canvas.width / 490, canvas.height / 268)
      ctx.setTransform(scale, 0, 0, scale, (canvas.width - 490 * scale) / 2, (canvas.height - 268 * scale) / 2)
      draw(ctx)
    }
    paint()
    const observer = new ResizeObserver(paint)
    observer.observe(canvas)
    return () => observer.disconnect()
  }, [])
  return <div className="hero-figure" aria-hidden="true"><canvas ref={ref} /></div>
}
