import {
  buildProductColorSql,
  colorKey,
  groupColorRows,
  isColorOptionTitle,
} from "../product-colors"

describe("product colors", () => {
  it("treats shade options as colors and leaves finishes out", () => {
    expect(isColorOptionTitle("Nuanta")).toBe(true)
    expect(isColorOptionTitle("Nuanță")).toBe(true)
    expect(isColorOptionTitle("Culoare")).toBe(true)
    expect(isColorOptionTitle("Culori")).toBe(true)
    expect(isColorOptionTitle("Color")).toBe(true)
    expect(isColorOptionTitle("Finisaj")).toBe(false)
    expect(isColorOptionTitle("Cantitate")).toBe(false)
    expect(isColorOptionTitle("Aspect")).toBe(false)
  })

  it("collapses case, hyphens, and Romanian diacritics into one key", () => {
    expect(colorKey("Roșu")).toBe(colorKey("Rosu"))
    expect(colorKey("Gri Deschis")).toBe(colorKey("gri deschis"))
    expect(colorKey("Alb-crem")).toBe(colorKey("Alb Crem"))
    expect(colorKey("Rosu Oxid")).toBe("rosu-oxid")
  })

  it("groups a product color onto the lowest-ranked variant and the common spelling", () => {
    const entries = groupColorRows([
      {
        product_id: "prod_paint",
        variant_id: "variant_large",
        variant_rank: 2,
        option_title: "Nuanta",
        option_value: "Gri deschis",
      },
      {
        product_id: "prod_paint",
        variant_id: "variant_small",
        variant_rank: 0,
        option_title: "Nuanță",
        option_value: "Gri Deschis",
      },
      {
        product_id: "prod_paint",
        variant_id: "variant_small",
        variant_rank: 0,
        option_title: "Nuanta",
        option_value: "Gri Deschis",
      },
      {
        product_id: "prod_sheet",
        variant_id: "variant_mat",
        variant_rank: 1,
        option_title: "Finisaj",
        option_value: "Mat",
      },
      {
        product_id: "prod_tile",
        variant_id: "variant_red",
        variant_rank: 1,
        option_title: "Culoare",
        option_value: "Roșu",
      },
      {
        product_id: "prod_paint",
        variant_id: "variant_red_paint",
        variant_rank: 3,
        option_title: "Nuanta",
        option_value: "Rosu",
      },
    ])

    expect(entries).toEqual([
      {
        product_id: "prod_paint",
        key: "gri-deschis",
        label: "Gri Deschis",
        variant_id: "variant_small",
      },
      {
        product_id: "prod_paint",
        key: "rosu",
        label: "Rosu",
        variant_id: "variant_red_paint",
      },
      {
        product_id: "prod_tile",
        key: "rosu",
        label: "Roșu",
        variant_id: "variant_red",
      },
    ])
  })

  it("builds SQL whose question marks are only the two bindings", () => {
    const { sql, bindings } = buildProductColorSql(["sc_store"])
    expect((sql.match(/\?/g) || []).length).toBe(bindings.length)
    expect(bindings).toEqual([
      ["nuanta", "culoare", "culori", "color", "colour"],
      ["sc_store"],
    ])
    expect(sql).toContain("p.status = 'published'")
    expect(sql).toContain("product_sales_channel")
    expect(sql).toContain("product_option_value")
    expect(sql).toContain("product_variant_option")
    expect(sql).not.toContain("calculated_price")
    expect(sql).not.toContain("thumbnail")
  })
})
