import { specLinksPayload } from "../spec-links"

describe("specLinksPayload", () => {
  it("keeps every other metadata key and the newlines inside the two fields", () => {
    const payload = specLinksPayload(
      {
        brand: "Novatik",
        guides: [{ name: "Montaj", url: "/montaj.pdf" }],
        count: 2,
        nested: { ok: true },
        specificatii: "vechi",
        linkuri: "vechi",
      },
      "Grosime: 0,5 mm\r\nCuloare: Gri",
      "Fișă tehnică: https://cdn.example/fisa.pdf\nGhid: https://cdn.example/ghid.pdf"
    )

    const body = JSON.parse(JSON.stringify({ metadata: payload })) as {
      metadata: Record<string, unknown>
    }

    expect(body.metadata.brand).toBe("Novatik")
    expect(body.metadata.guides).toEqual([{ name: "Montaj", url: "/montaj.pdf" }])
    expect(body.metadata.count).toBe(2)
    expect(body.metadata.nested).toEqual({ ok: true })
    expect(body.metadata.specificatii).toBe("Grosime: 0,5 mm\nCuloare: Gri")
    expect(body.metadata.linkuri).toBe(
      "Fișă tehnică: https://cdn.example/fisa.pdf\nGhid: https://cdn.example/ghid.pdf"
    )
    expect(Object.keys(body.metadata).sort()).toEqual(
      ["brand", "count", "guides", "linkuri", "nested", "specificatii"].sort()
    )
  })
})
