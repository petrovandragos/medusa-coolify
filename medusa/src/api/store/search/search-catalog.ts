/**
 * Pure search helpers for GET /store/search.
 *
 * Matching is diacritic-folded and order-independent. Every query word must
 * hit the product. Title, subtitle, variant titles, and option values are the
 * strong text. The description is only a fallback, so a word buried in a long
 * description cannot outrank a real title or option match.
 *
 * No index or extension is required. The catalog is a few hundred published
 * products; Postgres evaluates the fold on that set per request and only the
 * page of hits is returned to Node.
 */

const FOLD_FROM = "\u0103\u00e2\u00ee\u0219\u021b\u015f\u0163"
const FOLD_TO = "aaistst"

const STOP_WORDS = new Set([
  "de",
  "pe",
  "cu",
  "si",
  "la",
  "din",
  "sau",
  "prin",
  "in",
  "un",
  "cel",
  "cea",
  "ale",
  "al",
  "pentru",
  "and",
  "the",
  "of",
  "for",
])

const MAX_TOKENS = 8

export type SearchHitRow = {
  id: string
  title: string
  handle: string
  thumbnail: string | null
}

export type VariantOptionRow = {
  product_id: string
  variant_id: string
  variant_title: string | null
  variant_rank: number | null
  option_value: string | null
}

export type VariantChoice = {
  variant_id: string | null
  matched_options: string[]
}

export function foldDiacritics(value: string): string {
  let folded = ""
  for (const char of value) {
    const index = FOLD_FROM.indexOf(char)
    folded += index === -1 ? char : FOLD_TO[index]
  }
  return folded
}

/**
 * Same transforms as the SQL `norm()` expression: lower case, Romanian
 * diacritics, decimal comma, and "4 l" / "0,75 l" collapsed to "4l" / "0.75l".
 */
export function normalizeSearchText(value: string): string {
  const folded = foldDiacritics(value.toLowerCase())
  const decimal = folded.replace(/(\d),(\d)/g, "$1.$2")
  return decimal.replace(/(\d+(?:\.\d+)?)\s*l\b/g, "$1l")
}

export function tokenizeQuery(query: string): string[] {
  const parts = normalizeSearchText(query).split(/[^a-z0-9.]+/)
  const tokens: string[] = []
  for (const part of parts) {
    if (part.length < 2 || STOP_WORDS.has(part) || tokens.includes(part)) {
      continue
    }
    tokens.push(part)
    if (tokens.length >= MAX_TOKENS) break
  }
  return tokens
}

export function tokenPattern(token: string): string {
  const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
  return `\\m${escaped}\\M`
}

export function containsWord(normalizedHaystack: string, token: string): boolean {
  const pattern = new RegExp(
    `(?:^|[^a-z0-9.])${token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?:$|[^a-z0-9.])`
  )
  return pattern.test(normalizedHaystack)
}

function sqlNormalized(expression: string): string {
  // `{0,1}` instead of `?`: Knex treats every `?` in a raw query as a
  // binding, including one inside a regex literal, and then throws before
  // Postgres runs.
  return `regexp_replace(regexp_replace(translate(lower(coalesce(${expression}, '')), '${FOLD_FROM}', '${FOLD_TO}'), '(\\d),(\\d)', '\\1.\\2', 'g'), '(\\d+(\\.\\d+){0,1})\\s*l\\y', '\\1l', 'g')`
}

