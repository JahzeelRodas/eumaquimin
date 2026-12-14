-- AlterTable
ALTER TABLE "products" ADD COLUMN     "supplier_id" UUID;

-- CreateTable
CREATE TABLE "partner_product_purchases" (
    "id" UUID NOT NULL,
    "partner_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "variant_id" UUID,
    "supplier_id" UUID,
    "quantity" DECIMAL(18,4) NOT NULL,
    "unit_cost" DECIMAL(18,2) NOT NULL,
    "total_cost" DECIMAL(18,2) NOT NULL,
    "expected_sale_price" DECIMAL(18,2),
    "purchase_date" DATE NOT NULL,
    "reference" VARCHAR(120),
    "notes" TEXT,
    "created_by_user_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "deleted_at" TIMESTAMPTZ(6),

    CONSTRAINT "partner_product_purchases_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "partner_product_purchases_partner_id_purchase_date_idx" ON "partner_product_purchases"("partner_id", "purchase_date");

-- CreateIndex
CREATE INDEX "partner_product_purchases_product_id_idx" ON "partner_product_purchases"("product_id");

-- CreateIndex
CREATE INDEX "partner_product_purchases_variant_id_idx" ON "partner_product_purchases"("variant_id");

-- CreateIndex
CREATE INDEX "partner_product_purchases_supplier_id_idx" ON "partner_product_purchases"("supplier_id");

-- CreateIndex
CREATE INDEX "partner_product_purchases_deleted_at_idx" ON "partner_product_purchases"("deleted_at");

-- CreateIndex
CREATE INDEX "products_supplier_id_idx" ON "products"("supplier_id");

-- AddForeignKey
ALTER TABLE "partner_product_purchases" ADD CONSTRAINT "partner_product_purchases_partner_id_fkey" FOREIGN KEY ("partner_id") REFERENCES "partners"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "partner_product_purchases" ADD CONSTRAINT "partner_product_purchases_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "partner_product_purchases" ADD CONSTRAINT "partner_product_purchases_variant_id_fkey" FOREIGN KEY ("variant_id") REFERENCES "product_variants"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "partner_product_purchases" ADD CONSTRAINT "partner_product_purchases_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "suppliers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "partner_product_purchases" ADD CONSTRAINT "partner_product_purchases_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "products" ADD CONSTRAINT "products_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "suppliers"("id") ON DELETE SET NULL ON UPDATE CASCADE;
