import type {
  MedusaResponse,
  MedusaStoreRequest,
} from "@medusajs/framework/http"
import {
  ContainerRegistrationKeys,
  MedusaError,
} from "@medusajs/framework/utils"
import {
  buildProductColorSql,
  groupColorRows,
  type ColorSourceRow,
} from "./product-colors"

type SqlClient = {
  raw: (sql: string, bindings?: unknown[]) => Promise<{ rows?: unknown[] } | unknown[]>
}

function rowsOf<T>(result: { rows?: T[] } | T[]): T[] {
  if (Array.isArray(result)) return result
  return result.rows ?? []
}

/**
 * GET /store/product-colors
 *
 * Published products in the publishable key's sales channels. Each entry is
 * one product plus one normalized color and the variant to preselect.
 * No prices, images, or descriptions.
 */
export const GET = async (req: MedusaStoreRequest, res: MedusaResponse) => {
  const salesChannelIds = req.publishable_key_context?.sales_channel_ids ?? []
  if (!salesChannelIds.length) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Publishable key needs to have a sales channel configured"
    )
  }

  const knex = req.scope.resolve(ContainerRegistrationKeys.PG_CONNECTION) as SqlClient
  const { sql, bindings } = buildProductColorSql(salesChannelIds)
  const result = await knex.raw(sql, bindings)
  const entries = groupColorRows(rowsOf<ColorSourceRow>(result as { rows?: ColorSourceRow[] }))

  res.json({ entries })
}
