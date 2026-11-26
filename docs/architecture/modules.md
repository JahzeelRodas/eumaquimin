# Módulos del Sistema

**EUMAQUIMIN ERP — Arquitectura v1.2 — Fase 0 (Revisión definitiva)**
**Fecha de revisión:** 2026-11-24
**Convención de endpoints:** base `/api/v1`. Toda ruta requiere autenticación salvo las marcadas como públicas.
**Convención de permisos:** `<módulo>.<recurso>.<acción>`; acciones: `create`, `read`, `update`, `delete`, `approve`, `reject`, `cancel`, `export`, `print`, `authorize`, `view_financial`.

Los permisos indicados son el mínimo por endpoint; el control de alcance (sucursal/almacén) se aplica además.

---

## 1. Mapa funcional

| Grupo | Módulos |
|---|---|
| Plataforma | auth, users, roles, permissions, audit, notifications, configuration, storage |
| Organización | partners, capital, branches, warehouses, employees, sellers |
| Terceros | customers, suppliers |
| Catálogo | categories, brands, units-of-measure, products, product-variants, product-units, barcodes |
| Inventario | inventory, kardex, reservations, transfers, adjustments, stock-counts |
| Comercial | purchases, receipts, quotations, sales, deliveries, payments, returns, commissions, manufacturing |
| Salida | documents, reports, dashboard |

---

## 2. auth

**Responsabilidad:** autenticación, sesiones, refresh tokens, recuperación de contraseña, perfil y permisos efectivos.

| Endpoint | Método | Permiso | Descripción |
|---|---|---|---|
| `/auth/login` | POST | público | Login; rate limited; bloqueo por intentos |
| `/auth/refresh` | POST | cookie refresh | Rotación de tokens |
| `/auth/logout` | POST | autenticado | Revoca sesión actual |
| `/auth/logout-all` | POST | autenticado | Revoca todas las sesiones del usuario |
| `/auth/forgot-password` | POST | público | Solicita recuperación (respuesta neutra) |
| `/auth/reset-password` | POST | token | Restablece contraseña |
| `/auth/change-password` | POST | autenticado | Cambio con contraseña actual |
| `/auth/me` | GET | autenticado | Usuario, roles, permisos, sucursales, tema |
| `/auth/me/theme` | PATCH | autenticado | Persiste preferencia de tema |

**Depende de:** users, roles, permissions, audit.
**Eventos:** `UserLoggedIn`, `LoginFailed`, `SessionRevoked`.
**Reglas:** access token 15 min; refresh 7 días con rotación y detección de reuso; bloqueo tras N intentos (configurable); respuesta de recuperación siempre neutra.

---

## 3. users

**Responsabilidad:** ciclo de vida de usuarios internos, asignación de roles y alcance por sucursal.

| Endpoint | Método | Permiso |
|---|---|---|
| `/users` | GET | `users.user.read` |
| `/users` | POST | `users.user.create` |
| `/users/{id}` | GET | `users.user.read` |
| `/users/{id}` | PATCH | `users.user.update` |
| `/users/{id}/status` | PATCH | `users.user.update` |
| `/users/{id}/roles` | PUT | `users.user.authorize` |
| `/users/{id}/branches` | PUT | `users.user.authorize` |
| `/users/{id}/sessions` | GET | `users.user.authorize` |
| `/users/{id}/sessions` | DELETE | `users.user.authorize` |
| `/users/{id}/reset-password` | POST | `users.user.authorize` |

**Reglas:** email único; no se elimina un usuario con historia (soft delete + `status`); desactivar revoca sesiones; no se puede quitar el último superadministrador; cambios de roles auditados.

---

## 4. roles y permissions

| Endpoint | Método | Permiso |
|---|---|---|
| `/roles` | GET/POST | `roles.role.read` / `create` |
| `/roles/{id}` | GET/PATCH | `roles.role.read` / `update` |
| `/roles/{id}/permissions` | PUT | `roles.role.authorize` |
| `/permissions` | GET | `roles.permission.read` |

**Reglas:** roles del sistema no eliminables; permisos son catálogo fijo por código (semilla); matriz inicial en [security.md](security.md) §4.

---

## 5. branches y warehouses

