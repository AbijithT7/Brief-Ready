import { layoutPixels } from '../utils/pixelFont'

export default function PixelHeading({ children, lines }) {
  if (Array.isArray(lines) && lines.length) {
    const laid = lines.map(line => layoutPixels(line))
    const maxWidth = Math.max(...laid.map(item => item.width + 1))
    return (
      <>
        <span className="sr-only">{lines.join(' ')}</span>
        <span className="pixel-lines" aria-hidden="true">
          {laid.map((item, idx) => {
            const vw = item.width + 1
            const vh = item.height + 1
            return (
              <svg
                key={idx}
                className="pixel-line-svg"
                viewBox={`-0.5 -0.5 ${vw} ${vh}`}
                style={{ '--w': vw, '--wmax': maxWidth }}
                focusable="false"
              >
                {item.glyphs.flatMap((g, gi) =>
                  g.cells.map(([x, y], ci) => (
                    <rect key={`${gi}-${ci}`} x={x + 0.06} y={y + 0.06} width={0.86} height={0.86} rx={0.14} fill="currentColor" />
                  ))
                )}
              </svg>
            )
          })}
        </span>
      </>
    )
  }

  const text = String(children)
  if (text.length > 36 || /[^\x20-\x7E]/.test(text)) {
    return <span className="readable-heading">{text}</span>
  }
  const { width, height, glyphs } = layoutPixels(text)
  return (
    <span className="pixel-heading" aria-label={text}>
      <svg aria-hidden="true" viewBox={`0 0 ${width} ${height}`} style={{ width: `${width / 8}em` }} focusable="false">
        {glyphs.flatMap((g, gi) =>
          g.cells.map(([x, y], ci) => (
            <rect key={`${gi}-${ci}`} x={x} y={y} width=".85" height=".85" rx=".12" fill="currentColor" />
          ))
        )}
      </svg>
    </span>
  )
}
