import { d1Db } from './d1'
import { handle } from './handler'

export default {
  async fetch(request, env): Promise<Response> {
    return handle(request, {
      db: d1Db(env.DB),
      limit: async (kind, key) => (await (kind === 'write' ? env.WRITE_LIMIT : env.READ_LIMIT).limit({ key })).success,
      allowedOrigin: env.ALLOWED_ORIGIN,
      allowLocalhost: String(env.DEV_ALLOW_LOCALHOST) === 'true',
    })
  },
} satisfies ExportedHandler<Env>