| Endpoint | Método | Permiso |
|---|---|---|
| `/branches` | GET/POST | `branches.branch.read` / `create` |
| `/branches/{id}` | GET/PATCH | `branches.branch.read` / `update` |
| `/branches/{id}/status` | PATCH | `branches.branch.update` |
| `/warehouses` | GET/POST | `warehouses.warehouse.read` / `create` |
| `/warehouses/{id}` | GET/PATCH | `warehouses.warehouse.read` / `update` |
| `/warehouses/{id}/status` | PATCH | `warehouses.warehouse.update` |

**Reglas:** código único; un almacén pertenece a una sucursal cuando corresponde; no se desactiva una ubicación con stock > 0; tipos configurables (`CENTRAL`, `BRANCH`, `SECONDARY`, `SHOWROOM`, `WORKSHOP`, `OTHER`).

---

## 6. employees y sellers

| Endpoint | Método | Permiso |
|---|---|---|
| `/employees` | GET/POST | `employees.employee.read` / `create` |
| `/employees/{id}` | GET/PATCH | `employees.employee.read` / `update` |
| `/sellers` | GET/POST | `sellers.seller.read` / `create` |
| `/sellers/{id}` | GET/PATCH | `sellers.seller.read` / `update` |
| `/sellers/{id}/branches` | PUT | `sellers.seller.update` |
| `/sellers/{id}/commission-profile` | PUT | `commissions.rule.authorize` |

**Reglas:** un vendedor puede operar en varias sucursales; cuenta de usuario individual (§8); comisiones configurables por reglas, no por porcentaje fijo en el vendedor.

---

## 7. partners y capital

| Endpoint | Método | Permiso |
|---|---|---|
| `/partners` | GET/POST | `partners.partner.read` / `create` |
| `/partners/{id}` | GET/PATCH | `partners.partner.read` / `update` |
| `/partners/{id}/capital-summary` | GET | `capital.movement.view_financial` |
| `/capital/movements` | GET/POST | `capital.movement.read` / `create` |
| `/capital/movements/{id}` | GET | `capital.movement.read` |
| `/capital/movements/{id}/confirm` | POST | `capital.movement.approve` |
| `/capital/movements/{id}/reverse` | POST | `capital.movement.cancel` |
| `/capital/movement-types` | GET/POST | `capital.type.read` / `create` |
| `/capital/summary` | GET | `capital.movement.view_financial` |

**Reglas (§5):** porcentajes y montos validados; suma de participación de socios activos = 100 % (BR-020); capital pendiente calculado; movimientos confirmados inmutables; sin distribución de utilidades.

---

## 8. customers y suppliers

| Endpoint | Método | Permiso |
|---|---|---|
| `/customers` | GET/POST | `customers.customer.read` / `create` |
| `/customers/{id}` | GET/PATCH | `customers.customer.read` / `update` |
| `/customers/{id}/history` | GET | `customers.customer.read` |
| `/customers/{id}/contacts` | GET/POST/PATCH/DELETE | `customers.customer.update` |
| `/suppliers` | GET/POST | `suppliers.supplier.read` / `create` |
| `/suppliers/{id}` | GET/PATCH | `suppliers.supplier.read` / `update` |
| `/suppliers/{id}/history` | GET | `suppliers.supplier.read` |
| `/suppliers/{id}/contacts` | GET/POST/PATCH/DELETE | `suppliers.supplier.update` |

**Reglas:** sin políticas de crédito; historial derivado; no eliminar con documentos asociados.

---

## 9. categories, brands, units-of-measure

| Endpoint | Método | Permiso |
|---|---|---|
| `/categories` | GET/POST | `products.category.read` / `create` |
| `/categories/{id}` | GET/PATCH/DELETE | `products.category.*` |
| `/brands` | GET/POST | `products.brand.read` / `create` |
| `/brands/{id}` | GET/PATCH/DELETE | `products.brand.*` |
| `/units-of-measure` | GET/POST | `products.uom.read` / `create` |
| `/units-of-measure/{id}` | PATCH | `products.uom.update` |

**Reglas:** categorías jerárquicas sin ciclos; no eliminar categoría con productos (desactivar); UoM con `decimal_places` que restringe cantidades.

---

## 10. products, product-variants, product-units

