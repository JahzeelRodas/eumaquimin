# Arquitectura General — EUMAQUIMIN ERP

**EUMAQUIMIN ERP — Arquitectura v1.2 — Fase 0 (Revisión definitiva)**
**Fecha de revisión:** 2026-11-24
**Estado:** propuesta para aprobación
**Documentos relacionados:** [backend](backend-architecture.md) · [frontend](frontend-architecture.md) · [base de datos](database-architecture.md) · [modelo ER](entity-relationship.md) · [módulos](modules.md) · [seguridad](security.md) · [infraestructura](infrastructure.md) · [decision-log](../decisions/decision-log.md)

---

## 1. Propósito y alcance

El sistema es un ERP para una empresa que comercializa maquinaria, equipos, herramientas, repuestos, consumibles y productos fabricados en talleres propios, orientada al sector minero. Debe soportar:

- Operación **multi-sucursal** y **multi-almacén** con permisos por ubicación.
- Catálogo con **tres modalidades de control** (serializado, por cantidad, con variantes) y productos fabricados.
- Compras con recepciones parciales, cotizaciones, ventas, **entregas**, pagos, **devoluciones** y comisiones de vendedores.
- Administración del **capital de tres socios** con trazabilidad de aportaciones y **vigencia histórica de participaciones**.
- Inventario auditable con **kardex inmutable**, reservas, transferencias, **ubicación de tránsito** y ajustes.
- **Auditoría** de operaciones sensibles y control de acceso granular.
- Generación de **documentos** (PDF, Excel, Word) con snapshot histórico.
- Despliegue en un **VPS** propio mediante Docker Compose.

### 1.1 Fuera de alcance en esta etapa

| Excluido | Motivo |
|---|---|
| Microservicios, Kubernetes, colas distribuidas | §2 y §26: monolito modular y Docker Compose |
| Distribución automática de utilidades, dividendos o retiros | §5: requiere definición del negocio |
| Políticas de crédito, cuotas, facturación fiscal y valoración de inventario | §28: reglas no definidas |
| Módulo de fabricación implementado | §17: primero se aprueba el modelo |
| Aplicación móvil nativa / operación offline | No solicitado; se prioriza web responsive para tablets |
| Multi-empresa (multi-tenant SaaS) | No solicitado; el modelo contempla una sola empresa con N sucursales |

---

## 2. Principios rectores

1. **El backend y PostgreSQL son la única fuente de verdad.** El frontend nunca calcula saldos, totales oficiales, comisiones ni disponibilidad.
2. **Inmutabilidad de la historia.** Movimientos de inventario, auditoría y documentos generados no se editan ni se eliminan; se corrigen con movimientos compensatorios o ajustes explícitos.
3. **Separación de identidades.** `createdBy` (quién operó técnicamente), `sellerId` (atribución comercial) y `branchId` (sucursal de la operación) son campos independientes (§8.1).
4. **Trazabilidad de punta a punta.** Toda operación que mueve dinero, inventario o permisos deja rastro auditable con usuario, fecha, IP y valores antes/después.
5. **Configuración antes que código.** Reglas aún no definidas por el negocio se modelan como configuración deshabilitada, no como valores arbitrarios.
6. **Modularidad con fronteras explícitas.** Un módulo no accede a las tablas de otro; se comunica por servicios públicos, interfaces y eventos de dominio internos.
7. **Seguridad por defecto.** Denegar por defecto, mínimo privilegio, validación en backend, secretos fuera del repositorio.
8. **Simplicidad operativa.** Un solo despliegue, un solo motor de base de datos, sin infraestructura innecesaria para el volumen esperado (≈1.000 productos iniciales, decenas de usuarios concurrentes).
9. **〔v1.1〕 Hechos separados.** Venta confirmada, pago y entrega son hechos distintos; confirmar no mueve inventario ni implica cobro.
10. **〔v1.1〕 Una sola fuente de verdad por modalidad.** Serializados: unidades físicas; cantidad/variante: saldo del almacén. Nunca se combinan ni se descuenta dos veces lo reservado.
11. **〔v1.1〕 No se inventan reglas de negocio.** Porcentajes, bases de comisión, impuestos, crédito, descuentos, valoración y costeo permanecen como decisiones pendientes.

---

## 3. Vista de contexto (C4 — Nivel 1)

