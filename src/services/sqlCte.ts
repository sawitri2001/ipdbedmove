/**
 * Helpers for executing SQL queries that use Common Table Expressions (CTE).
 *
 * Some BMS deployments run on MySQL/Percona 5.7 which does NOT support
 * `WITH ... AS (...) SELECT ...` syntax — the BMS API responds with HTTP 409
 * (Conflict / SQL syntax error). To stay portable, the helpers below try the
 * native CTE form first and, on failure, fall back to inlining each CTE as a
 * derived table — which works on every MySQL/MariaDB/PostgreSQL version.
 */
import { executeSqlViaApiQueued as executeSqlViaApi } from '@/services/bmsSession'
import type { ConnectionConfig, SqlApiResponse } from '@/types'

export interface CteSpec {
  name: string
  def: string
}

const SQL_KEYWORDS_AFTER_TABLE = new Set([
  'ON', 'WHERE', 'GROUP', 'ORDER', 'HAVING', 'LIMIT', 'OFFSET',
  'INNER', 'LEFT', 'RIGHT', 'FULL', 'CROSS', 'JOIN', 'UNION',
  'AND', 'OR', 'AS',
])

function inlineCteReferences(sql: string, name: string, def: string): string {
  // Match `FROM <name>` or `JOIN <name>`, optionally followed by ` AS <alias>` or ` <alias>`.
  // When an alias is present, preserve it so caller code that references `<alias>.col`
  // keeps working. Otherwise, use the CTE name itself as the alias.
  const pattern = new RegExp(
    `\\b(FROM|JOIN)\\s+${name}\\b(\\s+(?:AS\\s+)?([A-Za-z_][A-Za-z0-9_]*))?`,
    'gi',
  )
  return sql.replace(pattern, (_match, keyword: string, aliasGroup?: string, aliasToken?: string) => {
    const isRealAlias =
      !!aliasToken && !SQL_KEYWORDS_AFTER_TABLE.has(aliasToken.toUpperCase())
    const trailing = isRealAlias ? '' : (aliasGroup ?? '')
    const effectiveAlias = isRealAlias ? aliasToken! : name
    return `${keyword} (${def}) AS ${effectiveAlias}${trailing}`
  })
}

/**
 * Execute a SQL query that defines one or more CTEs.
 *
 * Tries the native CTE form first. If the BMS API returns a non-200
 * MessageCode (e.g. HTTP 409 on Percona 5.7), retries with each CTE inlined
 * as a derived table.
 */
export async function executeWithCte(
  config: ConnectionConfig,
  ctes: CteSpec | CteSpec[],
  outer: string,
  fallbackErrorMessage = 'SQL execution failed.',
): Promise<SqlApiResponse> {
  const list = Array.isArray(ctes) ? ctes : [ctes]

  const cteForm =
    `WITH ${list.map((c) => `${c.name} AS (${c.def})`).join(', ')} ${outer}`

  const inlinedDefs: Record<string, string> = {}
  for (const c of list) {
    let def = c.def
    for (const [innerName, innerDef] of Object.entries(inlinedDefs)) {
      def = inlineCteReferences(def, innerName, innerDef)
    }
    inlinedDefs[c.name] = def
  }
  let derivedOuter = outer
  for (const [name, def] of Object.entries(inlinedDefs)) {
    derivedOuter = inlineCteReferences(derivedOuter, name, def)
  }

  const candidates = [cteForm, derivedOuter]
  let lastError: Error | null = null
  for (const sql of candidates) {
    try {
      const response = await executeSqlViaApi(sql, config)
      if (response.MessageCode === 200) return response
      lastError = new Error(
        response.Message || `SQL Error (code ${response.MessageCode})`,
      )
    } catch (error) {
      lastError = error instanceof Error ? error : new Error(String(error))
    }
  }
  throw lastError ?? new Error(fallbackErrorMessage)
}
