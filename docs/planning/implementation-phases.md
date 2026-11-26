# Plan de Implementación por Fases

**EUMAQUIMIN ERP — Arquitectura v1.2 — Fase 0 (Revisión definitiva)**
**Versión del plan:** 1.2 · **Fecha:** 2026-11-24
**Uso:** backlog de referencia para ejecutar cada fase. No sustituye la aprobación de la fase anterior.
**Estado:** Fase 1 **BLOQUEADA** hasta cumplir el gate de [fase-0-cierre-definitivo-v1.2.md](../review/fase-0-cierre-definitivo-v1.2.md).
**Definition of Done (DoD) global:** ver §10.

---

## 1. Fase 1 — Fundación del sistema

### 1.1 Backlog

| ID | Tarea | Entregable |
|---|---|---|
| F1-01 | Crear repositorio, ramas, `.gitignore`, `.env.example`, convenciones | Repo base |
| F1-02 | Configurar NestJS con TypeScript estricto, ESLint, Prettier, scripts | Backend base |
| F1-03 | Configuración validada por entorno (falla al arrancar si falta) | `config/` |
| F1-04 | Prisma + PostgreSQL + migración inicial (`users`, `roles`, `permissions`, `sessions`, `branches`) | Migración 001 |
| F1-05 | Seed idempotente de roles, permisos y superadministrador | Seeds |
| F1-06 | Auth: login, refresh con rotación, logout, logout-all, recuperación | Módulo auth |
| F1-07 | Bloqueo por intentos fallidos y política de contraseñas | auth |
| F1-08 | Guards: JWT, permisos, alcance por sucursal | `common/guards` |
| F1-09 | Auditoría básica append-only | Módulo audit |
| F1-10 | OpenAPI + `/api/v1/health` | Swagger + health |
| F1-11 | Next.js App Router + Tailwind + shadcn/ui + tokens | Frontend base |
| F1-12 | Tema claro/oscuro/automático sin FOUC, persistido por usuario | Theming |
| F1-13 | Layout: sidebar, topbar, breadcrumbs, selector de sucursal, perfil | Shell |
| F1-14 | Login, recuperación y cambio de contraseña (UI) | Pantallas auth |
| F1-15 | `usePermissions`, páginas 403/404, estados de carga/vacío/error | Base UI |
| F1-16 | Dockerfiles multi-stage, Compose, Nginx, TLS | Infra |
| F1-17 | Backups diarios + prueba de restauración | Operación |
| F1-18 | CI: lint, typecheck, tests, build, auditoría de dependencias | Pipeline |
| F1-19 | **〔v1.2〕** Entidad `idempotency_keys` + interceptor + expiración 48 h | Idempotencia |
| F1-20 | **〔v1.2〕** Gestión de sesiones: listar, revocar individual y global, límite concurrente | Sesiones |
| F1-21 | **〔v1.2〕** CSRF double-submit + validación `Origin`/`Referer` + CORS explícito | Hardening |
| F1-22 | **〔v1.2〕** Docker Compose de staging, Nginx, TLS y health checks reales | Staging |
| F1-23 | **〔v1.2〕** Pruebas obligatorias de Fase 1 (15 casos) y negativas de permisos | Tests |
| F1-24 | **〔v1.2〕** Redacción financiera en API y auditoría; prueba sin `view_financial` | Seguridad |
| F1-25 | **〔v1.2〕** Correlation ID / trace ID y logs estructurados | Observabilidad |
| F1-26 | **〔v1.2〕** Informe `docs/review/fase-1-entrega.md` y evidencias | Documentación |

### 1.2 Criterios de aceptación

