import { defineWidgetConfig } from "@medusajs/admin-sdk"
import { DetailWidgetProps, HttpTypes } from "@medusajs/framework/types"
import SpecLinksEditor from "../components/spec-links-editor"

const ProductSpecLinksWidget = ({ data }: DetailWidgetProps<HttpTypes.AdminProduct>) => {
  return (
    <SpecLinksEditor
      metadata={(data.metadata as Record<string, unknown> | null) ?? null}
      saveUrl={`/admin/products/${data.id}`}
    />
  )
}

export const config = defineWidgetConfig({
  zone: "product.details.after",
})

export default ProductSpecLinksWidget
