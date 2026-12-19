import { useRef, useState } from 'react'

const HOLD_TIME = 700

export default function HoldConfirmButton({ children, disabled, onConfirm, describedBy }) {
  const start = useRef(null)
  const [holding, setHolding] = useState(false)

  function cancel() {
    start.current = null
    setHolding(false)
  }

  return (
    <button type="button" className="button destructive small hold-confirm" disabled={disabled}
      aria-describedby={describedBy}
      data-holding={holding}
      style={{ '--hold-time': `${HOLD_TIME}ms` }}
      onPointerDown={event => {
        if (!event.isPrimary || event.button !== 0) return
        start.current = event.timeStamp
        setHolding(true)
      }}
      onPointerUp={event => {
        const accepted = start.current !== null && event.timeStamp - start.current >= HOLD_TIME
        cancel()
        if (accepted) onConfirm()
      }}
      onPointerLeave={cancel}
      onPointerCancel={cancel}
      onBlur={cancel}
      onContextMenu={event => { if (start.current !== null) event.preventDefault() }}
      onClick={event => {
        // Keyboard and assistive technology activate the confirmed action without a timed gesture.
        if (event.detail === 0) onConfirm()
      }}>
      {children}
    </button>
  )
}
