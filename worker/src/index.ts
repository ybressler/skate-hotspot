import { d1Db } from './d1'
import { handle } from './handler'
import { memoryLimiter } from './memoryLimit'

/** Same limits as the WRITE_LIMIT and READ_LIMIT bindings in wrangler.jsonc. */
const backstop = memoryLimiter({ write: 6, read: 60 })

export default {
  async fetch(request, env): Promise<Response> {
    return handle(request, {
      db: d1Db(env.DB),
      limit: async (kind, key) => {
        if (!backstop(kind, key)) return false
        return (await (kind === 'write' ? env.WRITE_LIMIT : env.READ_LIMIT).limit({ key })).success
      },
      allowedOrigin: env.ALLOWED_ORIGIN,
      allowLocalhost: String(env.DEV_ALLOW_LOCALHOST) === 'true',
    })
  },
} satisfies ExportedHandler<Env>
