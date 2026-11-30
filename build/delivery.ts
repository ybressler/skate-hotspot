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
  return [cspPlugin(), fontPreloadPlugin()]
}

/** The policy, with the optional contributions endpoint (VITE_COLLECT_URL) allowed for fetch. */
export function contentSecurityPolicy(collectUrl?: string): string {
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
    "script-src 'self'",
    "style-src 'self'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    `connect-src 'self'${collectOrigin}`,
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
            attrs: { 'http-equiv': 'Content-Security-Policy', content: contentSecurityPolicy(config.env.VITE_COLLECT_URL as string | undefined) },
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