```mermaid
flowchart LR
    U["Usuarios internos<br/>admin, gerencia, vendedores,<br/>almacén, compras, finanzas, auditoría"] -->|HTTPS| S["EUMAQUIMIN ERP<br/>Sistema de gestión empresarial"]
    S -->|SQL privado| DB[("PostgreSQL")]
    S -->|Lectura/escritura| FS[("Almacenamiento<br/>de archivos")]
    S -->|PDF/Excel/Word| DOC["Generación de documentos"]
    S -.->|futuro, opcional| MAIL["Correo transaccional /<br/>notificaciones"]
    L["Lectores de código<br/>USB / Bluetooth / cámara"] -->|Entrada HID o cámara| S
```

**Actores externos:** usuarios internos, lectores de código, clientes y proveedores (como datos, no como usuarios del sistema en esta etapa), proveedor de dominio/SSL.

---

## 4. Vista de contenedores (C4 — Nivel 2)

```mermaid
flowchart TB
    subgraph VPS["VPS Linux"]
        subgraph EDGE["Red edge"]
            NGX["Nginx<br/>TLS, reverse proxy, rate limit"]
        end
        subgraph APP["Red interna de aplicación"]
            FE["Frontend Next.js<br/>App Router · RSC"]
            BE["Backend NestJS<br/>API REST /api/v1"]
        end
        subgraph DATA["Red privada de datos"]
            PG[("PostgreSQL 16")]
        end
        VOL1[("Volumen: pgdata")]
        VOL2[("Volumen: files<br/>/srv/mining-system/files")]
        subgraph JOBS["Procesos internos del backend"]
            CRON["Tareas programadas<br/>expiración de reservas,<br/>cotizaciones, backups lógicos"]
            DOCS["Servicio de documentos<br/>Puppeteer / ExcelJS / docx"]
        end
    end
    USER["Navegador / tablet"] -->|443 HTTPS| NGX
    NGX -->|/| FE
    NGX -->|/api| BE
    FE -->|fetch interno| BE
    BE --> PG
    PG --- VOL1
    BE --> VOL2
    BE --- CRON
    BE --- DOCS
```

**Reglas de red:**
- Solo Nginx publica puertos al exterior (80/443).
- Backend y frontend se comunican por red interna; PostgreSQL solo es accesible desde el backend.
- **〔v1.1〕** La red `app` permite salida (SMTP, ACME, backups); la red `data` es interna.
- Los datos persistentes usan bind mounts documentados (`pgdata`, `files`, `backups`) y sobreviven a los contenedores.
- El navegador nunca recibe nombres de host internos; usa `/api` relativo a través de Nginx.

---

## 5. Estilo arquitectónico: monolito modular

### 5.1 Definición

Una sola unidad desplegable de backend, organizada en módulos de dominio con fronteras verificables. Cada módulo expone una **API pública interna** (servicios, DTOs, eventos) y encapsula su persistencia.

### 5.2 Reglas de dependencia

| Regla | Descripción |
|---|---|
| R1 | `common/` y `config/` no dependen de ningún módulo de dominio. |
| R2 | Un módulo solo puede importar la **fachada pública** de otro módulo (`<module>/public` o servicios exportados), nunca sus repositorios ni entidades internas. |
| R3 | Las dependencias circulares están prohibidas; se resuelven con eventos de dominio o moviendo la responsabilidad al módulo correcto. |
| R4 | Solo los módulos transaccionales (ventas, compras, inventario, fabricación) pueden abrir transacciones que abarquen varios agregados, y lo hacen a través de un `UnitOfWork` compartido. |
| R5 | El acceso a Prisma se realiza únicamente desde la capa de repositorios del módulo dueño del dato. |

### 5.3 Capas por módulo

```mermaid
flowchart LR
    C["Controller<br/>HTTP, DTO, guards"] --> A["Application service<br/>casos de uso, transacciones"]
    A --> D["Domain<br/>reglas, invariantes, tipos"]
    A --> R["Repository<br/>Prisma"]
    R --> DB[("PostgreSQL")]
    A -.->|eventos internos| E["Event bus en proceso"]
    E -.->|suscriptores| A2["Otros módulos"]
```

### 5.4 Extracción futura

Los módulos con mayor probabilidad de extracción futura son `documents` (generación intensiva en CPU), `reports` y `notifications`. Para habilitarlo sin reescritura:
- Comunicación por interfaces, no por acceso directo a tablas.
- Eventos de dominio con estructura estable.
- Tabla `outbox_event` prevista (no obligatoria en Fase 1) para publicar eventos de forma fiable si se introduce una cola.

---

## 6. Mapa de módulos y dependencias