- [ ] El backend no arranca con configuración inválida o secreto ausente.
- [ ] Login, refresh con rotación y revocación funcionan; reuso de refresh revoca la familia.
- [ ] Un usuario restringido solo ve sus sucursales.
- [ ] Tema cambia sin recarga y sin destello; persiste al reingresar.
- [ ] Ningún componente con fondo blanco fijo en modo oscuro.
- [ ] Auditoría registra login, logout, intento fallido y cambios de rol.
- [ ] `docker compose up` reproducible; PostgreSQL no expuesto; TLS válido.
- [ ] Backup generado y **restaurado** con éxito en staging.
- [ ] CI verde y sin secretos en el repositorio.
- [ ] Credenciales expuestas rotadas y `importanteDatos.txt` eliminado del equipo (R-SEC-01), con confirmación del propietario.
- [ ] **〔v1.2〕** Migraciones aplican desde base limpia; constraints SQL personalizadas probadas.
- [ ] **〔v1.2〕** Usuario sin `view_financial` no recibe campos financieros en API, auditoría ni documentos.
- [ ] **〔v1.2〕** Creador y aprobador distintos donde la política esté activa (o excepción auditada).
- [ ] **〔v1.2〕** Reutilizar `Idempotency-Key` con contenido distinto devuelve 422.
- [ ] **〔v1.2〕** Límite de sesiones concurrentes aplicado y visible.
- [ ] **〔v1.2〕** Las 15 pruebas obligatorias de [test-matrix.md](test-matrix.md) están verdes.

### 1.3 Bloqueantes

**Gate de inicio:** DP-01, DP-02, DP-19, DP-20, DP-22, DP-26 y R-SEC-01 cerrado.
**Antes del cierre de Fase 1:** DP-43, DP-44, DP-46 (valores por defecto seguros mientras se aprueban).

---

## 2. Fase 2 — Estructura empresarial

### 2.1 Backlog

| ID | Tarea | Entregable |
|---|---|---|
| F2-01 | CRUD sucursales con código único y estado | Módulo branches |
| F2-02 | CRUD almacenes con tipo, sucursal, responsable | Módulo warehouses |
| F2-03 | CRUD usuarios, asignación de roles y sucursales, revocación de sesiones | users |
| F2-04 | Gestión de roles y matriz de permisos | roles |
| F2-05 | CRUD socios con participación y capital comprometido | partners |
| F2-06 | Tipos de movimiento de capital configurables | capital |
| F2-07 | Movimientos de capital con confirmación, reverso y documento de respaldo | capital |
| F2-08 | Resumen de capital: comprometido, aportado, pendiente, participación | capital |
| F2-09 | CRUD empleados y vendedores, sucursales asignadas | employees, sellers |
| F2-10 | CRUD clientes con contactos e historial | customers |
| F2-11 | CRUD proveedores con contactos e historial | suppliers |
| F2-12 | Configuración de empresa y catálogos base | configuration |
| F2-13 | UI de todos los maestros con tablas, filtros y formularios | Frontend |
| F2-14 | Pruebas de permisos y alcance por sucursal | Tests |
| F2-15 | Auditoría de cambios de maestros y capital | audit |

### 2.2 Criterios de aceptación

- [ ] Códigos únicos y validaciones de backend.
- [ ] Suma de participación de socios activos = 100 % (o validación explícita si no hay socios).
- [ ] Capital aportado/pendiente correcto y trazable por movimiento.
- [ ] Movimiento confirmado inmutable; reverso funcional.
- [ ] Usuario desactivado pierde acceso inmediatamente.
- [ ] Vendedor con varias sucursales opera según alcance.
- [ ] No se elimina cliente/proveedor con documentos.
- [ ] Todos los formularios validan y muestran errores del backend.

### 2.3 Bloqueantes

DP-04, DP-16, DP-31, DP-42.

---

## 3. Fase 3 — Productos e inventario

### 3.1 Backlog