export function buildProductSearch(input: {
  tokens: string[]
  salesChannelIds: string[]
  limit: number
  offset: number
}): {
  listSql: string
  countSql: string
  listBindings: unknown[]
  countBindings: unknown[]
} {
  const patterns = input.tokens.map(tokenPattern)
  const strongAll = patterns.map(() => "strong ~* ?").join(" AND ")
  const titleHits = patterns.map(() => "(title_f ~* ?)::int").join(" + ")
  const optionHits = patterns.map(() => "(options_f ~* ?)::int").join(" + ")
  const where = patterns.map(() => "weak ~* ?").join(" AND ")

  const docs = `
WITH base AS (
  SELECT
    p.id,
    p.title,
    p.handle,
    p.thumbnail,
    ${sqlNormalized("p.title")} AS title_f,
    ${sqlNormalized("p.subtitle")} AS subtitle_f,
    ${sqlNormalized("p.description")} AS description_f,
    coalesce(v.variants_f, '') AS variants_f,
    coalesce(o.options_f, '') AS options_f
  FROM product p
  LEFT JOIN LATERAL (
    SELECT string_agg(${sqlNormalized("v.title")}, ' ') AS variants_f
    FROM product_variant v
    WHERE v.product_id = p.id
      AND v.deleted_at IS NULL
  ) v ON true
  LEFT JOIN LATERAL (
    SELECT string_agg(${sqlNormalized("ov.value")}, ' ') AS options_f
    FROM product_option po
    JOIN product_option_value ov
      ON ov.option_id = po.id
     AND ov.deleted_at IS NULL
    WHERE po.product_id = p.id
      AND po.deleted_at IS NULL
  ) o ON true
  WHERE p.deleted_at IS NULL
    AND p.status = 'published'
    AND EXISTS (
      SELECT 1
      FROM product_sales_channel psc
      WHERE psc.product_id = p.id
        AND psc.deleted_at IS NULL
        AND psc.sales_channel_id = ANY(?::text[])
    )
),
docs AS (
  SELECT
    id,
    title,
    handle,
    thumbnail,
    title_f,
    options_f,
    title_f || ' ' || subtitle_f || ' ' || variants_f || ' ' || options_f AS strong,
    title_f || ' ' || subtitle_f || ' ' || variants_f || ' ' || options_f || ' ' || description_f AS weak
  FROM base
)`.trim()

  const listSql = `
${docs}
SELECT
  id,
  title,
  handle,
  thumbnail,
  CASE WHEN ${strongAll} THEN 0 ELSE 1 END AS fallback_rank,
  (${titleHits}) AS title_hits,
  (${optionHits}) AS option_hits
FROM docs
WHERE ${where}
ORDER BY fallback_rank ASC, title_hits DESC, option_hits DESC, title ASC
LIMIT ?
OFFSET ?`.trim()

  const countSql = `
${docs}
SELECT count(*)::int AS count
FROM docs
WHERE ${where}`.trim()

  return {
    listSql,
    countSql,
    listBindings: [
      input.salesChannelIds,
      ...patterns,
      ...patterns,
      ...patterns,
      ...patterns,
      input.limit,
      input.offset,
    ],
    countBindings: [input.salesChannelIds, ...patterns],
  }
}

export const VARIANT_OPTIONS_SQL = `
SELECT
  v.product_id,
  v.id AS variant_id,
  v.title AS variant_title,
  v.variant_rank,
  CASE WHEN po.id IS NULL THEN NULL ELSE ov.value END AS option_value
FROM product_variant v
LEFT JOIN product_variant_option pvo
  ON pvo.variant_id = v.id
LEFT JOIN product_option_value ov
  ON ov.id = pvo.option_value_id
 AND ov.deleted_at IS NULL
LEFT JOIN product_option po
  ON po.id = ov.option_id
 AND po.deleted_at IS NULL
WHERE v.deleted_at IS NULL
  AND v.product_id = ANY(?::text[])
`.trim()

function matchedOptionValues(
  values: string[],
  tokens: string[]
): string[] {
  const matched: string[] = []
  const seen = new Set<string>()
  for (const value of values) {
    if (!value || seen.has(value)) continue
    const normalized = normalizeSearchText(value)
    if (tokens.some((token) => containsWord(normalized, token))) {
      seen.add(value)
      matched.push(value)
    }
  }
  return matched
}

/**
 * Pick the variant whose own option values cover the most query words.
 * A tie (for example "gri" on both 0.75l and 4l) does not pin a variant, so
 * the product page is not forced onto an arbitrary volume. A query that also
 * names the volume breaks the tie.
 */
export function chooseVariant(
  rows: VariantOptionRow[],
  tokens: string[]
): VariantChoice {
  if (!rows.length || !tokens.length) {
    return { variant_id: null, matched_options: [] }
  }

  const byId = new Map<
    string,
    { title: string; rank: number; values: string[] }
  >()

  for (const row of rows) {
    let entry = byId.get(row.variant_id)
    if (!entry) {
      entry = {
        title: row.variant_title ?? "",
        rank: Number(row.variant_rank ?? 0),
        values: [],
      }
      byId.set(row.variant_id, entry)
    }
    if (row.option_value) entry.values.push(row.option_value)
  }

  const ranked: Array<{
    id: string
    score: number
    optionScore: number
    rank: number
    matched: string[]
  }> = []

  for (const [id, entry] of byId) {
    const matched = matchedOptionValues(entry.values, tokens)
    const titleScore = tokens.reduce((count, token) => {
      return count + (containsWord(normalizeSearchText(entry.title), token) ? 1 : 0)
    }, 0)
    const score = matched.length * 2 + titleScore
    if (score === 0) continue
    ranked.push({
      id,
      score,
      optionScore: matched.length,
      rank: entry.rank,
      matched,
    })
  }

  ranked.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score
    if (b.optionScore !== a.optionScore) return b.optionScore - a.optionScore
    return a.rank - b.rank
  })

  const best = ranked[0]
  if (!best) return { variant_id: null, matched_options: [] }

  const tied = ranked.filter(
    (candidate) =>
      candidate.score === best.score && candidate.optionScore === best.optionScore
  )
  if (tied.length > 1) {
    const shared = best.matched.filter((value) =>
      tied.every((candidate) => candidate.matched.includes(value))
    )
    return { variant_id: null, matched_options: shared }
  }

  return { variant_id: best.id, matched_options: best.matched }
}