```mermaid
flowchart TB
    subgraph PLAT["Plataforma"]
        AUTH[auth]
        USERS[users]
        ROLES[roles · permissions]
        AUDIT[audit]
        NOTIF[notifications]
        CONFIG[configuration]
    end
    subgraph ORG["Estructura empresarial"]
        PARTNERS[partners · capital]
        BRANCHES[branches]
        WH[warehouses]
        EMP[employees · sellers]
    end
    subgraph PARTNERS3["Terceros"]
        CUST[customers]
        SUP[suppliers]
    end
    subgraph CAT["Catálogo"]
        PROD[products]
        CATS[categories]
        BRANDS[brands]
        BAR[barcodes]
        UOM[units of measure]
    end
    subgraph INV["Inventario"]
        STOCK[stock · balances]
        KARDEX[kardex]
        TRANSF[transfers]
        ADJ[adjustments]
        RES[reservations]
    end
    subgraph COM["Comercial"]
        PUR[purchases · receipts]
        QUO[quotations]
        SALES[sales · deliveries · payments]
        RET[returns]
        COMM[commissions]
        MFG[manufacturing]
    end
    subgraph OUT["Salida"]
        DOCS[documents]
        REP[reports]
        DASH[dashboard]
    end

    AUTH --> USERS
    USERS --> ROLES
    ROLES --> AUDIT
    BRANCHES --> WH
    WH --> STOCK
    PROD --> BAR
    CATS --> PROD
    BRANDS --> PROD
    PROD --> STOCK
    STOCK --> KARDEX
    STOCK --> RES
    PUR --> STOCK
    SALES --> STOCK
    SALES --> COMM
    SALES --> RET
    RET --> STOCK
    QUO --> SALES
    TRANSF --> STOCK
    ADJ --> KARDEX
    MFG --> STOCK
    SALES --> DOCS
    PUR --> DOCS
    RET --> DOCS
    STOCK --> REP
    SALES --> DASH
    PARTNERS --> REP
    EMP --> COMM
```

Dependencias prohibidas ejemplos: `products` no conoce `sales`; `sales` no escribe directamente en `stock`, invoca el servicio de inventario; `commissions` no modifica ventas, solo las lee y genera ajustes.

---

## 7. Flujos de negocio principales (resumen)

Los diagramas detallados están en [modules.md](modules.md) y [inventory-design.md](inventory-design.md). Resumen de los flujos críticos:

| Flujo | Resultado | Punto crítico |
|---|---|---|
| Alta de producto | Producto + variantes + unidades serializadas + códigos | Un código = un destino; SKU único |
| Escaneo | Resolución de código a producto/variante/unidad | Solo identifica; no descuenta stock |
| Compra → recepción | Ingreso de inventario solo al confirmar recepción | Recepciones parciales; seriales por unidad |
| Cotización → venta | Venta confirmada con vínculo único | Sin doble conversión; valida disponibilidad |
| Venta directa | Venta confirmada + entrega + pago (hechos separados) | La entrega genera la salida; idempotencia |
| Anulación de venta | Antes de entrega: libera reservas; después: devolución | Nunca se borra la venta ni se reingresa stock sin recepción |
| Devolución de cliente | Recepción física + inspección + disposición | Solo `RESTOCK` vuelve a disponible |
| Reasignación de vendedor | Cambio de atribución con historial y motivo | No altera `createdBy`; ajuste si ya liquidó |
| Transferencia | Salida origen + entrada `TRANSIT`; recepción en destino | Parcial se cierra con diferencias, no se revierte |
| Fabricación | Consumo de materiales + entrada de producto terminado | Modelo pendiente de aprobación (§17) |
| Liquidación de comisiones | Cierre por vendedor, periodo y tipo | Fase 6; pagos inmutables; ajustes posteriores |

---

## 8. Decisiones arquitectónicas (AD)