| ID | Tarea | Entregable |
|---|---|---|
| F3-01 | Categorías jerárquicas con validación de ciclos | categories |
| F3-02 | Marcas y unidades de medida con decimales | brands, uom |
| F3-03 | CRUD productos con `tracking_mode`, tipo, precio, costo | products |
| F3-04 | Variantes con atributos y SKU independiente | variants |
| F3-05 | Unidades serializadas con estado y ubicación | product-units |
| F3-06 | Entidad barcode con destino único y unicidad global | barcodes |
| F3-07 | Generación de SKU/código interno configurable | barcodes |
| F3-08 | Servicio de resolución de escaneo con contextos | barcodes |
| F3-09 | Plantillas de etiquetas A4 y térmica | labels |
| F3-10 | Saldos por producto/variante/almacén con constraints | inventory |
| F3-11 | Kardex inmutable con saldo corrido | inventory |
| F3-12 | Ajustes con motivo, aprobación e idempotencia | adjustments |
| F3-13 | Conteos físicos que generan ajustes | stock-counts |
| F3-14 | Transferencias con estados, recepción parcial, cierre con diferencias y trazabilidad por línea | transfers |
| F3-15 | Reservas explícitas, resolución transaccional de vencidas y job de expiración | reservations |
| F3-16 | Importación Excel con preview, duplicados y `OPENING_BALANCE` | import |
| F3-17 | Componente de escaneo HID y cámara reutilizable | scanner UI |
| F3-18 | UI de productos, inventario, kardex, transferencias y ajustes | Frontend |
| F3-19 | Pruebas de concurrencia de inventario, reservas vencidas y transferencias | Tests |
| F3-20 | Job de reconciliación kardex/saldos/unidades (detecta, no corrige) | inventory |
| F3-21 | **〔v1.2〕** Migraciones SQL para `NULLS NOT DISTINCT`, índices parciales, triggers y CHECK | Migraciones |
| F3-22 | **〔v1.2〕** Asignación atómica de `sequence_number` y prueba de concurrencia | inventory |

### 3.2 Criterios de aceptación

- [ ] Se crean y operan las tres modalidades sin ambigüedad.
- [ ] SKU, barcode y serial no se confunden; constraints activos.
- [ ] Un código no puede apuntar a dos destinos.
- [ ] No se generan EAN ficticios.
- [ ] Importación de ~1.000 productos con informe de errores y stock inicial correcto.
- [ ] Kardex cuadra con el saldo después de cada operación.
- [ ] Movimientos no se pueden editar ni borrar (trigger).
- [ ] Transferencia no se recibe sin confirmación; recepción parcial correcta.
- [ ] **〔v1.2〕** Reserva serializada vencida libera la unidad aunque el job no haya ejecutado.
- [ ] **〔v1.2〕** Cierre de transferencia exige `pending = 0` y disposición de cada unidad.
- [ ] **〔v1.2〕** Secuencias de kardex únicas bajo concurrencia.
- [ ] Pruebas: N ventas concurrentes sobre stock 1 → 1 éxito.
- [ ] Escaneo funciona con lector HID y cámara en tablet.

### 3.3 Bloqueantes

DP-08, DP-10, DP-12, DP-18, DP-25, DP-30, DP-32, DP-38.

---

## 4. Fase 4 — Compras y recepciones

### 4.1 Backlog

| ID | Tarea | Entregable |
|---|---|---|
| F4-01 | Solicitudes de compra con estado y aprobación | purchases |
| F4-02 | Órdenes de compra con líneas, descuentos e impuestos configurables | purchases |
| F4-03 | Flujo de aprobación por umbral | purchases |
| F4-04 | Recepciones totales y parciales | receipts |
| F4-05 | Creación de unidades serializadas en recepción | receipts + units |
| F4-06 | Movimientos `PURCHASE_ENTRY` y actualización de saldos | inventory |
| F4-07 | Idempotencia de recepción | receipts |
| F4-08 | PDF de orden y recepción | documents |
| F4-09 | UI de compras y recepción con escaneo | Frontend |
| F4-10 | Pruebas de recepción parcial, exceso y concurrencia | Tests |

### 4.2 Criterios de aceptación

- [ ] La orden no altera inventario.
- [ ] Recepción confirmada incrementa stock y crea seriales.
- [ ] No se recibe más de lo pendiente.
- [ ] Recepción repetida no duplica ingreso.
- [ ] Estado de orden coherente (`APPROVED` → `PARTIALLY_RECEIVED` → `RECEIVED`).
- [ ] Documento PDF conserva datos del momento de generación.

### 4.3 Bloqueantes

DP-13, DP-03, DP-46.

---

## 5. Fase 5 — Cotizaciones y ventas

### 5.1 Backlog

