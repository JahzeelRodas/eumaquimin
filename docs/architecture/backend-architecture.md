# Arquitectura Backend — NestJS

**EUMAQUIMIN ERP — Arquitectura v1.2 — Fase 0 (Revisión definitiva)**
**Fecha de revisión:** 2026-11-24
**Stack:** Node.js LTS · NestJS · TypeScript estricto · Prisma ORM · PostgreSQL · REST + OpenAPI · JWT + refresh tokens · class-validator/class-transformer

---

## 1. Estructura del proyecto

```
backend/
  prisma/
    schema.prisma
    migrations/
    seed/
      roles.seed.ts
      permissions.seed.ts
      catalogs.seed.ts
      superadmin.seed.ts
  src/
    main.ts
    app.module.ts
    config/
      env.schema.ts
      configuration.ts
      swagger.config.ts
    common/
      decorators/        # @CurrentUser, @Permissions, @Public, @BranchScope
      guards/            # JwtAuthGuard, PermissionsGuard, BranchScopeGuard
      interceptors/      # TransformInterceptor, AuditContextInterceptor, Timeout, Idempotency
      filters/           # AllExceptionsFilter, PrismaExceptionFilter
      pipes/             # ValidationPipe global (class-validator)
      exceptions/        # DomainError, NotFound, Conflict, BusinessRuleViolation
      dto/               # PaginationQueryDto, ApiResponseDto
      utils/             # money, dates, pagination
      events/            # DomainEvent base, EventBus wrapper
      transactions/      # UnitOfWork
    database/
      prisma.service.ts
      prisma.module.ts
    modules/
      auth/
      users/
      roles/
      permissions/
      partners/
      capital/
      branches/
      warehouses/
      employees/
      sellers/
      customers/
      suppliers/
      categories/
      brands/
      units-of-measure/
      products/
      product-variants/
      product-units/
      barcodes/
      inventory/
      transfers/
      adjustments/
      reservations/
      idempotency/       # 〔v1.1〕 registro central de claves
      purchases/
      receipts/
      quotations/
      sales/
      deliveries/        # 〔v1.1〕
      payments/
      returns/           # 〔v1.1〕 cliente y proveedor
      commissions/
      manufacturing/
      documents/
      storage/
      reports/
      dashboard/
      notifications/
      audit/
      configuration/
    jobs/
      reservations-expiry.job.ts
      quotations-expiry.job.ts
      idempotency-purge.job.ts
      backups.job.ts
  test/
    unit/
    integration/
    e2e/
    concurrency/
```

Cada módulo sigue la misma plantilla interna:

```
modules/sales/
  sales.module.ts
  sales.controller.ts
  sales.service.ts              # fachada pública (API interna)
  application/
    confirm-sale.use-case.ts
    cancel-sale.use-case.ts
    create-sale.use-case.ts
  domain/
    sale.entity.ts
    sale-status.ts
    sale.rules.ts
  infrastructure/
    sales.repository.ts
    sale.mapper.ts
  dto/
    create-sale.dto.ts
    confirm-sale.dto.ts
    sale-response.dto.ts
  public/
    sales.facade.ts             # interfaz consumible por otros módulos
```

---

## 2. Capas y responsabilidades

| Capa | Responsabilidad | Prohibido |
|---|---|---|
| Controller | Contrato HTTP, DTO, guards, códigos de estado | Reglas de negocio, acceso a Prisma |
| Application (use case) | Orquestación, transacción, idempotencia, eventos | Cálculos de presentación |
| Domain | Invariantes, transiciones de estado, políticas puras | Dependencias de NestJS o Prisma |
| Infrastructure | Repositorios Prisma, mappers, adaptadores | Reglas de negocio |
| Public facade | API interna estable para otros módulos | Exponer entidades internas |

**Regla:** ningún controller llama a Prisma; ningún módulo externo importa el repositorio de otro.

---

## 3. Configuración y validación de entorno

