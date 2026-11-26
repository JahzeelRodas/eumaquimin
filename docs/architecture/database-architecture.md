# Arquitectura de Base de Datos — PostgreSQL + Prisma

**EUMAQUIMIN ERP — Arquitectura v1.2 — Fase 0 (Revisión definitiva)**
**Fecha de revisión:** 2026-11-24
**Motor:** PostgreSQL 16 · **ORM:** Prisma (migraciones versionadas)
**Modelo completo:** [entity-relationship.md](entity-relationship.md) · **Inventario:** [inventory-design.md](inventory-design.md)

---

## 1. Convenciones

| Elemento | Convención | Ejemplo |
|---|---|---|
| Tabla | `snake_case`, plural | `purchase_orders` |
| Columna | `snake_case` | `unit_cost` |
| PK | `id` UUID v7 | `id` |
| FK | `<entidad>_id` | `warehouse_id` |
| Booleanos | prefijo `is_` / `has_` / `allow_` | `is_primary` |
| Fechas de registro | sufijo `_at` (`timestamptz`) | `confirmed_at` |
| Fechas de negocio | sufijo `_date` (`date`) | `movement_date` |
| Dinero | `NUMERIC(18,2)` | `total_amount` |
| Precio/costo unitario | `NUMERIC(18,4)` | `unit_price` |
| Porcentaje | `NUMERIC(9,4)` | `participation_pct` |
| Cantidad | `NUMERIC(18,4)` | `quantity` |
| Enums | `snake_case` en BD, `PascalCase` en Prisma | `sale_status` / `SaleStatus` |

---

## 2. Tipos y precisión

| Dato | Tipo | Regla |
|---|---|---|
| Importes | `NUMERIC(18,2)` | Nunca `float`/`double` (§23) |
| Precios y costos | `NUMERIC(18,4)` | Costos con 4 decimales |
| Cantidades | `NUMERIC(18,4)` | Limitadas por decimales de la UoM en aplicación |
| Porcentajes | `NUMERIC(9,4)` | 0–100; participación suma 100 % (BR-020) |
| Fechas/hora | `timestamptz` UTC | Presentación en zona configurada |
| Fechas sin hora | `date` | Vigencias, movimientos de capital |
| IDs | `uuid` v7 | Generado en aplicación (AD-07) |
| Textos cortos | `varchar(n)` | Validado |
| Textos largos | `text` | Descripciones |
| JSON | `jsonb` | Snapshots, metadata |
| Email | `citext` | Unicidad sin distinguir mayúsculas |
| Secuencia de kardex | `bigint` | Monotónica por saldo |

**Redondeo:** por línea, 2 decimales, suma al final (DP-17). El desglose se guarda en la línea.

---

## 3. Integridad y restricciones

### 3.1 Reglas generales

- PK UUID, `created_at`, `updated_at` en toda tabla.
- `created_by`/`updated_by` en entidades de negocio relevantes.
- Soft delete solo en maestros con historia: usuarios, productos, categorías, marcas, clientes, proveedores, sucursales, almacenes, socios, vendedores. Las transacciones nunca se eliminan.
- FKs con `ON DELETE RESTRICT` por defecto; `CASCADE` solo en líneas de documentos en borrador.
- Toda FK validada; no se permiten referencias huérfanas.

### 3.2 Unicidad con columnas nullable (corrección v1.1)

PostgreSQL 16 soporta `UNIQUE NULLS NOT DISTINCT`. Se adopta para saldos:

```sql
ALTER TABLE inventory_balances
  ADD CONSTRAINT ux_balance_product_variant_warehouse
  UNIQUE NULLS NOT DISTINCT (product_id, variant_id, warehouse_id);
```

Esto garantiza una sola fila tanto para producto sin variante como con variante, sin depender de índices parciales (que se conservan para otros casos).

### 3.3 Índices únicos parciales