| Endpoint | Método | Permiso |
|---|---|---|
| `/products` | GET/POST | `products.product.read` / `create` |
| `/products/{id}` | GET/PATCH | `products.product.read` / `update` |
| `/products/{id}/status` | PATCH | `products.product.update` |
| `/products/{id}/price` | PATCH | `products.product.authorize` |
| `/products/{id}/price-history` | GET | `products.product.view_financial` |
| `/products/{id}/variants` | GET/POST | `products.variant.read` / `create` |
| `/variants/{id}` | GET/PATCH | `products.variant.read` / `update` |
| `/products/{id}/units` | GET/POST | `products.unit.read` / `create` |
| `/units/{id}` | GET/PATCH | `products.unit.read` / `update` |
| `/units/{id}/status` | PATCH | `products.unit.update` |
| `/products/{id}/attachments` | GET/POST | `products.product.update` |
| `/products/import` | POST | `products.product.create` |
| `/products/import/preview` | POST | `products.product.create` |
| `/products/import/confirm` | POST | `products.product.create` |

**Reglas (§10, §24):**
- `tracking_mode` inmutable una vez que el producto tiene movimientos.
- Cambio de precio registra `product_price_history` y auditoría.
- Variante: SKU propio, stock propio, precio/costo opcional que hereda del padre.
- Unidad serializada: serial único por producto, estado y ubicación actual.
- Importación: carga → validación → vista previa → duplicados/errores → confirmación transaccional por lotes; stock inicial genera `OPENING_BALANCE`.
- No sobrescribir productos existentes sin estrategia explícita (DP-25).

---

## 11. barcodes

| Endpoint | Método | Permiso |
|---|---|---|
| `/barcodes/resolve` | POST | `products.barcode.read` |
| `/barcodes` | POST | `products.barcode.create` |
| `/barcodes/{id}` | DELETE | `products.barcode.delete` |
| `/barcodes/{id}/primary` | PATCH | `products.barcode.update` |
| `/barcodes/generate` | POST | `products.barcode.create` |
| `/barcodes/labels` | POST | `products.barcode.print` |

**Resolución (§11.5):** recibe `{ value, context }` → busca en `barcodes.value` → determina producto/variante/unidad → valida estado → devuelve datos + disponibilidad si el contexto lo requiere. Si no existe: `404` con `code = BARCODE_NOT_FOUND` y opciones de UI (crear producto, asociar, cancelar).

**Generación:** SKU internos con patrón configurable (`FAB-SOP-0001`, `REP-0001`, `BOT-001-40`); códigos internos en `CODE128`/`QR`, `is_internal = true`; nunca EAN ficticio.

**Etiquetas:** plantilla con logo, nombre, SKU, código, variante, talla, color, serial; formatos A4 y térmica.

---

## 12. inventory y kardex

| Endpoint | Método | Permiso |
|---|---|---|
| `/inventory/balances` | GET | `inventory.stock.read` |
| `/inventory/balances/{productId}` | GET | `inventory.stock.read` |
| `/inventory/availability` | POST | `inventory.stock.read` |
| `/inventory/kardex` | GET | `inventory.kardex.read` |
| `/inventory/kardex/export` | GET | `inventory.kardex.export` |
| `/inventory/summary` | GET | `inventory.stock.read` |
| `/inventory/low-stock` | GET | `inventory.stock.read` |
| `/inventory/reconciliation` | GET | `inventory.stock.authorize` |

**Reglas (§12):** saldo por producto/variante/almacén; disponible = a la mano − reservado; movimientos inmutables; toda escritura vía servicios de inventario, nunca desde ventas/compras directamente.

---

## 13. reservations

| Endpoint | Método | Permiso |
|---|---|---|
| `/reservations` | GET/POST | `inventory.reservation.read` / `create` |
| `/reservations/{id}` | GET | `inventory.reservation.read` |
| `/reservations/{id}/release` | POST | `inventory.reservation.update` |
| `/reservations/{id}/cancel` | POST | `inventory.reservation.cancel` |

**Reglas (§12.3 · v1.2):** una cotización **no** reserva automáticamente; reserva explícita; estados `ACTIVE`, `EXPIRED`, `RELEASED`, `CONSUMED`, `CANCELLED`; la reserva vencida no bloquea aunque el job no haya ejecutado (reloj de BD y resolución transaccional); el consumo ocurre al confirmar la **entrega**, no la venta; consumir libera la reserva y registra una sola salida.

---

## 14. transfers

