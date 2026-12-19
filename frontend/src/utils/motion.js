const pointerMotion = '(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)'
const samples = new WeakMap()
const clamp = (value, limit) => Math.max(-limit, Math.min(limit, value))

function canFollowPointer(event) {
  return event.pointerType === 'mouse' && window.matchMedia(pointerMotion).matches
}

export function magnetize(event) {
  if (!canFollowPointer(event)) return
  const button = event.currentTarget
  // Measure the unshifted hit target, so the effect never moves the button out from under the pointer.
  const bounds = button.getBoundingClientRect()
  button.style.setProperty('--magnet-x', `${clamp((event.clientX - bounds.left - bounds.width / 2) * .08, 4)}px`)
  button.style.setProperty('--magnet-y', `${clamp((event.clientY - bounds.top - bounds.height / 2) * .12, 3)}px`)
}

export function tiltIllustration(event) {
  if (!canFollowPointer(event)) return
  const { currentTarget: stage, clientX: x, clientY: y, timeStamp: time } = event
  const previous = samples.get(stage)
  window.clearTimeout(previous?.rest)
  const rest = window.setTimeout(() => resetPointerMotion({ currentTarget: stage }), 120)
  samples.set(stage, { x, y, time, rest })
  if (!previous) return
  const elapsed = Math.max(16, time - previous.time)
  stage.style.setProperty('--tilt-x', `${clamp((previous.y - y) / elapsed, 2)}deg`)
  stage.style.setProperty('--tilt-y', `${clamp((x - previous.x) / elapsed, 2)}deg`)
}

export function resetPointerMotion({ currentTarget: element }) {
  window.clearTimeout(samples.get(element)?.rest)
  samples.delete(element)
  for (const property of ['--magnet-x', '--magnet-y', '--tilt-x', '--tilt-y']) {
    element.style.removeProperty(property)
  }
}
