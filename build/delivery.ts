import type { HtmlTagDescriptor, Plugin, ResolvedConfig } from 'vite'

/**
 * Build-time hardening for the public site (`vite build --mode pages`).
 *
 * GitHub Pages can't send HTTP headers, so the Content Security Policy goes in a
 * <meta http-equiv> tag. It is only added to the Pages build: Vite's dev server and
 * the single-file build (`--mode single`) rely on inline scripts.
 */
export function delivery(mode: string): Plugin[] {
  if (mode !== 'pages') return []
  return [cspPlugin(), fontPreloadPlugin(), analyticsPlugin()]
}

/**
 * A Cloudflare Web Analytics site token (VITE_CF_BEACON_TOKEN): 32 lowercase hex
 * characters. It is written into the HTML, so anything else is refused.
 */
export function beaconToken(raw: string | undefined): string | null {
  return raw && /^[0-9a-f]{32}$/.test(raw) ? raw : null
}

/**
 * Adds Cloudflare's Web Analytics beacon before </body>, as Cloudflare documents it
 * for sites it doesn't proxy. It counts visits without cookies or personal data.
 */
export function injectBeacon(html: string, token: string | null): string {
  if (!token) return html
  const tag = `<script defer src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon='{"token":"${token}"}'></script>`
  return html.replace('</body>', `  ${tag}\n  </body>`)
}

/**
 * The policy, with the optional contributions endpoint (VITE_COLLECT_URL) allowed for
 * fetch, and Cloudflare's analytics script and its reporting endpoint when a beacon
 * token is set. Nothing else is loosened.
 */
export function contentSecurityPolicy(collectUrl?: string, beacon?: string | null): string {
  let collectOrigin = ''
  if (collectUrl) {
    try {
      const u = new URL(collectUrl)
      if (u.protocol === 'https:') collectOrigin = ` ${u.origin}`
    } catch {
      // Not a URL: leave connect-src at 'self'.
    }
  }
  return [
    "default-src 'self'",
    `script-src 'self'${beacon ? ' https://static.cloudflareinsights.com' : ''}`,
    "style-src 'self'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    `connect-src 'self'${collectOrigin}${beacon ? ' https://cloudflareinsights.com' : ''}`,
    "worker-src 'self' blob:",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'none'",
    'upgrade-insecure-requests',
  ].join('; ')
}

function cspPlugin(): Plugin {
  let config: ResolvedConfig
  return {
    name: 'skate-hotspot:csp',
    apply: 'build',
    configResolved(c) {
      config = c
    },
    transformIndexHtml: {
      order: 'post',
      handler(): HtmlTagDescriptor[] {
        return [
          {
            tag: 'meta',
            attrs: {
              'http-equiv': 'Content-Security-Policy',
              content: contentSecurityPolicy(
                config.env.VITE_COLLECT_URL as string | undefined,
                beaconToken(config.env.VITE_CF_BEACON_TOKEN as string | undefined),
              ),
            },
            injectTo: 'head-prepend',
          },
          { tag: 'meta', attrs: { name: 'referrer', content: 'strict-origin-when-cross-origin' }, injectTo: 'head-prepend' },
        ]
      },
    },
  }
}

/** Fonts used above the fold: body text and headings. Preloading avoids a late swap. */
const PRELOAD = [/archivo-latin-wdth-normal-[^/]*\.woff2$/, /source-sans-3-latin-wght-normal-[^/]*\.woff2$/]

function fontPreloadPlugin(): Plugin {
  let base = '/'
  return {
    name: 'skate-hotspot:font-preload',
    apply: 'build',
    configResolved(c) {
      base = c.base
    },
    transformIndexHtml: {
      order: 'post',
      handler(_html, ctx): HtmlTagDescriptor[] {
        if (!ctx.bundle) return []
        const files = Object.keys(ctx.bundle).filter((f) => PRELOAD.some((re) => re.test(f)))
        return files.map((f) => ({
          tag: 'link',
          attrs: { rel: 'preload', as: 'font', type: 'font/woff2', crossorigin: '', href: `${base}${f}` },
          injectTo: 'head',
        }))
      },
    },
  }
}

function analyticsPlugin(): Plugin {
  let token: string | null = null
  return {
    name: 'skate-hotspot:web-analytics',
    apply: 'build',
    configResolved(c) {
      token = beaconToken(c.env.VITE_CF_BEACON_TOKEN as string | undefined)
    },
    transformIndexHtml: {
      order: 'post',
      handler: (html) => injectBeacon(html, token),
    },
  }
}