| Endpoint | Método | Permiso |
|---|---|---|
| `/transfers` | GET/POST | `inventory.transfer.read` / `create` |
| `/transfers/{id}` | GET/PATCH | `inventory.transfer.read` / `update` |
| `/transfers/{id}/send` | POST | `inventory.transfer.authorize` |
| `/transfers/{id}/receive` | POST | `inventory.transfer.approve` |
| `/transfers/{id}/close-with-differences` | POST | `inventory.transfer.approve` |
| `/transfers/{id}/cancel` | POST | `inventory.transfer.cancel` |

**Reglas (§12.2 · v1.2):** estados `DRAFT`, `IN_TRANSIT`, `PARTIALLY_RECEIVED`, `RECEIVED`, `CANCELLED`; al enviar se registra salida en origen y entrada en ubicación `TRANSIT`; al recibir, salida de `TRANSIT` y entrada en destino; no se considera recibida sin confirmación física; una transferencia parcialmente recibida **no se cancela**: se cierra con diferencias (`quantity_damaged`, `quantity_written_off`, `difference_reason`) y exige `pending = 0`; la cancelación en tránsito revierte conjuntamente los movimientos del envío; soporta unidades serializadas con trazabilidad por línea.

---

## 15. adjustments y stock-counts

| Endpoint | Método | Permiso |
|---|---|---|
| `/adjustments` | GET/POST | `inventory.adjustment.read` / `create` |
| `/adjustments/{id}` | GET | `inventory.adjustment.read` |
| `/adjustments/{id}/apply` | POST | `inventory.adjustment.approve` |
| `/adjustments/{id}/cancel` | POST | `inventory.adjustment.cancel` |
| `/stock-counts` | GET/POST | `inventory.count.read` / `create` |
| `/stock-counts/{id}` | GET/PATCH | `inventory.count.read` / `update` |
| `/stock-counts/{id}/close` | POST | `inventory.count.approve` |

**Reglas:** ajuste con motivo obligatorio, idempotente y auditado; el conteo genera diferencias y, al cerrar, un ajuste; nunca edición directa de saldo.

---

## 16. purchases y receipts

| Endpoint | Método | Permiso |
|---|---|---|
| `/purchase-requests` | GET/POST | `purchases.request.read` / `create` |
| `/purchase-requests/{id}` | GET/PATCH | `purchases.request.read` / `update` |
| `/purchase-requests/{id}/submit` | POST | `purchases.request.update` |
| `/purchase-requests/{id}/approve` | POST | `purchases.request.approve` |
| `/purchase-requests/{id}/reject` | POST | `purchases.request.reject` |
| `/purchase-orders` | GET/POST | `purchases.order.read` / `create` |
| `/purchase-orders/{id}` | GET/PATCH | `purchases.order.read` / `update` |
| `/purchase-orders/{id}/approve` | POST | `purchases.order.approve` |
| `/purchase-orders/{id}/cancel` | POST | `purchases.order.cancel` |
| `/purchase-orders/{id}/pdf` | GET | `purchases.order.print` |
| `/receipts` | GET/POST | `purchases.receipt.read` / `create` |
| `/receipts/{id}` | GET/PATCH | `purchases.receipt.read` / `update` |
| `/receipts/{id}/confirm` | POST | `purchases.receipt.approve` |
| `/receipts/{id}/cancel` | POST | `purchases.receipt.cancel` |

**Reglas (§13 · v1.1):** la orden no mueve inventario; recepción confirmada sí; parciales permitidas; seriales obligatorios para serializados; idempotencia centralizada (`Idempotency-Key`); no recibir más de lo pendiente; la aprobación exige usuario distinto del creador cuando la política de segregación está activa (DP-46).

---

## 17. quotations

| Endpoint | Método | Permiso |
|---|---|---|
| `/quotations` | GET/POST | `sales.quotation.read` / `create` |
| `/quotations/{id}` | GET/PATCH | `sales.quotation.read` / `update` |
| `/quotations/{id}/send` | POST | `sales.quotation.update` |
| `/quotations/{id}/approve` | POST | `sales.quotation.approve` |
| `/quotations/{id}/reject` | POST | `sales.quotation.reject` |
| `/quotations/{id}/cancel` | POST | `sales.quotation.cancel` |
| `/quotations/{id}/convert` | POST | `sales.sale.create` |
| `/quotations/{id}/pdf` | GET | `sales.quotation.print` |