```sql
-- un código primario por destino
CREATE UNIQUE INDEX ux_barcode_primary_product
  ON barcodes (product_id) WHERE is_primary AND product_id IS NOT NULL;
CREATE UNIQUE INDEX ux_barcode_primary_variant
  ON barcodes (product_variant_id) WHERE is_primary AND product_variant_id IS NOT NULL;
CREATE UNIQUE INDEX ux_barcode_primary_unit
  ON barcodes (product_unit_id) WHERE is_primary AND product_unit_id IS NOT NULL;

-- una reserva activa por unidad serializada
-- (las reservas vencidas se pasan a EXPIRED en la misma transacción antes del INSERT;
--  now() no es inmutable y no puede usarse en el predicado)
CREATE UNIQUE INDEX ux_reservation_active_unit
  ON inventory_reservations (product_unit_id)
  WHERE status = 'ACTIVE' AND product_unit_id IS NOT NULL;

-- una comisión vigente por línea/regla/vendedor (permite varios conceptos)
CREATE UNIQUE INDEX ux_commission_active_line_rule
  ON commissions (sale_item_id, rule_id, seller_id)
  WHERE status IN ('GENERATED','PENDING_APPROVAL','APPROVED','SETTLED');

-- una sola reversión por movimiento
CREATE UNIQUE INDEX ux_movement_reversal_once
  ON inventory_movements (reversal_of_movement_id)
  WHERE reversal_of_movement_id IS NOT NULL;

-- una liquidación por vendedor/periodo/tipo
CREATE UNIQUE INDEX ux_settlement_seller_period_type
  ON commission_settlements (seller_id, period_start, period_end, settlement_type);

-- participación vigente única por socio
CREATE UNIQUE INDEX ux_participation_open
  ON partner_participation_history (partner_id)
  WHERE valid_to IS NULL;
```

### 3.4 Restricciones CHECK destacadas

| Tabla | Restricción |
|---|---|
| `inventory_balances` | `quantity_on_hand >= 0`; `quantity_reserved >= 0`; `quantity_reserved <= quantity_on_hand` solo en modalidades por cantidad (trigger de modalidad); `quantity_reserved = 0` en `SERIALIZED` |
| `inventory_movements` | `num_nonnulls(quantity_in, quantity_out) = 1`; exactamente una FK de documento origen; FK de línea coherente; reverso con dirección opuesta; UNIQUE(`product_id`,`variant_id`,`warehouse_id`,`sequence_number`) |
| `barcodes` | `num_nonnulls(product_id, product_variant_id, product_unit_id) = 1` |
| `product_units` | `serial_number <> ''`; UNIQUE(`product_id`,`serial_number`); trigger estado ↔ ubicación |
| `inventory_reservations` | `quantity > 0`; `quantity = 1` si `product_unit_id` no es nulo; UNIQUE parcial de unidad activa; `expires_at > created_at` |
| `partners` | participación 0–100 en historial |
| `partner_participation_history` | `valid_to IS NULL OR valid_to > valid_from`; sin solapamiento por socio (EXCLUDE `daterange` con `btree_gist`) |
| `capital_movements` | `amount > 0` |
| `sale_items` | `quantity > 0`; `quantity_delivered <= quantity`; `quantity_returned <= quantity_delivered` |
| `sale_delivery_items` | `quantity_delivered > 0`; no exceder lo vendido |
| `transfer_items` | `quantity_received + quantity_damaged + quantity_written_off <= quantity_sent`; al cerrar debe ser igual a `quantity_sent` |
| `commission_rules` | `value >= 0`; `valid_to IS NULL OR valid_to >= valid_from` |
| `commission_settlements` | `period_end >= period_start` |
| `document_sequences` | `next_number > 0` |
| `idempotency_keys` | `expires_at > created_at` |

**〔v1.2〕 Restricciones dependientes de la modalidad:** un CHECK de tabla no puede leer `products.tracking_mode`. La validación `quantity_reserved <= quantity_on_hand` y `quantity_reserved = 0` para serializados se implementa con un trigger `BEFORE INSERT OR UPDATE` sobre `inventory_balances` que consulta la modalidad del producto. Se prueba con productos de las tres modalidades y con actualizaciones concurrentes.

### 3.5 Integridad del documento origen (v1.1)

`inventory_movements` reemplaza `source_type/source_id/source_line_id` por FKs explícitas:

`purchase_receipt_id`, `sale_delivery_id`, `transfer_id`, `inventory_adjustment_id`, `sales_return_id`, `supplier_return_id`, `manufacturing_order_id`, `opening_balance_batch_id`.

```sql
ALTER TABLE inventory_movements ADD CONSTRAINT ck_movement_single_source CHECK (
  num_nonnulls(
    purchase_receipt_id, sale_delivery_id, transfer_id,
    inventory_adjustment_id, sales_return_id, supplier_return_id,
    manufacturing_order_id, opening_balance_batch_id
  ) = 1
);
```

`source_type` se conserva como columna derivada (generada o mantenida por trigger) para consultas.

