-- AlterTable
ALTER TABLE "product_variants" ADD COLUMN     "profit_amount" DECIMAL(18,2);

-- AlterTable
ALTER TABLE "products" ADD COLUMN     "profit_amount" DECIMAL(18,2);

-- AlterTable
ALTER TABLE "sales_order_items" ADD COLUMN     "discount_amount" DECIMAL(18,2) NOT NULL DEFAULT 0;

-- Backfill: convertir la ganancia porcentual existente a monto por unidad (Bs).
UPDATE "products"
SET "profit_amount" = ROUND("purchase_price" * "profit_margin_pct" / 100, 2)
WHERE "purchase_price" IS NOT NULL
  AND "profit_margin_pct" IS NOT NULL;

UPDATE "product_variants"
SET "profit_amount" = ROUND("purchase_price" * "profit_margin_pct" / 100, 2)
WHERE "purchase_price" IS NOT NULL
  AND "profit_margin_pct" IS NOT NULL;

-- Backfill: convertir el descuento porcentual histórico a monto sobre la línea.
UPDATE "sales_order_items"
SET "discount_amount" = ROUND("quantity" * "unit_price" * "discount_pct" / 100, 2)
WHERE "discount_pct" > 0;