- Validación del entorno al arrancar con **class-validator** (`plainToInstance` + `validateSync`) o Joi: la aplicación **no inicia** con variables faltantes o inválidas. **〔v1.1〕** Zod se reserva exclusivamente para el frontend; el backend usa class-validator, evitando dos sistemas de validación.
- Variables agrupadas: `APP_*`, `DATABASE_*`, `JWT_*`, `STORAGE_*`, `MAIL_*` (opcional), `DOCUMENTS_*`, `BACKUP_*`, `IDEMPOTENCY_*`.
- Secretos solo por entorno; nunca en el repositorio (§22).
- `NODE_ENV` controla Swagger (deshabilitado en producción o protegido), logs y CORS.

---

## 4. Contrato de API

### 4.1 Convenciones

- Base: `/api/v1`.
- Recursos en plural y kebab-case: `/api/v1/purchase-orders`.
- Acciones no CRUD como subrutas explícitas: `POST /sales/{id}/confirm`, `POST /deliveries/{id}/confirm`, `POST /returns/{id}/receive`.
- Paginación: `?page=1&pageSize=25&sort=-createdAt&search=...&filter[...]=...`.
- Respuesta de listado:

```json
{
  "data": [ ... ],
  "meta": { "page": 1, "pageSize": 25, "total": 1234, "totalPages": 50 }
}
```

- Errores con formato estable (inspirado en RFC 7807):

```json
{
  "statusCode": 409,
  "code": "SALE_INSUFFICIENT_STOCK",
  "message": "Stock insuficiente para el producto X en el almacén Y",
  "details": [{ "productId": "...", "requested": 5, "available": 2 }],
  "traceId": "...",
  "timestamp": "2026-01-01T00:00:00.000Z",
  "path": "/api/v1/sales/123/confirm"
}
```

- Códigos de negocio (`code`) estables y documentados; el frontend traduce a mensajes.
- **〔v1.1〕** `Idempotency-Key` obligatorio en: confirmar venta, confirmar entrega, confirmar recepción, convertir cotización, enviar/recibir/cerrar transferencia, aplicar ajuste, recibir/cerrar devolución, confirmar pago, liquidar comisión, registrar movimiento de capital.

### 4.2 Versionado

- Cambios incompatibles → `/api/v2`. Adiciones compatibles dentro de `v1`.
- OpenAPI generado con `@nestjs/swagger`, publicado en `/api/docs` (protegido en producción).

### 4.3 OpenAPI

- DTOs decorados con `@ApiProperty`.
- Documentar permisos requeridos por endpoint mediante `@ApiSecurity`/descripción.
- Validar en CI que el contrato se genere sin errores.

---

## 5. Validación y transformación

- `ValidationPipe` global con `whitelist: true`, `forbidNonWhitelisted: true`, `transform: true`.
- DTOs con `class-validator`; reglas de negocio complejas en el dominio, no solo en DTO.
- Normalización: trim, emails en minúsculas, códigos en mayúsculas cuando aplique.
- Rechazo de campos desconocidos para evitar mass assignment.
- Límites de tamaño de payload y de arrays (p. ej. máximo de líneas por venta configurable).
- **〔v1.1〕** No se usa `ZodValidationPipe` en el backend. Un único sistema de validación de entrada (class-validator) evita divergencias con Swagger.

---

## 6. Autenticación y autorización

- `JwtAuthGuard` global; rutas públicas marcadas con `@Public()` (login, refresh, health, recuperación de contraseña).
- `PermissionsGuard` con `@RequirePermissions('sales.sale.confirm')`.
- `BranchScopeGuard` / `WarehouseScopeGuard`: verifica que el recurso solicitado pertenezca al alcance del usuario; nunca confiar en el `branchId` enviado por el cliente.
- **〔v1.1〕** Separación de funciones: guard/decorador `@RequireDifferentUser()` en aprobaciones (compras, ajustes, devoluciones, liquidaciones, capital) cuando la política está activa (DP-46).
- Autoridad final siempre en backend (§7, §22).

