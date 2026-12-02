-- Precios base del producto y precios independientes por variante.
-- El precio de venta se calcula como compra * (1 + porcentaje de ganancia / 100).
ALTER TABLE "products"
  ADD COLUMN "purchase_price" DECIMAL(18,2),
  ADD COLUMN "profit_margin_pct" DECIMAL(8,2),
  ADD COLUMN "sale_price" DECIMAL(18,2),
  ADD COLUMN "min_sale_price" DECIMAL(18,2);

ALTER TABLE "product_variants"
  ADD COLUMN "purchase_price" DECIMAL(18,2),
  ADD COLUMN "profit_margin_pct" DECIMAL(8,2),
  ADD COLUMN "sale_price" DECIMAL(18,2),
  ADD COLUMN "min_sale_price" DECIMAL(18,2);