| ID | Tarea | Entregable |
|---|---|---|
| F5-01 | CRUD cotizaciones con estados y vigencia | quotations |
| F5-02 | PDF de cotización y descarga | documents |
| F5-03 | Conversión transaccional única a venta | quotations, sales |
| F5-04 | Venta directa con líneas, descuentos y snapshots | sales |
| F5-05 | Confirmación transaccional con validación de stock y reservas | sales |
| F5-06 | Validación de unidades serializadas en venta | sales |
| F5-07 | Idempotencia de confirmación | sales |
| F5-08 | Anulación con motivo, reverso y ajuste de comisión | sales |
| F5-09 | Reasignación de vendedor con historial y motivo | sales |
| F5-10 | Pagos y medios configurables | payments |
| F5-11 | PDF/venta y documentos comerciales | documents |
| F5-12 | UI de venta optimizada para tablet con escaneo | Frontend |
| F5-13 | Pruebas de flujo completo y concurrencia de ventas | Tests |

### 5.2 Criterios de aceptación

- [ ] Cotización no descuenta stock.
- [ ] Conversión única; segunda intentona devuelve 409.
- [ ] Venta confirmada descuenta stock y genera comisión y auditoría.
- [ ] Venta anulada genera reverso y no borra el registro.
- [ ] Reasignación no cambia `createdBy` y deja historial con motivo.
- [ ] Sin sobreventa bajo concurrencia.
- [ ] UI de venta usable en tablet: búsqueda, escaneo, cantidades, totales.
- [ ] Totales calculados en backend; el cliente no los impone.

### 5.3 Bloqueantes

DP-05, DP-07, DP-11, DP-14, DP-34, DP-36.

---

## 6. Fase 6 — Comisiones y fabricación

### 6.1 Backlog

| ID | Tarea | Entregable |
|---|---|---|
| F6-01 | Reglas de comisión con ámbito, vigencia y prioridad | commissions |
| F6-02 | Motor de cálculo con base configurable y snapshot | commissions |
| F6-03 | Generación de comisiones en confirmación de venta | commissions |
| F6-04 | Aprobación/rechazo de comisiones | commissions |
| F6-05 | Liquidaciones por vendedor y periodo | commissions |
| F6-06 | Pagos de liquidación inmutables | commissions |
| F6-07 | Ajustes por reasignación o anulación | commissions |
| F6-08 | Modelo de fabricación aprobado: BOM y órdenes | manufacturing |
| F6-09 | Consumo de materiales y entrada de producto terminado | manufacturing |
| F6-10 | UI de comisiones y fabricación | Frontend |
| F6-11 | Pruebas de cálculo, liquidación única y ajustes | Tests |

### 6.2 Criterios de aceptación

- [ ] Comisión = regla vigente aplicada a la base configurada, con snapshot.
- [ ] Sin regla activa no se inventan porcentajes.
- [ ] Liquidación única por periodo; pago inmutable.
- [ ] Reasignación tras liquidación genera ajuste, no edición.
- [ ] Fabricación consume materiales y genera `MANUFACTURING_ENTRY`.
- [ ] Costeo según DP-09 aprobado.

### 6.3 Bloqueantes

DP-05, DP-06, DP-09.

---

## 7. Fase 7 — Reportes y dashboard

### 7.1 Backlog

| ID | Tarea | Entregable |
|---|---|---|
| F7-01 | Dashboard ejecutivo con indicadores por permiso | dashboard |
| F7-02 | Reportes de ventas, inventario, compras, vendedores, comisiones, socios | reports |
| F7-03 | Filtros server-side y paginación | reports |
| F7-04 | Exportación PDF y Excel | documents |
| F7-05 | Ocultamiento de datos financieros sin permiso | reports |
| F7-06 | UI de reportes con gráficos adaptados al tema | Frontend |
| F7-07 | Pruebas de consistencia de indicadores | Tests |

### 7.2 Criterios de aceptación

- [ ] Indicadores coinciden con consultas directas a la base.
- [ ] Datos financieros no se devuelven sin `view_financial`.
- [ ] Exportaciones respetan filtros aplicados.
- [ ] Reportes grandes responden dentro de RNF-01.
- [ ] Gráficos legibles en ambos temas.

---

## 8. Fase 8 — Pruebas, seguridad y producción

### 8.1 Backlog

