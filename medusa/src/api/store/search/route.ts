import type {
  MedusaResponse,
  MedusaStoreRequest,
} from "@medusajs/framework/http"
import {
  ContainerRegistrationKeys,
  MedusaError,
} from "@medusajs/framework/utils"
import {
  buildProductSearch,
  chooseVariant,
  tokenizeQuery,
  VARIANT_OPTIONS_SQL,
  type SearchHitRow,
  type VariantOptionRow,
} from "./search-catalog"

const DEFAULT_LIMIT = 12
const MAX_LIMIT = 24
const MAX_OFFSET = 500
const MAX_QUERY_LENGTH = 80

type SqlClient = {
  raw: (sql: string, bindings?: unknown[]) => Promise<{ rows?: unknown[] } | unknown[]>
}

function clampInt(value: unknown, fallback: number, min: number, max: number): number {
  const parsed = typeof value === "string" ? Number.parseInt(value, 10) : Number.NaN
  if (!Number.isFinite(parsed)) return fallback
  return Math.min(max, Math.max(min, parsed))
}

function rowsOf<T>(result: { rows?: T[] } | T[]): T[] {
  if (Array.isArray(result)) return result
  return result.rows ?? []
}

/**
 * GET /store/search?q=&limit=&offset=
 *
 * Light catalog search. Returns one row per product: id, title, handle,
 * thumbnail, the best matching variant id, and the option values that the
 * query actually named. Prices stay on the storefront, which loads only this
 * page of products.
 *
 * Publishable key and published status are required. Products outside the
 * key's sales channels are excluded. No schema change.
 */
export const GET = async (req: MedusaStoreRequest, res: MedusaResponse) => {
  const salesChannelIds = req.publishable_key_context?.sales_channel_ids ?? []
  if (!salesChannelIds.length) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Publishable key needs to have a sales channel configured"
    )
  }

  const rawQuery = typeof req.query.q === "string" ? req.query.q : ""
  const q = rawQuery.slice(0, MAX_QUERY_LENGTH)
  const limit = clampInt(req.query.limit, DEFAULT_LIMIT, 1, MAX_LIMIT)
  const offset = clampInt(req.query.offset, 0, 0, MAX_OFFSET)
  const tokens = tokenizeQuery(q)

  if (q.trim().length < 2 || tokens.length === 0) {
    res.json({ hits: [], count: 0, limit, offset })
    return
  }

  const knex = req.scope.resolve(ContainerRegistrationKeys.PG_CONNECTION) as SqlClient
  const { listSql, countSql, listBindings, countBindings } = buildProductSearch({
    tokens,
    salesChannelIds,
    limit,
    offset,
  })

  const [listResult, countResult] = await Promise.all([
    knex.raw(listSql, listBindings),
    knex.raw(countSql, countBindings),
  ])

  const products = rowsOf<SearchHitRow>(listResult as { rows?: SearchHitRow[] })
  const countRow = rowsOf<{ count: number | string }>(
    countResult as { rows?: { count: number | string }[] }
  )[0]
  const count = Number(countRow?.count ?? 0)

  if (!products.length) {
    res.json({ hits: [], count, limit, offset })
    return
  }

  const variantResult = await knex.raw(VARIANT_OPTIONS_SQL, [
    products.map((product) => product.id),
  ])
  const variantRows = rowsOf<VariantOptionRow>(
    variantResult as { rows?: VariantOptionRow[] }
  )
  const variantsByProduct = new Map<string, VariantOptionRow[]>()
  for (const row of variantRows) {
    const group = variantsByProduct.get(row.product_id)
    if (group) group.push(row)
    else variantsByProduct.set(row.product_id, [row])
  }

  const hits = products.map((product) => {
    const choice = chooseVariant(variantsByProduct.get(product.id) ?? [], tokens)
    return {
      id: product.id,
      title: product.title,
      handle: product.handle,
      thumbnail: product.thumbnail ?? null,
      variant_id: choice.variant_id,
      matched_options: choice.matched_options,
    }
  })

  res.json({ hits, count, limit, offset })
}