**Reglas (§14):** estados `DRAFT`, `SENT`, `APPROVED`, `REJECTED`, `EXPIRED`, `CONVERTED`, `CANCELLED`; no descuenta inventario; conversión única y transaccional; revalidar stock, precios y vigencia; conservar vínculo.

---

## 18. sales, deliveries, payments y returns

| Endpoint | Método | Permiso |
|---|---|---|
| `/sales` | GET/POST | `sales.sale.read` / `create` |
| `/sales/{id}` | GET/PATCH | `sales.sale.read` / `update` |
| `/sales/{id}/confirm` | POST | `sales.sale.authorize` |
| `/sales/{id}/cancel` | POST | `sales.sale.cancel` |
| `/sales/{id}/reassign-seller` | POST | `sales.sale.authorize` |
| `/sales/{id}/deliveries` | GET/POST | `sales.delivery.read` / `create` |
| `/deliveries/{id}` | GET/PATCH | `sales.delivery.read` / `update` |
| `/deliveries/{id}/confirm` | POST | `sales.delivery.approve` |
| `/deliveries/{id}/cancel` | POST | `sales.delivery.cancel` |
| `/sales/{id}/payments` | GET/POST | `sales.payment.read` / `create` |
| `/payments/{id}/confirm` | POST | `sales.payment.approve` |
| `/payments/{id}/cancel` | POST | `sales.payment.cancel` |
| `/sales/{id}/returns` | GET/POST | `sales.return.read` / `create` |
| `/returns/{id}/receive` | POST | `sales.return.approve` |
| `/returns/{id}/inspect` | POST | `sales.return.authorize` |
| `/returns/{id}/close` | POST | `sales.return.approve` |
| `/supplier-returns` | GET/POST | `purchases.return.read` / `create` |
| `/supplier-returns/{id}/confirm` | POST | `purchases.return.approve` |
| `/sales/{id}/pdf` | GET | `sales.sale.print` |
| `/sales/{id}/attribution-history` | GET | `sales.sale.read` |

**Confirmación (§15.1 · v1.1):** valida permisos, disponibilidad, reservas y unidades serializadas, evita duplicados y registra vendedor atribuido y auditoría. **No mueve inventario, no implica pago ni entrega.** Los datos de costo y base de comisión quedan en snapshots para la Fase 6.

**Entrega (§4.1 · v1.1):** documento separado con estados `DRAFT`, `CONFIRMED`, `CANCELLED`; admite entregas parciales; al confirmar genera `SALE_EXIT`, consume reservas y marca unidades `SOLD`; actualiza `delivery_status`.

**Pagos:** `payment_status` independiente (`UNPAID`, `PARTIAL`, `PAID`, `REFUNDED`). Política de crédito/pagos parciales en DP-11.

**Anulación:** solo antes de la entrega. Después de entregar se usa devolución; nunca se reincorpora stock sin recepción física (DP-39).

**Reasignación (§8.1):** cambia solo `seller_id`, exige motivo, registra historial, no altera `created_by`; si la comisión ya estaba liquidada, genera ajuste (Fase 6).

---

## 19. commissions

| Endpoint | Método | Permiso |
|---|---|---|
| `/commission-rules` | GET/POST | `commissions.rule.read` / `create` |
| `/commission-rules/{id}` | GET/PATCH | `commissions.rule.read` / `update` |
| `/commission-rules/{id}/status` | PATCH | `commissions.rule.authorize` |
| `/commissions` | GET | `commissions.commission.read` |
| `/commissions/{id}` | GET | `commissions.commission.read` |
| `/commissions/{id}/approve` | POST | `commissions.commission.approve` |
| `/commissions/{id}/reject` | POST | `commissions.commission.reject` |
| `/commissions/{id}/adjust` | POST | `commissions.commission.authorize` |
| `/commission-settlements` | GET/POST | `commissions.settlement.read` / `create` |
| `/commission-settlements/{id}` | GET | `commissions.settlement.read` |
| `/commission-settlements/{id}/approve` | POST | `commissions.settlement.approve` |
| `/commission-settlements/{id}/pay` | POST | `commissions.settlement.authorize` |
| `/commission-settlements/{id}/cancel` | POST | `commissions.settlement.cancel` |