**〔v1.2〕 FKs de línea:** cuando el documento tiene líneas, el movimiento referencia además `purchase_receipt_item_id`, `sale_delivery_item_id`, `transfer_item_id`, `inventory_adjustment_item_id`, `sales_return_item_id`, `supplier_return_item_id` o `manufacturing_order_item_id`. Un CHECK/trigger valida que la línea pertenece a la cabecera y coincide en producto/variante. Esto permite trazabilidad por línea y evita movimientos duplicados en entregas y transferencias parciales.

---

## 4. Creación y bloqueo de filas de saldo (v1.1)

`SELECT ... FOR UPDATE` **no bloquea filas inexistentes**. Estrategia obligatoria:

```sql
-- 1) crear o tocar la fila (toma lock si existe)
INSERT INTO inventory_balances (id, product_id, variant_id, warehouse_id, quantity_on_hand, quantity_reserved)
VALUES ($1, $2, $3, $4, 0, 0)
ON CONFLICT (product_id, variant_id, warehouse_id) DO UPDATE
  SET updated_at = now();

-- 2) bloquear para el resto de la transacción
SELECT * FROM inventory_balances
 WHERE product_id = $2
   AND variant_id IS NOT DISTINCT FROM $3
   AND warehouse_id = $4
 FOR UPDATE;
```

Reglas:
- `DO UPDATE` (no `DO NOTHING`) para garantizar bloqueo de fila existente.
- Bloqueos ordenados por `id` ascendente.
- Reintentos hasta 3 ante `40001`/`40P01`.
- La fila se crea dentro de la transacción del primer movimiento.
- **〔v1.2〕** El `ON CONFLICT` usa el constraint `UNIQUE NULLS NOT DISTINCT`; Prisma no lo expresa de forma nativa, por lo que el upsert se implementa con SQL en la migración o con `$queryRaw` tipado. Un `upsert` de Prisma que no coincida exactamente con el índice puede fallar con `variant_id NULL`.
- La lectura posterior con `variant_id IS NOT DISTINCT FROM $3` es obligatoria: `= NULL` nunca bloquea la fila correcta.

---

## 5. Índices

| Patrón | Índice |
|---|---|
| Producto por SKU/nombre | `UNIQUE(product.sku)`, GIN trigram en `name` si se requiere |
| Código escaneado | `UNIQUE(barcodes.value)` |
| Serial | `UNIQUE(product_id, serial_number)` |
| Saldo por ubicación | UNIQUE `NULLS NOT DISTINCT` + `(warehouse_id, product_id)` |
| Kardex por producto/fecha | `(product_id, sequence_number)`, `(warehouse_id, occurred_at DESC)` |
| Unidades por estado/almacén | `(warehouse_id, status)`, `(product_id, status)` |
| Ventas por sucursal/fecha | `(branch_id, confirmed_at DESC)`, `(seller_id, confirmed_at DESC)` |
| Entregas por venta | `(sale_id, status)` |
| Comisiones por vendedor/estado | `(seller_id, status)`, `(sale_item_id)` |
| Auditoría por entidad | `(entity_type, entity_id, created_at DESC)`, `(actor_user_id, created_at DESC)` |
| Tokens | `UNIQUE(token_hash)`, `(user_id, revoked_at)` |
| Idempotencia | `UNIQUE(user_id, operation, key)`, `(expires_at)` |
| Documentos | `(entity_type, entity_id, generated_at DESC)` |
| Reservas activas | parcial `(status, expires_at) WHERE status='ACTIVE'` |

Todo índice responde a una consulta real y se valida con `EXPLAIN ANALYZE`.

---

## 6. Kardex: fechas, secuencia y saldo (v1.1)

- `occurred_at`: fecha de negocio (puede ser retroactiva).
- `created_at`: fecha de registro.
- `sequence_number`: `bigint` monotónico por `(product_id, variant_id, warehouse_id)`, asignado con `UPDATE inventory_balances SET last_sequence = last_sequence + 1 ... RETURNING last_sequence` bajo el lock de la fila de saldo.
- `balance_after`: saldo del almacén tras aplicar el movimiento en orden de secuencia.
- El kardex se ordena por `sequence_number`; los reportes por fecha usan `occurred_at` y muestran la advertencia de que el saldo corrido sigue la secuencia de registro.
- Un movimiento retroactivo no reescribe `balance_after` de movimientos posteriores.
- **〔v1.2〕** `UNIQUE(product_id, variant_id, warehouse_id, sequence_number)` en base de datos; los huecos por rollback son aceptables y no se reutilizan números.
- **〔v1.2〕** Prohibido `SELECT max(sequence_number) + 1` sin lock. El `UPDATE ... RETURNING` mantiene el lock hasta el commit y serializa la asignación por saldo.

