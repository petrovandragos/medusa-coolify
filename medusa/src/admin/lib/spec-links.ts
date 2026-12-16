/** Keep every existing metadata key and store the two text fields with real newlines. */
export function specLinksPayload(
  metadata: Record<string, unknown> | null | undefined,
  specificatii: string,
  linkuri: string
): Record<string, unknown> {
  return {
    ...(metadata ?? {}),
    specificatii: normalizeNewlines(specificatii),
    linkuri: normalizeNewlines(linkuri),
  }
}

export function normalizeNewlines(value: string): string {
  return value.replace(/\r\n/g, "\n").replace(/\r/g, "\n")
}

export function metadataText(value: unknown): string {
  return typeof value === "string" ? value : ""
}