**Reglas (§16 · v1.1):** base de cálculo configurable (DP-05); snapshot de regla y base; conceptos múltiples por línea; liquidación por vendedor, periodo y tipo (`REGULAR`, `EXTRAORDINARY`, `ADJUSTMENT`), sin asumir periodicidad; pagos inmutables; ajustes explícitos. **Fase 5 no genera comisiones definitivas: solo registra datos y snapshots. El motor se implementa en Fase 6** (BR-138).

---

## 20. manufacturing (Fase 6, previa aprobación)

| Endpoint | Método | Permiso |
|---|---|---|
| `/bom` | GET/POST | `manufacturing.bom.read` / `create` |
| `/bom/{id}` | GET/PATCH | `manufacturing.bom.read` / `update` |
| `/manufacturing-orders` | GET/POST | `manufacturing.order.read` / `create` |
| `/manufacturing-orders/{id}` | GET/PATCH | `manufacturing.order.read` / `update` |
| `/manufacturing-orders/{id}/start` | POST | `manufacturing.order.authorize` |
| `/manufacturing-orders/{id}/issue-materials` | POST | `manufacturing.order.update` |
| `/manufacturing-orders/{id}/complete` | POST | `manufacturing.order.approve` |
| `/manufacturing-orders/{id}/cancel` | POST | `manufacturing.order.cancel` |

**Reglas (§17 · v1.1):** BOM versionada con vigencia; orden con almacén de materiales, WIP/taller y destino; consumo de materiales → `MANUFACTURING_CONSUMPTION`; producto terminado → `MANUFACTURING_ENTRY`; merma/desperdicio → `MANUFACTURING_SCRAP`; todo movimiento referencia la orden; costeo pendiente (DP-09); alcance en piloto (DP-41).

---

## 21. documents y storage

| Endpoint | Método | Permiso |
|---|---|---|
| `/documents/templates` | GET/POST | `documents.template.read` / `create` |
| `/documents/templates/{id}` | GET/PATCH | `documents.template.read` / `update` |
| `/documents/generate` | POST | según documento (`*.print`) |
| `/documents/{id}` | GET | `documents.document.read` |
| `/documents/{id}/download` | GET | `documents.document.read` |
| `/files` | POST | `files.file.create` |
| `/files/{id}` | GET | `files.file.read` |
| `/files/{id}/download` | GET | `files.file.read` |
| `/files/{id}` | DELETE | `files.file.delete` |

**Reglas (§18, §19):** PDF/Excel/Word desde plantillas; snapshot de datos; archivos fuera de PostgreSQL; MIME y extensión validados; nombres aleatorios; descarga autorizada y auditada; `StorageProvider` intercambiable.

---

## 22. reports y dashboard

| Endpoint | Método | Permiso |
|---|---|---|
| `/dashboard/summary` | GET | `dashboard.summary.read` |
| `/dashboard/sales-trend` | GET | `dashboard.sales.read` |
| `/dashboard/top-products` | GET | `dashboard.sales.read` |
| `/dashboard/low-stock` | GET | `dashboard.inventory.read` |
| `/dashboard/partner-capital` | GET | `capital.movement.view_financial` |
| `/reports/sales` | GET | `reports.sales.read` |
| `/reports/inventory` | GET | `reports.inventory.read` |
| `/reports/purchases` | GET | `reports.purchases.read` |
| `/reports/sellers` | GET | `reports.sellers.read` |
| `/reports/commissions` | GET | `reports.commissions.read` |
| `/reports/partners` | GET | `reports.partners.view_financial` |
| `/reports/{type}/export` | GET | `reports.<type>.export` |

**Reglas (§20):** filtros server-side; exportación PDF/Excel; datos financieros solo con permiso; agregaciones indexadas.

---

## 23. audit, notifications, configuration

| Endpoint | Método | Permiso |
|---|---|---|
| `/audit-logs` | GET | `audit.log.read` |
| `/audit-logs/{id}` | GET | `audit.log.read` |
| `/audit-logs/export` | GET | `audit.log.export` |
| `/notifications` | GET | autenticado |
| `/notifications/{id}/read` | PATCH | autenticado |
| `/notifications/read-all` | POST | autenticado |
| `/settings` | GET | `configuration.setting.read` |
| `/settings/{key}` | PUT | `configuration.setting.update` |
| `/settings/company` | GET/PUT | `configuration.company.read` / `update` |

