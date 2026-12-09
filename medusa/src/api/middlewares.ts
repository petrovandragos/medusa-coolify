import {
  defineMiddlewares,
  validateAndTransformQuery,
} from "@medusajs/framework/http"
import { AdminGetProductParams } from "@medusajs/medusa/api/admin/products/validators"
import { retrieveProductQueryConfig } from "@medusajs/medusa/api/admin/products/query-config"
import express from "express"

/**
 * By default `POST /admin/products/:id` re-reads the whole product after the
 * update, including every variant with its prices and options. On a product
 * with many variants and images that join explodes in memory and crashes the
 * server (medusajs/medusa#13783). The admin does not need the variants in the
 * update response (it refetches them with the paginated variants endpoint), so
 * return the same fields minus everything under `variants`.
 */
const LEAN_PRODUCT_FIELDS = retrieveProductQueryConfig.defaults.filter(
  (field: string) => !field.includes("variants")
)

export default defineMiddlewares({
  routes: [
    {
      matcher: "/hooks/euplatesc/ipn",
      // type: '*/*' ensures we parse regardless of what Content-Type EuPlătesc sends
      middlewares: [express.urlencoded({ extended: false, type: "*/*" })],
    },
    {
      matcher: "/admin/products/:id",
      method: ["POST"],
      middlewares: [
        validateAndTransformQuery(AdminGetProductParams, {
          defaults: LEAN_PRODUCT_FIELDS,
          isList: false,
        }),
      ],
    },
  ],
})