---

## 7. Inmutabilidad

Triggers y permisos:

- `audit_logs`: `BEFORE UPDATE OR DELETE` → excepción.
- `inventory_movements`: `BEFORE UPDATE OR DELETE` → excepción; `balance_after` y `sequence_number` inmutables.
- `generated_documents`: no se modifica `data_snapshot` ni `file_id`.
- Liquidaciones pagadas: sin `DELETE`; ajustes como registros nuevos.
- Rol de aplicación sin `TRUNCATE`/`DROP`; migraciones con rol separado.

---

## 8. Numeración documental

`document_sequences(document_type, branch_id, prefix, year, next_number, padding)`.
Generación con `UPDATE ... SET next_number = next_number + 1 RETURNING next_number` dentro de la transacción. Formato configurable (DP-19).

---

## 9. Migraciones

1. `prisma migrate dev` en desarrollo.
2. Revisión del SQL generado.
3. `prisma migrate deploy` en CI contra base efímera + pruebas.
4. Producción: `migrate deploy` antes de arrancar la nueva versión.
5. Cambios destructivos: expand–migrate–contract con aprobación.

Reglas: migraciones inmutables en producción; SQL personalizado para CHECK, índices parciales y `NULLS NOT DISTINCT`; prohibido `db push` en producción; cada migración probada sobre copia de staging.

### 9.1 Límites de Prisma 〔v1.2〕

| Garantía | Soporte Prisma | Implementación |
|---|---|---|
| `UNIQUE NULLS NOT DISTINCT` | No | Migración SQL posterior a `migrate dev` |
| Índice parcial `WHERE` | No estable | SQL manual versionado |
| CHECK/EXCLUDE/trigger | No | SQL manual; documentado en la migración |
| Upsert con `variant_id NULL` | Limitado | SQL con `IS NOT DISTINCT FROM` |
| Secuencia por saldo | No | `UPDATE ... RETURNING` en el repositorio |

El esquema Prisma documenta el modelo; las garantías avanzadas viven en migraciones SQL revisadas. CI aplica todas las migraciones desde base limpia, ejecuta pruebas de constraints y compara el diff para detectar deriva.

### 9.2 Seeds idempotentes

Roles/permisos, catálogos (UoM, medios de pago, tipos de movimiento de capital, formatos de código, tipos de ubicación incluido `TRANSIT`), configuración inicial (valores pendientes de aprobación), superadministrador con cambio forzado. Sin datos ficticios de negocio en producción.

---

## 10. Particionado y retención

| Tabla | Estrategia | Retención |
|---|---|---|
| `audit_logs` | Rango mensual de `created_at` | ≥ 5 años (DP-21) |
| `inventory_movements` | Sin particionar en Fase 1; candidato anual | Permanente |
| `idempotency_keys` | Purga por `expires_at` | 48 h por defecto (DP-43) |
| `sessions` | Purga de expirados/revocados > 90 días | 90 días |
| `notifications` | Leídas > 180 días | 180 días |
| Documentos | Archivo + metadatos permanentes | Permanente |

---

## 11. Rendimiento y operación

- `shared_buffers`, `work_mem`, `effective_cache_size` según VPS.
- `pg_stat_statements` habilitado.
- Autovacuum por defecto; revisión de tablas de alta rotación.
- Pool de Prisma limitado por CPU; PgBouncer solo si se justifica.
- UTC en la base; `statement_timeout` de API (15 s) y específicos en reportes.
- Sin RLS en Fase 1 (autorización en aplicación); evaluado en DP-24.

---

## 12. Riesgos de datos y controles

| Riesgo | Control |
|---|---|
| Duplicados de producto | UNIQUE SKU/código + importación con preview |
| Saldos inconsistentes | Ledger + saldo en la misma transacción + reconciliación |
| Doble descuento de reservas | Fórmula única por modalidad + pruebas |
| Doble reversión | UNIQUE de `reversal_of_movement_id` |
| Códigos ambiguos | CHECK de destino único + UNIQUE global |
| Serial duplicado | UNIQUE(`product_id`,`serial_number`) |
| Cambios de precio sin rastro | `product_price_history` + auditoría |
| Borrado de historia | Triggers + permisos |
| Crecimiento de auditoría | Particionado + archivado |
| Backup inconsistente | Estrategia coordinada BD+archivos (DP-45) |