| ID | Decisión | Justificación | Alternativas descartadas |
|---|---|---|---|
| AD-01 | Monolito modular NestJS | Requisito §3; menor coste operativo; extracción futura posible | Microservicios (descartado por §2/§3) |
| AD-02 | PostgreSQL + Prisma | Requisito §2/§23; transacciones, constraints, tipos exactos | MongoDB (prohibido), TypeORM (no solicitado) |
| AD-03 | API REST versionada `/api/v1` con OpenAPI | Requisito §2; contrato explícito y documentado | GraphQL (no solicitado) |
| AD-04 | Next.js App Router con RSC por defecto | Requisito §3; menos JS en cliente, mejor rendimiento | SPA pura (descartada) |
| AD-05 | shadcn/ui + Tailwind con tokens CSS corporativos | Requisito §4; control total del tema claro/oscuro | MUI/AntD/PrimeReact (prohibidos) |
| AD-06 | Inventario como ledger inmutable + saldo mantenido en la misma transacción, con **una sola fuente de verdad por modalidad** | Auditoría y concurrencia correctas; evita doble descuento | Solo saldo (sin historia), solo ledger (lento), doble verdad (descartado) |
| AD-07 | Identificadores UUID v7 generados en aplicación | Orden temporal, buen rendimiento de índices, no filtra volumen | UUID v4, autoincrement (colisión en integraciones) |
| AD-08 | Dinero en `NUMERIC`, nunca `float` | Requisito §23; exactitud contable | `double precision` (descartado) |
| AD-09 | Abstracción `StorageProvider` con backend local | Requisito §19; migración futura a S3 sin tocar negocio | Binarios en PostgreSQL (prohibido) |
| AD-10 | Auditoría append-only con particionado mensual | Requisito §21; inmutabilidad y rendimiento | Logs de aplicación como única fuente (insuficiente) |
| AD-11 | Tokens en cookies `httpOnly` + CSRF double-submit | Evita exposición de tokens a XSS; SSR compatible | `localStorage` (descartado por XSS) |
| AD-12 | Documentos generados con snapshot JSON de datos | Requisito §18: no reconstruir historia con datos actuales | Regenerar desde datos vivos (descartado) |
| AD-13 | Alcance de permisos por sucursal/almacén además del rol | Requisito §6/§7 | Roles globales únicamente (insuficiente) |
| AD-14 | Sin colas ni microservicios en Fase 1; eventos en proceso y tareas cron | Simplicidad operativa; volumen bajo | Kafka/RabbitMQ (sobreingeniería inicial) |
| AD-15 | Idempotencia centralizada en entidad `idempotency_keys` con hash de solicitud | Requisito §15.1/§23: evitar doble venta, doble entrega, doble recepción, doble comisión | Columnas sueltas por tabla (insuficientes), solo validación de estado |
| AD-16 | Catálogo de reglas configurables para comisiones, impuestos, medios de pago y tipos de movimiento de capital | Requisito §5.1/§15.3/§16/§28 | Enums rígidos en código (insuficiente) |
| AD-17 | **〔v1.1〕** Ubicación de sistema `TRANSIT` para unidades en tránsito | Ubicación inequívoca y conservación del stock total | Estado sin ubicación (menos auditable) |
| AD-18 | **〔v1.1〕** Entrega (`sale_deliveries`) separada de venta y pago | Evita stock ficticio y estados ambiguos | Salida al confirmar venta (descartado) |
| AD-19 | **〔v1.1〕** FKs explícitas de documento origen en movimientos, con CHECK de exclusividad | Integridad referencial real | `source_type/source_id` polimórfico (sin FK) |
| AD-20 | **〔v1.1〕** `UNIQUE NULLS NOT DISTINCT` para saldos con variante nula | Unicidad correcta en PostgreSQL 16 | Índices parciales (válidos, pero más frágiles) |
| AD-21 | **〔v1.1〕** Historia de participación de socios con vigencia | Trazabilidad de cambios societarios | Campo mutable (pierde historia) |
| AD-22 | **〔v1.1〕** Separación de anulación y devolución | Evita reingreso de stock sin recepción física | Reutilizar “anulación” para todo (descartado) |
| AD-23 | **〔v1.1〕** Comisiones definitivas en Fase 6; Fase 5 solo registra datos | Evita motor incompleto y doble generación | Adelantar cálculo sin reglas aprobadas |
| AD-24 | **〔v1.2〕** Resolución transaccional de reservas vencidas con reloj de PostgreSQL | Una reserva vencida no bloquea stock ni choca con el índice único | Confiar solo en el job (falla si se retrasa) |
| AD-25 | **〔v1.2〕** `TRANSIT` como ubicación de sistema en `warehouses` | Una sola FK de ubicación y total físico conservado | Tabla paralela o estado sin ubicación (descartados) |
| AD-26 | **〔v1.2〕** FKs de línea en movimientos y `reversal_group_id` | Trazabilidad por línea y reversión conjunta | Solo referencia de cabecera (insuficiente) |
| AD-27 | **〔v1.2〕** Migraciones SQL para constraints avanzadas | Prisma no expresa `NULLS NOT DISTINCT`, parciales ni triggers | Confiar en validación solo de aplicación (insuficiente) |

---

## 9. Requisitos no funcionales (RNF)