| ID | Tarea | Entregable |
|---|---|---|
| F8-01 | Pruebas E2E de los 18 flujos | Suite E2E |
| F8-02 | Pruebas de seguridad (permisos, IDOR, uploads, rate limit) | Informe |
| F8-03 | Pruebas de concurrencia y carga | Informe |
| F8-04 | Optimización de consultas e índices | Informe |
| F8-05 | Verificación de backup y restauración documentada | Acta |
| F8-06 | Despliegue definitivo en VPS | Producción |
| F8-07 | Runbook operativo y de incidentes | Documento |
| F8-08 | Capacitación por rol | Material + acta |
| F8-09 | Cierre de pendientes y deuda técnica | Registro |

### 8.2 Criterios de aceptación

- [ ] 18 flujos verdes en staging y producción.
- [ ] Sin hallazgos críticos de seguridad abiertos.
- [ ] Restauración probada con RTO medido.
- [ ] Usuarios capacitados y manuales entregados.
- [ ] Monitoreo y alertas activos.

---

## 9. Matriz de pruebas por fase

| # | Flujo obligatorio (§27) | Fase |
|---|---|---|
| 1 | Registro de producto | 3 |
| 2 | Registro de producto serializado | 3 |
| 3 | Registro de producto con variantes | 3 |
| 4 | Generación de código interno | 3 |
| 5 | Escaneo de producto | 3 |
| 6 | Compra | 4 |
| 7 | Recepción de compra | 4 |
| 8 | Transferencia entre almacenes | 3 |
| 9 | Cotización | 5 |
| 10 | Conversión de cotización a venta | 5 |
| 11 | Venta directa | 5 |
| 12 | Anulación de venta | 5 |
| 13 | Reasignación de vendedor | 5 |
| 14 | Generación de comisiones | 6 |
| 15 | Liquidación de comisiones | 6 |
| 16 | Ajuste de inventario | 3 |
| 17 | Importación inicial | 3 |
| 18 | Generación de documentos | 4–5 |

---

## 10. Definition of Done global

Un módulo/fase se considera terminado solo si:

1. **Funcional:** cumple los criterios de aceptación de su fase.
2. **Datos:** migraciones aplicadas y probadas en staging; constraints e índices presentes.
3. **Seguridad:** permisos declarados y probados; sin datos financieros expuestos sin permiso.
4. **Validación:** backend valida todo; frontend muestra errores.
5. **Transacciones:** operaciones críticas atómicas e idempotentes.
6. **Auditoría:** acciones sensibles registradas con antes/después.
7. **UI:** estados de carga, vacío, error y sin permiso; ambos temas correctos.
8. **Pruebas:** unitarias, integración y E2E del flujo; pruebas negativas.
9. **Documentación:** endpoints, permisos, decisiones y pendientes actualizados.
10. **Sin simulaciones:** nada marcado como terminado sin persistencia real en PostgreSQL (§30.16–30.19).
11. **Sin botones muertos** ni formularios sin validación.
12. **Revisión:** code review aprobado y CI verde.

---

## 11. Quality gates por fase

| Gate | Criterio |
|---|---|
| G1 — Compila | Build backend y frontend sin errores; typecheck estricto |
| G2 — Pruebas | Suite de la fase verde; sin tests omitidos en flujos críticos |
| G3 — Seguridad | Sin secretos; permisos probados; dependencias auditadas |
| G4 — Datos | Migración aplicada y reversible en staging |
| G5 — Operación | Health checks, logs y backup funcionando |
| G6 — Aceptación | Acta del negocio con demo funcional |

Un gate fallido bloquea el avance de fase.

---

## 12. Estimación resumida

| Fase | Duración | Acumulado |
|---|---|---|
| 0 | 2 semanas | 2 |
| 1 | 3–4 semanas | 5–6 |
| 2 | 2–3 semanas | 7–9 |
| 3 | 4–5 semanas | 11–14 |
| 4 | 3–4 semanas | 14–18 |
| 5 | 4–5 semanas | 18–23 |
| 6 | 3–4 semanas | 21–27 |
| 7 | 2–3 semanas | 23–30 |
| 8 | 3–4 semanas | 26–34 |

Incluye buffer del 15 %. Sujeto a recalibración y a la disponibilidad de decisiones de negocio.
