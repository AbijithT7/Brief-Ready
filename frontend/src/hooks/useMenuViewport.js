import { useLayoutEffect } from 'react'

export function useMenuViewport(open, triggerRef, menuRef, preferAbove = false) {
  useLayoutEffect(() => {
    if (!open || !triggerRef.current || !menuRef.current) return
    const trigger = triggerRef.current
    const menu = menuRef.current
    const gutter = 8
    const viewport = window.visualViewport

    function place() {
      const anchor = trigger.getBoundingClientRect()
      const viewportLeft = viewport?.offsetLeft ?? 0
      const viewportTop = viewport?.offsetTop ?? 0
      const viewportRight = viewportLeft + (viewport?.width ?? document.documentElement.clientWidth)
      const viewportBottom = viewportTop + (viewport?.height ?? document.documentElement.clientHeight)
      const above = anchor.top - viewportTop - 2 * gutter
      const below = viewportBottom - anchor.bottom - 2 * gutter
      const opensAbove = preferAbove && (above >= menu.scrollHeight || above >= below)
      menu.dataset.side = opensAbove ? 'above' : 'below'
      menu.style.setProperty('--menu-available', `${Math.max(0, opensAbove ? above : below)}px`)
      menu.style.setProperty('--menu-shift', '0px')
      const bounds = menu.getBoundingClientRect()
      const left = Math.max(viewportLeft + gutter, Math.min(bounds.left, viewportRight - gutter - bounds.width))
      menu.style.setProperty('--menu-shift', `${left - bounds.left}px`)
      const origin = Math.max(0, Math.min(bounds.width, anchor.left + anchor.width / 2 - left))
      menu.style.setProperty('--menu-origin', `${origin}px`)
    }

    place()
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, { passive: true })
    viewport?.addEventListener('resize', place)
    viewport?.addEventListener('scroll', place)
    return () => {
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', place)
      viewport?.removeEventListener('resize', place)
      viewport?.removeEventListener('scroll', place)
    }
  }, [open, triggerRef, menuRef, preferAbove])
}