| ID | Requisito | Objetivo medible |
|---|---|---|
| RNF-01 | Rendimiento de listados | p95 < 800 ms con 100k filas y filtros indexados, paginación server-side |
| RNF-02 | Confirmación de venta / entrega | Confirmación comercial p95 < 800 ms; entrega con salida p95 < 1,5 s |
| RNF-03 | Escaneo | Resolución de código < 300 ms |
| RNF-04 | Disponibilidad | **〔v1.1〕** ≥ 99,0 % mensual best-effort, sin HA; mantenimientos planificados excluidos |
| RNF-05 | RPO / RTO | **〔v1.1〕** RPO ≤ 24 h (1 h con WAL), RTO ≤ 8 h; coherente con VPS único (DP-22) |
| RNF-06 | Seguridad | Contraseñas Argon2id, TLS 1.2+, cabeceras seguras, rate limiting, CSRF con origen validado |
| RNF-07 | Auditabilidad | 100 % de operaciones críticas registradas con antes/después y redacción financiera |
| RNF-08 | Compatibilidad | Chrome/Edge/Safari actuales; tablets Android/iPad; cámaras vía HTTPS |
| RNF-09 | Accesibilidad | Navegación por teclado, foco visible, contraste AA en ambos temas |
| RNF-10 | Mantenibilidad | Cobertura de pruebas ≥ 70 % en módulos críticos |
| RNF-11 | Observabilidad | Logs estructurados, health checks, métricas básicas de proceso |
| RNF-12 | Localización | Interfaz en español; moneda, zona horaria e impuestos configurables |
| RNF-13 | **〔v1.1〕** Idempotencia | Operaciones críticas reproducen la misma respuesta ante reintentos; clave reutilizada con otro contenido → 422 |
| RNF-14 | **〔v1.1〕** Integridad de inventario | Saldo = kardex; sin negativos; sin doble descuento de reservas; reversión única |
| RNF-15 | **〔v1.1〕** Consistencia de backup | BD y archivos con manifest y verificación de checksums; restauración probada |

---

## 10. Supuestos

1. Una sola empresa legal con N sucursales; no multi-tenant.
2. Los usuarios son internos; clientes y proveedores no acceden al sistema en esta etapa.
3. Los lectores de código se comportan como teclado HID (sufijo Enter/Tab configurable).
4. La generación de PDF puede ejecutarse en el backend con Chromium en contenedor.
5. El volumen inicial es ≈1.000 productos y decenas de usuarios concurrentes; el diseño escala sin cambiar de arquitectura.
6. La moneda base, zona horaria, régimen tributario y numeración documental serán configurados (ver `decisions-pending.md`).
7. No se requiere facturación electrónica certificada en esta etapa; el modelo deja espacio para integrarla.

---

## 11. Criterios de aceptación de la Fase 0

- [x] Análisis integral del requerimiento y glosario de entidades.
- [x] Arquitectura backend y frontend documentada con reglas de dependencia.
- [x] Modelo entidad-relación por dominio, con constraints e índices.
- [x] Estrategia de inventario, concurrencia y seguridad.
- [x] Estrategia de despliegue, backups y entornos.
- [x] Matriz de roles y permisos.
- [x] Reglas de negocio y decisiones pendientes numeradas.
- [x] Riesgos con mitigación.
- [x] Roadmap y backlog por fases con criterios de aceptación.
- [x] Sin código funcional, sin datos ficticios, sin secretos en la documentación.
- [x] **〔v1.1〕** Revisión correctiva aplicada: disponibilidad sin doble descuento, tránsito, entregas/devoluciones, idempotencia, comisiones por fase, fabricación, socios, seguridad, infraestructura y roadmap.
- [x] **〔v1.2〕** Revisión definitiva: reservas vencidas con reloj de BD, cierre de transferencias, coherencia estado/ubicación, trazabilidad por línea, secuencia de kardex y límites de Prisma.
- [x] **〔v1.2〕** Registro central de decisiones (`docs/decisions/decision-log.md`) con DP-01 a DP-46.
- [x] **〔v1.2〕** Matriz de pruebas (`docs/planning/test-matrix.md`) con pruebas de Fase 1 y concurrencia de inventario.
- [x] **〔v1.2〕** Requerimientos funcionales y no funcionales consolidados (`docs/requirements/requirements.md`).
- [ ] **〔v1.2〕** Aprobación empresarial de DP-01, DP-02, DP-19, DP-20, DP-22 y DP-26 (gate de Fase 1).
- [ ] **〔v1.2〕** Rotación de credenciales y cierre de R-SEC-01.
- [ ] **〔v1.2〕** Confirmación escrita de arquitectura y stack por el propietario.

**Fin de la Fase 0. Se detiene el trabajo a la espera de aprobación explícita para iniciar la Fase 1.**
