import {
  buildProductSearch,
  chooseVariant,
  containsWord,
  normalizeSearchText,
  tokenizeQuery,
  VARIANT_OPTIONS_SQL,
  type VariantOptionRow,
} from "../search-catalog"

describe("catalog search", () => {
  it("folds Romanian diacritics and keeps word order out of the tokens", () => {
    expect(tokenizeQuery("Tablă roșie")).toEqual(["tabla", "rosie"])
    expect(tokenizeQuery("tabla rosie")).toEqual(["tabla", "rosie"])
    expect(tokenizeQuery("fălțuită")).toEqual(["faltuita"])
    expect(tokenizeQuery("grund pentru metal")).toEqual(["grund", "metal"])
    expect(tokenizeQuery("metal grund")).toEqual(["metal", "grund"])
  })

  it("collapses volumes so 4 l and 0,75l match option values", () => {
    expect(tokenizeQuery("grund gri 4l")).toEqual(["grund", "gri", "4l"])
    expect(tokenizeQuery("4 l")).toEqual(["4l"])
    expect(tokenizeQuery("0,75 l")).toEqual(["0.75l"])
    expect(tokenizeQuery("0.75L")).toEqual(["0.75l"])
    expect(normalizeSearchText("Rosu Oxid")).toBe("rosu oxid")
  })

  it("matches whole words, so 4l does not hit 24 LM and gri does not hit grandemat", () => {
    expect(containsWord("4l", "4l")).toBe(true)
    expect(containsWord("24 lm", "4l")).toBe(false)
    expect(containsWord("gri antracit", "gri")).toBe(true)
    expect(containsWord("grandemat", "gri")).toBe(false)
    expect(containsWord("tabla faltuita", "faltuita")).toBe(true)
  })

  it("pins the variant that covers color and volume, and refuses a volume tie", () => {
    const rows: VariantOptionRow[] = [
      {
        product_id: "prod_grund",
        variant_id: "variant_small_grey",
        variant_title: "0.75l / Gri",
        variant_rank: 0,
        option_value: "0.75l",
      },
      {
        product_id: "prod_grund",
        variant_id: "variant_small_grey",
        variant_title: "0.75l / Gri",
        variant_rank: 0,
        option_value: "Gri",
      },
      {
        product_id: "prod_grund",
        variant_id: "variant_large_grey",
        variant_title: "4l / Gri",
        variant_rank: 1,
        option_value: "4l",
      },
      {
        product_id: "prod_grund",
        variant_id: "variant_large_grey",
        variant_title: "4l / Gri",
        variant_rank: 1,
        option_value: "Gri",
      },
      {
        product_id: "prod_grund",
        variant_id: "variant_large_red",
        variant_title: "4l / Rosu Oxid",
        variant_rank: 2,
        option_value: "4l",
      },
      {
        product_id: "prod_grund",
        variant_id: "variant_large_red",
        variant_title: "4l / Rosu Oxid",
        variant_rank: 2,
        option_value: "Rosu Oxid",
      },
    ]

    expect(chooseVariant(rows, tokenizeQuery("grund gri 4l"))).toEqual({
      variant_id: "variant_large_grey",
      matched_options: ["4l", "Gri"],
    })

    expect(chooseVariant(rows, tokenizeQuery("gri"))).toEqual({
      variant_id: null,
      matched_options: ["Gri"],
    })

    expect(chooseVariant(rows, tokenizeQuery("Rosu Oxid"))).toEqual({
      variant_id: "variant_large_red",
      matched_options: ["Rosu Oxid"],
    })

    expect(chooseVariant(rows, tokenizeQuery("tabla"))).toEqual({
      variant_id: null,
      matched_options: [],
    })
  })

  it("searches published products in the publishable key sales channels and ranks strong text first", () => {
    const built = buildProductSearch({
      tokens: ["grund", "gri"],
      salesChannelIds: ["sc_store"],
      limit: 12,
      offset: 24,
    })

    expect(built.listSql).toContain("p.status = 'published'")
    expect(built.listSql).toContain("p.deleted_at IS NULL")
    expect(built.listSql).toContain("product_sales_channel")
    expect(built.listSql).toContain("psc.deleted_at IS NULL")
    expect(built.listSql).toContain("product_variant")
    expect(built.listSql).toContain("product_option_value")
    expect(built.listSql).toContain("fallback_rank ASC, title_hits DESC, option_hits DESC")
    const outerSelect = built.listSql.slice(built.listSql.lastIndexOf("\nSELECT"))
    expect(outerSelect).not.toContain("description")
    expect(outerSelect).not.toContain("metadata")
    expect(built.countSql).toContain("count(*)::int")
    expect((built.listSql.match(/\?/g) || []).length).toBe(built.listBindings.length)
    expect((built.countSql.match(/\?/g) || []).length).toBe(built.countBindings.length)
    expect(built.listBindings[0]).toEqual(["sc_store"])
    expect(built.listBindings.slice(-2)).toEqual([12, 24])
    expect(built.countBindings).toEqual([
      ["sc_store"],
      "\\mgrund\\M",
      "\\mgri\\M",
    ])
    expect(VARIANT_OPTIONS_SQL).toContain("product_variant_option")
    expect(VARIANT_OPTIONS_SQL).not.toContain("calculated_price")
  })
})
