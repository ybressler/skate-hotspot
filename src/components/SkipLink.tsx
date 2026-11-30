/**
 * First focusable element on the page: jumps keyboard users past the header to the
 * current section. It focuses the target directly instead of changing the URL hash,
 * because the hash selects the section.
 */
export function SkipLink({ target, label = 'Skip to content' }: { target: string; label?: string }) {
  return (
    <a
      className="skip-link"
      href={`#${target}`}
      onClick={(e) => {
        e.preventDefault()
        const el = document.getElementById(target)
        if (!el) return
        if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '-1')
        el.focus()
        el.scrollIntoView({ block: 'start' })
      }}
    >
      {label}
    </a>
  )
}
