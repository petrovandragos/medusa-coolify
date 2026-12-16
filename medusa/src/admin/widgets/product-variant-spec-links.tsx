import { defineWidgetConfig } from "@medusajs/admin-sdk"
import { DetailWidgetProps, HttpTypes } from "@medusajs/framework/types"
import SpecLinksEditor from "../components/spec-links-editor"

const ProductVariantSpecLinksWidget = ({
  data,
}: DetailWidgetProps<HttpTypes.AdminProductVariant>) => {
  if (!data.product_id) return null
  return (
    <SpecLinksEditor
      metadata={(data.metadata as Record<string, unknown> | null) ?? null}
      saveUrl={`/admin/products/${data.product_id}/variants/${data.id}`}
    />
  )
}

export const config = defineWidgetConfig({
  zone: "product_variant.details.after",
})

export default ProductVariantSpecLinksWidget
