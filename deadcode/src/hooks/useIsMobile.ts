import { useEffect, useState } from 'react'

/**
 * True on phones and other small touch screens.
 *
 * The portrait rule covers normal phones; the short-viewport rule covers
 * phones held sideways, where the CSS width can exceed 820px.
 */
const MOBILE_QUERY = '(max-width: 820px), (pointer: coarse) and (max-height: 620px)'

export function useIsMobile(): boolean {
  const [mobile, setMobile] = useState(() =>
    typeof window === 'undefined' ? false : window.matchMedia(MOBILE_QUERY).matches,
  )

  useEffect(() => {
    const query = window.matchMedia(MOBILE_QUERY)
    const update = () => setMobile(query.matches)
    update()
    query.addEventListener('change', update)
    return () => query.removeEventListener('change', update)
  }, [])

  return mobile
}
