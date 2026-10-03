import { useEffect, useRef, useState } from 'react'

export function useReveal<T extends HTMLElement>(options?: IntersectionObserverInit) {
  const ref = useRef<T | null>(null)
  // Content must remain available even when the observer is unavailable.
  // Do not use the OS motion preference here: this landing has an explicit
  // animation design and must behave consistently across supported devices.
  const [inView, setInView] = useState(() => !('IntersectionObserver' in window))
  // Las opciones se leen solo al montar, como antes.
  const optionsRef = useRef(options)

  useEffect(() => {
    const node = ref.current
    if (!node || !('IntersectionObserver' in window)) return

    const revealFallback = window.setTimeout(() => setInView(true), 900)
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setInView(true)
          observer.disconnect()
        }
      },
      { threshold: 0.15, rootMargin: '0px 0px -15% 0px', ...optionsRef.current },
    )
    observer.observe(node)
    return () => {
      window.clearTimeout(revealFallback)
      observer.disconnect()
    }
  }, [])

  return { ref, inView }
}
