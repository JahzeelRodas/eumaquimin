-- Asistencia de vendedores, liquidación de sueldo fijo y registro por QR.
-- Las tablas se crean con IF NOT EXISTS porque el modelo ya pudo haberse
-- aplicado en algún entorno con `db push`; en una base limpia se crean aquí.

-- Guarded: en entornos donde ya se hizo `db push` estos tipos ya existen.
DO $$
BEGIN
    CREATE TYPE "AttendanceStatus" AS ENUM ('PRESENT', 'ABSENT', 'HALF_DAY', 'JUSTIFIED');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$
BEGIN
    CREATE TYPE "AttendanceMethod" AS ENUM ('MANUAL', 'QR');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
-- Nota: "PayoutPeriodType" ya existe; en la BD de desarrollo ya incluye CUSTOM
-- (aplicado con db push). La UI de sueldo fijo solo envía MONTH.

ALTER TABLE "sellers" ADD COLUMN IF NOT EXISTS "monthly_salary" DECIMAL(12,2) NOT NULL DEFAULT 0;
ALTER TABLE "sellers" ADD COLUMN IF NOT EXISTS "target_working_days" INTEGER NOT NULL DEFAULT 20;

CREATE TABLE IF NOT EXISTS "seller_attendance_records" (
    "id" UUID NOT NULL,
    "seller_id" UUID NOT NULL,
    "date" VARCHAR(10) NOT NULL,
    "month" VARCHAR(7) NOT NULL,
    "day_label" VARCHAR(80),
    "status" "AttendanceStatus" NOT NULL DEFAULT 'PRESENT',
    "worked_weight" DECIMAL(4,2) NOT NULL DEFAULT 1,
    "method" "AttendanceMethod" NOT NULL DEFAULT 'MANUAL',
    "checked_in_at" TIMESTAMPTZ(6),
    "notes" TEXT,
    "target_working_days" INTEGER NOT NULL DEFAULT 20,
    "created_by_user_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "seller_attendance_records_pkey" PRIMARY KEY ("id")
);

-- Columnas QR para bases donde la tabla ya existía por db push.
ALTER TABLE "seller_attendance_records" ADD COLUMN IF NOT EXISTS "method" "AttendanceMethod" NOT NULL DEFAULT 'MANUAL';
ALTER TABLE "seller_attendance_records" ADD COLUMN IF NOT EXISTS "checked_in_at" TIMESTAMPTZ(6);

CREATE UNIQUE INDEX IF NOT EXISTS "seller_attendance_records_seller_id_date_key"
    ON "seller_attendance_records"("seller_id", "date");
CREATE INDEX IF NOT EXISTS "seller_attendance_records_seller_id_month_idx"
    ON "seller_attendance_records"("seller_id", "month");
CREATE INDEX IF NOT EXISTS "seller_attendance_records_created_by_user_id_idx"
    ON "seller_attendance_records"("created_by_user_id");

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'seller_attendance_records_seller_id_fkey'
    ) THEN
        ALTER TABLE "seller_attendance_records"
            ADD CONSTRAINT "seller_attendance_records_seller_id_fkey"
            FOREIGN KEY ("seller_id") REFERENCES "sellers"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'seller_attendance_records_created_by_user_id_fkey'
    ) THEN
        ALTER TABLE "seller_attendance_records"
            ADD CONSTRAINT "seller_attendance_records_created_by_user_id_fkey"
            FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
END $$;

CREATE TABLE IF NOT EXISTS "seller_salary_payouts" (
    "id" UUID NOT NULL,
    "code" VARCHAR(40) NOT NULL,
    "seller_id" UUID NOT NULL,
    "period_type" "PayoutPeriodType" NOT NULL DEFAULT 'MONTH',
    "period_start" TIMESTAMPTZ(6) NOT NULL,
    "period_end" TIMESTAMPTZ(6) NOT NULL,
    "monthly_salary" DECIMAL(18,2) NOT NULL,
    "target_working_days" INTEGER NOT NULL DEFAULT 20,
    "days_worked" DECIMAL(6,2) NOT NULL DEFAULT 20,
    "days_absent" DECIMAL(6,2) NOT NULL DEFAULT 0,
    "daily_rate" DECIMAL(18,2) NOT NULL,
    "deduction_amount" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "net_salary_amount" DECIMAL(18,2) NOT NULL,
    "payment_method" "PaymentMethod" NOT NULL DEFAULT 'CASH',
    "reference" VARCHAR(120),
    "notes" TEXT,
    "created_by_user_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "seller_salary_payouts_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "seller_salary_payouts_code_key"
    ON "seller_salary_payouts"("code");
CREATE INDEX IF NOT EXISTS "seller_salary_payouts_seller_id_created_at_idx"
    ON "seller_salary_payouts"("seller_id", "created_at");
CREATE INDEX IF NOT EXISTS "seller_salary_payouts_created_by_user_id_idx"
    ON "seller_salary_payouts"("created_by_user_id");

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'seller_salary_payouts_seller_id_fkey'
    ) THEN
        ALTER TABLE "seller_salary_payouts"
            ADD CONSTRAINT "seller_salary_payouts_seller_id_fkey"
            FOREIGN KEY ("seller_id") REFERENCES "sellers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'seller_salary_payouts_created_by_user_id_fkey'
    ) THEN
        ALTER TABLE "seller_salary_payouts"
            ADD CONSTRAINT "seller_salary_payouts_created_by_user_id_fkey"
            FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
END $$;
