import type { NewRow, StoredRow, SubmissionsDb } from './handler'

/** The handler's storage on D1. Table layout: migrations/0001_init.sql. */
export function d1Db(db: D1Database): SubmissionsDb {
  return {
    async count() {
      const row = await db.prepare('SELECT COUNT(*) AS n FROM submissions').first<{ n: number }>()
      return row?.n ?? 0
    },
    async listFor(contributorHash, limit) {
      const { results } = await db
        .prepare('SELECT id, body FROM submissions WHERE contributor_hash = ?1 ORDER BY rowid LIMIT ?2')
        .bind(contributorHash, limit)
        .all<{ id: string; body: string }>()
      return results
    },
    async get(id) {
      return db
        .prepare('SELECT id, contributor_hash AS contributorHash, body FROM submissions WHERE id = ?1')
        .bind(id)
        .first<StoredRow>()
    },
    async insertIfUnder(row: NewRow, max) {
      // One statement, so two submissions at once can't both slip under the cap.
      const res = await db
        .prepare(
          `INSERT INTO submissions (id, contributor_hash, created_month, schema_version, knowledge_version, body)
           SELECT ?1, ?2, ?3, ?4, ?5, ?6
           WHERE (SELECT COUNT(*) FROM submissions WHERE contributor_hash = ?2) < ?7`,
        )
        .bind(row.id, row.contributorHash, row.createdMonth, row.schemaVersion, row.knowledgeVersion, row.body, max)
        .run()
      return res.meta.changes === 1
    },
    async updateBody(id, body) {
      await db.prepare('UPDATE submissions SET body = ?2 WHERE id = ?1').bind(id, body).run()
    },
    async remove(id) {
      await db.prepare('DELETE FROM submissions WHERE id = ?1').bind(id).run()
    },
  }
}