Detalle completo en [security.md](security.md).

---

## 7. Transacciones y unidad de trabajo

### 7.1 Patrón

`UnitOfWork` envuelve `prisma.$transaction` y expone el cliente transaccional a los repositorios participantes. Los casos de uso declaran el nivel de aislamiento.

| Operación | Aislamiento | Bloqueos |
|---|---|---|
| Confirmar venta (sin inventario) | `READ COMMITTED` | Venta; valida disponibilidad sin descontar |
| Confirmar entrega (salida) | `READ COMMITTED` + `SELECT ... FOR UPDATE` sobre saldos/unidades | Saldos ordenados por `id`, unidades serializadas |
| Confirmar recepción | `READ COMMITTED` + lock de la orden | `purchase_order` y líneas |
| Convertir cotización | `READ COMMITTED` + `UPDATE ... WHERE status='APPROVED'` | Cotización y venta |
| Transferencia (envío/recepción/cierre) | `READ COMMITTED` + lock de transferencia | Transferencia, saldos y ubicación `TRANSIT` |
| Ajuste de inventario | `READ COMMITTED` + lock de saldos | Saldos afectados |
| Devolución de cliente (recepción/inspección) | `READ COMMITTED` + lock de devolución y unidades | Devolución, unidades, saldos |
| Devolución a proveedor | `READ COMMITTED` + lock de saldos | Saldos y unidades |
| Liquidación de comisiones | `SERIALIZABLE` si hay riesgo de doble liquidación | Comisiones del periodo |
| Movimiento de capital | `READ COMMITTED` + lock del socio | Socio y movimiento |

### 7.2 Reglas

1. Ordenar siempre los bloqueos por `id` para evitar deadlocks.
2. Reintentar hasta 3 veces ante `40001` (serialization failure) o `40P01` (deadlock), con backoff.
3. Prohibido realizar llamadas HTTP externas dentro de una transacción.
4. Toda escritura de saldo va acompañada de su movimiento de kardex en la misma transacción.
5. La generación de PDF/Excel ocurre **fuera** de la transacción (después del commit) o en un job.
6. **〔v1.1〕** La creación de una fila de saldo inexistente usa upsert + `FOR UPDATE` (ver [database-architecture.md](database-architecture.md) §4); nunca solo `SELECT FOR UPDATE`.
7. **〔v1.1〕** La confirmación de venta **no** escribe kardex. Solo la entrega confirmada genera `SALE_EXIT`.
8. **〔v1.2〕** La vigencia de reservas se evalúa con `now()` de PostgreSQL. Crear reserva, consumir y liberar resuelven primero las reservas vencidas en la misma transacción; el job es solo mantenimiento.
9. **〔v1.2〕** `sequence_number` se obtiene con `UPDATE inventory_balances SET last_sequence = last_sequence + 1 ... RETURNING` bajo el lock del saldo; nunca con `max() + 1`.

### 7.3 Idempotencia centralizada 〔v1.1〕

Se sustituyen las columnas `idempotency_key` por la entidad `idempotency_keys`:

| Campo | Descripción |
|---|---|
| `key` | Valor enviado por el cliente en `Idempotency-Key` |
| `user_id` | Actor que ejecuta |
| `operation` | Código de operación (`sales.confirm`, `deliveries.confirm`, …) |
| `endpoint` | Ruta HTTP |
| `request_hash` | SHA-256 del cuerpo/parámetros canónicos |
| `status` | `IN_PROGRESS`, `COMPLETED`, `FAILED` |
| `response_status` / `response_body` | Respuesta reproducible |
| `resource_type` / `resource_id` | Recurso creado |
| `expires_at` | Retención configurable (DP-43) |

Reglas:

- UNIQUE(`user_id`, `operation`, `key`).
- Misma clave + mismo `request_hash` → se reproduce la respuesta (200/201), sin reejecutar.
- Misma clave + `request_hash` distinto → `422 IDEMPOTENCY_KEY_REUSED`.
- Ejecución concurrente con la misma clave → una gana el INSERT; la otra espera y reproduce o recibe `409 IDEMPOTENCY_IN_PROGRESS`.
- Si la operación falla, la clave queda `FAILED` con la respuesta de error; el cliente puede reintentar con una clave nueva.
- Un interceptor/middleware aplica el mecanismo a las operaciones declaradas; no se implementa por módulo.

Operaciones cubiertas: ventas, entregas, pagos, recepciones, transferencias, ajustes, devoluciones, movimientos de capital, liquidaciones y generación de comisiones.

Retención por defecto: 48 h (DP-43), configurable. La respuesta se conserva mientras la clave esté vigente; una reutilización con contenido distinto devuelve `422` y se audita.

### 7.4 Reservas vencidas y reloj de base de datos 〔v1.2〕

- El backend **no** decide vencimiento con `new Date()`; usa `now()` en la consulta o `transaction_timestamp()`.
- `createReservation()` y `consumeReservation()` ejecutan, dentro de la transacción y tras el lock de la unidad/saldo, la resolución de reservas `ACTIVE` con `expires_at <= now()`.
- Para serializados, si la unidad estaba `RESERVED` y su reserva venció, se devuelve a `AVAILABLE` antes de validar o insertar; así el índice único parcial no entra en conflicto.
- El consumo revalida `status='ACTIVE' AND expires_at > now()`; si venció, no se consume y se aplica la validación vigente.
- La caché `quantity_reserved` se normaliza con la suma efectiva antes de decidir; no puede bloquear stock por datos obsoletos.

---

## 8. Eventos de dominio internos

- Bus en proceso (EventEmitter2) para efectos secundarios no críticos: notificaciones, invalidación de caché, métricas.
- **Nunca** se usa un evento para una escritura de la que dependa la consistencia (p. ej. descontar stock); eso va en la misma transacción.
- Eventos previstos: `SaleConfirmed`, `SaleCancelled`, `SaleDelivered`, `SaleReturnReceived`, `PurchaseReceiptConfirmed`, `TransferSent`, `TransferReceived`, `StockBelowMinimum`, `CommissionGenerated` (Fase 6), `CommissionSettled` (Fase 6), `SellerReassigned`, `QuotationExpired`, `ParticipationChanged`.
- Estructura de evento: `{ id, type, occurredAt, actorId, aggregateId, payload }`.
- Tabla `outbox_events` prevista para futura integración con cola (no se implementa en Fase 1).

---

## 9. Tareas programadas

| Job | Frecuencia | Acción |
|---|---|---|
| Expiración de reservas | cada 5 min | `ACTIVE` vencidas → `EXPIRED`, unidades serializadas vencidas → `AVAILABLE`, ajustar caché. **La disponibilidad no depende del job**: toda consulta filtra/resuelve `expires_at > now()` con reloj de BD |
| Expiración de cotizaciones | diario | `SENT`/`APPROVED` vencidas → `EXPIRED` |
| Recordatorio de stock mínimo | diario | Notificación a responsables |
| Backup lógico | diario | `pg_dump` + verificación coordinada con archivos (DP-45) |
| Limpieza de tokens expirados | diario | Purga de refresh tokens revocados/expirados |
| Purga de idempotencia | diario | Elimina claves con `expires_at < now()` (DP-43) |
| Alerta de transferencias estancadas | diario | Transferencias `IN_TRANSIT`/`PARTIALLY_RECEIVED` > umbral |
| Verificación de salud de documentos | horario | Reintento de documentos fallidos |

Los jobs usan `@nestjs/schedule` con bloqueo por advisory lock de PostgreSQL para evitar ejecución duplicada si se escalara a más de una instancia.

---

## 10. Manejo de errores y logging

