-- Cuentas QR de Banca Móvil (personas), QR asignado por vendedor y
-- registro de la cuenta destino en cada pago de venta.
-- Idempotente: entornos con `db push` previo no fallan.

CREATE TABLE IF NOT EXISTS "payment_qr_accounts" (
    "id" UUID NOT NULL,
    "code" VARCHAR(30) NOT NULL,
    "label" VARCHAR(120) NOT NULL,
    "holder_name" VARCHAR(160) NOT NULL,
    "bank_name" VARCHAR(120),
    "account_number" VARCHAR(40),
    "phone" VARCHAR(40),
    "qr_image_url" VARCHAR(1000),
    "qr_payload" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payment_qr_accounts_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "payment_qr_accounts_code_key"
    ON "payment_qr_accounts"("code");
CREATE INDEX IF NOT EXISTS "payment_qr_accounts_is_active_sort_order_idx"
    ON "payment_qr_accounts"("is_active", "sort_order");

ALTER TABLE "sellers" ADD COLUMN IF NOT EXISTS "assigned_qr_account_id" UUID;
CREATE INDEX IF NOT EXISTS "sellers_assigned_qr_account_id_idx"
    ON "sellers"("assigned_qr_account_id");

ALTER TABLE "sales_order_payments" ADD COLUMN IF NOT EXISTS "qr_account_id" UUID;
CREATE INDEX IF NOT EXISTS "sales_order_payments_qr_account_id_created_at_idx"
    ON "sales_order_payments"("qr_account_id", "created_at");

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'sellers_assigned_qr_account_id_fkey'
    ) THEN
        ALTER TABLE "sellers"
            ADD CONSTRAINT "sellers_assigned_qr_account_id_fkey"
            FOREIGN KEY ("assigned_qr_account_id") REFERENCES "payment_qr_accounts"("id")
            ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'sales_order_payments_qr_account_id_fkey'
    ) THEN
        ALTER TABLE "sales_order_payments"
            ADD CONSTRAINT "sales_order_payments_qr_account_id_fkey"
            FOREIGN KEY ("qr_account_id") REFERENCES "payment_qr_accounts"("id")
            ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
END $$;
