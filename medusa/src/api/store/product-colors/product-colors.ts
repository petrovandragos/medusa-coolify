/**
 * Light color index for the catalog filter.
 *
 * Only option titles that mean a color (Nuanta, Culoare, Culori, Color) are
 * included. Finish options such as Finisaj (Lucios, Mat, Grandemat) are not.
 *
 * Knex treats every `?` in a raw statement as a binding, so this SQL uses
 * none inside string literals. Diacritics are folded with translate().
 */

const FOLD_FROM = "\u0103\u00e2\u00ee\u0219\u021b\u015f\u0163"
const FOLD_TO = "aaistst"

export const COLOR_OPTION_KEYS = [
  "nuanta",
  "culoare",
  "culori",
  "color",
  "colour",
] as const

export type ColorSourceRow = {
  product_id: string
  variant_id: string
  variant_rank: number | string | null
  option_title: string
  option_value: string | null
}

export type CatalogColorEntry = {
  product_id: string
  key: string
  label: string
  variant_id: string
}

export function foldText(value: string): string {
  let folded = ""
  for (const char of value.toLowerCase()) {
    const index = FOLD_FROM.indexOf(char)
    folded += index === -1 ? char : FOLD_TO[index]
  }
  return folded
}

export function isColorOptionTitle(title: string): boolean {
  return (COLOR_OPTION_KEYS as readonly string[]).includes(foldText(title).trim())
}

/** Stable URL key. "Roșu Oxid" and "rosu-oxid" become "rosu-oxid". */
export function colorKey(value: string): string {
  return foldText(value)
    .replace(/[_/]+/g, " ")
    .replace(/-/g, " ")
    .replace(/[^a-z0-9\s]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/ /g, "-")
}

function preferLabel(candidate: string, current: string): boolean {
  const candidateHasDiacritic = /[^\u0000-\u007f]/.test(candidate)
  const currentHasDiacritic = /[^\u0000-\u007f]/.test(current)
  if (candidateHasDiacritic !== currentHasDiacritic) return candidateHasDiacritic
  return candidate.localeCompare(current, "ro") < 0
}

function chooseLabel(counts: Map<string, number>): string {
  let best = ""
  let bestCount = -1
  for (const [label, count] of counts) {
    if (
      count > bestCount ||
      (count === bestCount && (best === "" || preferLabel(label, best)))
    ) {
      best = label
      bestCount = count
    }
  }
  return best
}

/**
 * One entry per product and normalized color. The variant is the
 * lowest-ranked variant that carries that color, so a listing link can
 * open the product with the color already selected.
 */
export function groupColorRows(rows: ColorSourceRow[]): CatalogColorEntry[] {
  type Bucket = {
    product_id: string
    key: string
    labels: Map<string, number>
    variant_id: string
    rank: number
  }
  const buckets = new Map<string, Bucket>()

  for (const row of rows) {
    const value = row.option_value?.trim()
    if (!value || !isColorOptionTitle(row.option_title)) continue
    const key = colorKey(value)
    if (!key) continue
    const rank = Number(row.variant_rank ?? 0)
    const id = `${row.product_id}:${key}`
    let bucket = buckets.get(id)
    if (!bucket) {
      bucket = {
        product_id: row.product_id,
        key,
        labels: new Map(),
        variant_id: row.variant_id,
        rank: Number.isFinite(rank) ? rank : 0,
      }
      buckets.set(id, bucket)
    }
    bucket.labels.set(value, (bucket.labels.get(value) ?? 0) + 1)
    const safeRank = Number.isFinite(rank) ? rank : 0
    if (safeRank < bucket.rank) {
      bucket.rank = safeRank
      bucket.variant_id = row.variant_id
    }
  }

  return [...buckets.values()]
    .map((bucket) => ({
      product_id: bucket.product_id,
      key: bucket.key,
      label: chooseLabel(bucket.labels),
      variant_id: bucket.variant_id,
    }))
    .sort((a, b) =>
      a.product_id === b.product_id
        ? a.label.localeCompare(b.label, "ro")
        : a.product_id.localeCompare(b.product_id)
    )
}

export function buildProductColorSql(salesChannelIds: string[]): {
  sql: string
  bindings: unknown[]
} {
  const sql = `
SELECT
  p.id AS product_id,
  v.id AS variant_id,
  v.variant_rank,
  po.title AS option_title,
  ov.value AS option_value
FROM product p
JOIN product_option po
  ON po.product_id = p.id
 AND po.deleted_at IS NULL
JOIN product_option_value ov
  ON ov.option_id = po.id
 AND ov.deleted_at IS NULL
JOIN product_variant_option pvo
  ON pvo.option_value_id = ov.id
JOIN product_variant v
  ON v.id = pvo.variant_id
 AND v.product_id = p.id
 AND v.deleted_at IS NULL
WHERE p.deleted_at IS NULL
  AND p.status = 'published'
  AND translate(lower(po.title), '${FOLD_FROM}', '${FOLD_TO}') = ANY(?::text[])
  AND EXISTS (
    SELECT 1
    FROM product_sales_channel psc
    WHERE psc.product_id = p.id
      AND psc.deleted_at IS NULL
      AND psc.sales_channel_id = ANY(?::text[])
  )
`.trim()

  return {
    sql,
    bindings: [[...COLOR_OPTION_KEYS], salesChannelIds],
  }
}
