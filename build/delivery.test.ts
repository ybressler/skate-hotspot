import { describe, expect, it } from 'vitest'
import { beaconToken, contentSecurityPolicy, injectBeacon } from './delivery.ts'

const HTML = '<html><body><div id="root"></div>\n  </body></html>'
const TOKEN = '0123456789abcdef0123456789abcdef'

describe('Cloudflare Web Analytics in the public build', () => {
  it('adds nothing without a token', () => {
    expect(injectBeacon(HTML, beaconToken(undefined))).toBe(HTML)
    expect(injectBeacon(HTML, beaconToken(''))).toBe(HTML)
    expect(contentSecurityPolicy(undefined, null)).not.toContain('cloudflareinsights')
  })

  it('adds the beacon and exactly its two origins with a valid token', () => {
    const html = injectBeacon(HTML, beaconToken(TOKEN))
    expect(html).toContain(
      `<script defer src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon='{"token":"${TOKEN}"}'></script>`,
    )
    expect(html.indexOf('beacon.min.js')).toBeLessThan(html.indexOf('</body>'))
    const csp = contentSecurityPolicy(undefined, beaconToken(TOKEN))
    expect(csp).toContain("script-src 'self' https://static.cloudflareinsights.com;")
    expect(csp).toContain("connect-src 'self' https://cloudflareinsights.com;")
    expect(csp).toContain("default-src 'self';")
    expect(csp).not.toContain('unsafe')
  })

  it.each([TOKEN.toUpperCase(), TOKEN.slice(1), `${TOKEN}0`, `'><script>alert(1)</script>`, `${TOKEN.slice(0, 31)}"`])('refuses the token %s', (raw) => {
    expect(beaconToken(raw)).toBeNull()
    expect(injectBeacon(HTML, beaconToken(raw))).toBe(HTML)
  })

  it('allows the collection server alongside the beacon', () => {
    const csp = contentSecurityPolicy('https://skaterpain-collect.example.workers.dev', TOKEN)
    expect(csp).toContain("connect-src 'self' https://skaterpain-collect.example.workers.dev https://cloudflareinsights.com;")
    expect(contentSecurityPolicy('http://plain.example', null)).toContain("connect-src 'self';")
  })
})