**Reglas:** auditoría de solo lectura para usuarios comunes; notificaciones propias únicamente; configuración con auditoría y validación de valores permitidos.

---

## 24. Flujos detallados

### 24.1 Confirmación de venta (sin mover inventario)

```mermaid
sequenceDiagram
    autonumber
    participant U as Usuario tablet
    participant API as SalesController
    participant UC as ConfirmSaleUseCase
    participant INV as InventoryService
    participant IDEM as IdempotencyService
    participant DB as PostgreSQL
    U->>API: POST /sales/:id/confirm + Idempotency-Key
    API->>API: JWT + permisos + alcance sucursal
    API->>IDEM: reservar clave (hash de solicitud)
    IDEM-->>API: nueva o replay de respuesta
    API->>UC: ejecutar
    UC->>DB: BEGIN
    UC->>DB: SELECT sale FOR UPDATE (status=DRAFT)
    UC->>INV: validar disponibilidad (no descuenta)
    alt no disponible
        INV-->>UC: SALE_INSUFFICIENT_STOCK
        UC->>DB: ROLLBACK
        UC-->>API: 409
    end
    UC->>DB: UPDATE sale status=CONFIRMED, delivery_status=PENDING
    UC->>DB: INSERT audit_logs
    UC->>DB: COMMIT
    IDEM->>DB: guardar respuesta recuperable
    UC-->>API: venta confirmada
    API-->>U: 200 + documento
```

### 24.1.1 Entrega y salida de inventario

```mermaid
sequenceDiagram
    autonumber
    participant U as Usuario almacén
    participant API as DeliveriesController
    participant UC as ConfirmDeliveryUseCase
    participant INV as InventoryService
    participant DB as PostgreSQL
    U->>API: POST /deliveries/:id/confirm + Idempotency-Key
    API->>UC: ejecutar
    UC->>DB: BEGIN
    UC->>DB: lock delivery + sale
    UC->>INV: validar y descontar cantidades entregadas
    alt stock insuficiente
        INV-->>UC: error
        UC->>DB: ROLLBACK
        UC-->>API: 409
    end
    UC->>DB: INSERT inventory_movements (SALE_EXIT)
    UC->>DB: UPDATE inventory_balances
    UC->>DB: UPDATE product_units SET status=SOLD (serializados)
    UC->>DB: consumir reservas activas
    UC->>DB: UPDATE sale delivery_status
    UC->>DB: COMMIT
    UC-->>API: entrega confirmada
```

### 24.2 Conversión de cotización

```mermaid
flowchart TD
    A[Cotización APPROVED vigente] --> B{Permiso sales.sale.create}
    B -->|no| X[403]
    B -->|sí| C[BEGIN]
    C --> D[UPDATE quotation SET status=CONVERTED WHERE status=APPROVED]
    D -->|0 filas| Y[409 ya convertida o inválida]
    D -->|1 fila| E[Revalidar precios, stock y reservas]
    E -->|falla| R[ROLLBACK]
    E -->|ok| F[INSERT sale + sale_items con snapshots]
    F --> G[COMMIT]
    G --> H[Venta en DRAFT para confirmación]
```

### 24.3 Reasignación de vendedor

```mermaid
sequenceDiagram
    autonumber
    participant A as Administrador
    participant S as SalesService
    participant C as CommissionService
    participant DB as PostgreSQL
    A->>S: POST /sales/:id/reassign-seller (nuevo vendedor + motivo)
    S->>S: validar permiso y motivo no vacío
    S->>DB: BEGIN
    S->>DB: lock sale; leer seller actual
    S->>DB: UPDATE sale SET seller_id = nuevo
    S->>DB: INSERT sale_attribution_history
    S->>C: evaluar comisiones existentes (si Fase 6 activa)
    alt comisión no liquidada
        C->>DB: marcar para recálculo / nueva versión
    else comisión liquidada o pagada
        C->>DB: INSERT commission_adjustment (negativo anterior / positivo nuevo)
    end
    Note over S,C: En Fase 5 no hay comisiones definitivas; solo se conserva la base para Fase 6
    S->>DB: INSERT audit_logs (antes/después + motivo)
    S->>DB: COMMIT
```

### 24.4 Recepción de compra