- Excepciones de dominio tipadas: `NotFoundError`, `ConflictError`, `BusinessRuleError`, `ForbiddenError`.
- `AllExceptionsFilter` traduce a respuestas estables y registra `traceId`.
- `PrismaExceptionFilter` mapea `P2002` → 409, `P2003` → 409, `P2025` → 404.
- Logs estructurados JSON (pino) con `traceId`, `userId`, `module`, `durationMs`; sin datos sensibles (contraseñas, tokens, PII innecesaria).
- **〔v1.1〕** Los logs y la auditoría redactan campos financieros cuando el contexto no tiene `view_financial`.
- No se filtran stack traces ni mensajes de base de datos al cliente en producción.

---

## 11. Rendimiento

- Índices definidos en [database-architecture.md](database-architecture.md).
- Paginación obligatoria en listados; límite máximo de `pageSize` (100).
- Evitar N+1 con `select` explícito y consultas agregadas para reportes.
- `SELECT` de solo columnas necesarias en listados.
- Caché en memoria opcional solo para catálogos pequeños y estables (roles, permisos, unidades), invalidada por evento.
- Cálculos de dashboard con consultas agregadas indexadas; no recalcular en el cliente.

---

## 12. Pruebas

| Tipo | Herramienta | Alcance |
|---|---|---|
| Unitarias | Jest | Reglas de dominio, cálculos, transiciones de estado |
| Integración | Jest + PostgreSQL de prueba | Repositorios, transacciones, constraints, concurrencia |
| E2E API | Supertest | Flujos completos con permisos reales |
| Concurrencia | Jest + promesas paralelas | Doble venta, doble entrega, doble recepción, doble conversión, sobreventa, doble reserva, doble reversión, doble liquidación |
| Contrato | OpenAPI snapshot | Compatibilidad del contrato |

Base de datos de pruebas: contenedor PostgreSQL efímero, migraciones aplicadas, sin datos ficticios en producción (§30.15).

**〔v1.1〕 Casos de concurrencia obligatorios:**

1. Dos entregas simultáneas de la última unidad → una sola salida.
2. Dos reservas simultáneas de la misma unidad serializada → una sola `ACTIVE`.
3. Reserva vencida + entrega concurrente → no bloquea.
4. Consumo de reserva + salida → una sola salida, sin doble descuento.
5. Recepción repetida con la misma clave → una sola entrada.
6. Recepción parcial concurrente → no excede lo pendiente.
7. Ajuste + entrega concurrentes → saldo = kardex.
8. Reversión doble → rechazada por UNIQUE.
9. Reasignación + liquidación concurrentes → sin doble pago.
10. Transferencia parcial + cierre con diferencias → saldos conservados.
11. **〔v1.2〕** Reserva serializada vencida + nueva reserva → la unidad se libera y la operación tiene éxito.
12. **〔v1.2〕** Dos movimientos concurrentes en el mismo saldo → secuencias únicas y `balance_after` consistente.
13. **〔v1.2〕** Cancelación de transferencia en tránsito → reversión conjunta y sin unidades huérfanas.

Casos funcionales obligatorios: los 18 flujos del §27, consolidados en [test-matrix.md](../planning/test-matrix.md).

---

## 13. Criterios de aceptación del backend (transversal)

- [ ] Arranque falla ante configuración inválida.
- [ ] Todos los endpoints declaran permisos y están documentados en OpenAPI.
- [ ] Ningún endpoint confía en `branchId`, precios, totales ni stock enviados por el cliente.
- [ ] Operaciones críticas son transaccionales e idempotentes con la entidad central.
- [ ] Confirmar venta no mueve inventario; confirmar entrega sí.
- [ ] Errores con `code` estable y `traceId`.
- [ ] Logs sin secretos ni PII innecesaria; auditoría con redacción financiera.
- [ ] Pruebas de concurrencia verdes para venta, entrega, recepción, conversión, transferencia, reserva, reversión y liquidación.