```mermaid
flowchart TD
    A[Orden APPROVED/PARTIALLY_RECEIVED] --> B[Crear recepción DRAFT con líneas]
    B --> C[Ingresar cantidades y seriales]
    C --> D{Confirmar?}
    D -->|sí| E[BEGIN + lock orden]
    E --> F{¿cantidad <= pendiente?}
    F -->|no| X[409 RECEIPT_EXCEEDS_PENDING]
    F -->|sí| G[INSERT product_units si serializado]
    G --> H[INSERT inventory_movements PURCHASE_ENTRY]
    H --> I[UPDATE balances]
    I --> J[UPDATE order_item.quantity_received]
    J --> K{¿todo recibido?}
    K -->|sí| L[order RECEIVED]
    K -->|no| M[order PARTIALLY_RECEIVED]
    L --> N[COMMIT + auditoría]
    M --> N
```

### 24.5 Transferencia

```mermaid
stateDiagram-v2
    [*] --> DRAFT
    DRAFT --> IN_TRANSIT: send (salida origen + entrada TRANSIT)
    IN_TRANSIT --> PARTIALLY_RECEIVED: receive parcial
    IN_TRANSIT --> RECEIVED: receive total
    IN_TRANSIT --> CANCELLED: cancel (reverso a origen)
    PARTIALLY_RECEIVED --> RECEIVED: receive resto
    PARTIALLY_RECEIVED --> RECEIVED: close with differences
    DRAFT --> CANCELLED: cancel sin movimientos
    RECEIVED --> [*]
    CANCELLED --> [*]
```

**Regla v1.1:** una transferencia parcialmente recibida no se cancela; se cierra con diferencias, registrando daño o baja aprobada por cada unidad no recibida.

### 24.6 Devolución de cliente

```mermaid
flowchart TD
    A[Venta entregada] --> B[Crear devolución DRAFT con líneas y motivo]
    B --> C[Recepción física: unidades RETURNED + movimiento RETURN entrada]
    C --> D[Inspección por línea]
    D --> E{Disposición}
    E -->|RESTOCK| F[Unidad AVAILABLE]
    E -->|REPAIR| G[Unidad IN_REPAIR]
    E -->|DAMAGED| H[Unidad DAMAGED]
    E -->|SCRAP| I[Unidad RETIRED]
    F --> J[Cerrar devolución + auditoría]
    G --> J
    H --> J
    I --> J
```

**Regla:** ninguna unidad vuelve a `AVAILABLE` antes de la recepción física y la inspección.

### 24.7 Devolución a proveedor

```mermaid
flowchart TD
    A[Devolución a proveedor DRAFT] --> B[Seleccionar unidades/cantidades]
    B --> C[Confirmar con aprobación]
    C --> D[Registrar RETURN de salida]
    D --> E[Actualizar saldo/unidades]
    E --> F[Auditoría + documento]
```

---

## 25. Dependencias entre módulos (matriz resumida)

| Módulo | Depende de | Es dependencia de |
|---|---|---|
| auth | users, roles, permissions, audit | todos |
| inventory | products, warehouses, audit | sales, deliveries, purchases, transfers, adjustments, returns, manufacturing |
| sales | customers, products, inventory, documents, audit | deliveries, returns, reports, dashboard |
| deliveries | sales, inventory, audit | reports |
| returns | sales, purchases, inventory, audit | reports |
| purchases | suppliers, products, inventory, documents, audit | returns, reports |
| quotations | customers, products, sales | reports |
| commissions (Fase 6) | sellers, sales, audit | reports |
| manufacturing | products, inventory | reports |
| documents | storage, audit | sales, purchases, quotations, partners |
| reports | lectura de todos | dashboard |

---

## 26. Criterios de aceptación por módulo (plantilla)

Cada módulo se considera terminado solo si cumple:

- [ ] Entidades y migraciones aplicadas y reversibles en staging.
- [ ] Endpoints documentados en OpenAPI con permisos declarados.
- [ ] Validaciones de backend y reglas de dominio probadas.
- [ ] Transacciones e idempotencia donde aplique.
- [ ] Auditoría de operaciones sensibles.
- [ ] UI con estados de carga, vacío, error y sin permiso.
- [ ] Permisos verificados en frontend y backend.
- [ ] Pruebas unitarias, de integración y E2E del flujo.
- [ ] Sin botones sin funcionalidad ni datos simulados.
- [ ] Documentación de endpoints, permisos y pendientes actualizada.
