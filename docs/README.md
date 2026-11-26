# EUMAQUIMIN ERP — Documentación de Fase 0

**Estado:** Fase 0 completada — pendiente de revisión y aprobación.
**Alcance de esta fase:** análisis, arquitectura, modelo de datos, módulos, reglas de negocio, riesgos y decisiones pendientes.
**No se ha escrito código funcional, ni migraciones, ni configuración de despliegue.**

---

## 1. Objetivo del sistema

ERP empresarial para la comercialización de maquinaria, equipos, herramientas, repuestos, consumibles y productos fabricados para el sector minero, con operación multi-sucursal, multi-almacén, vendedores con comisiones, socios capitalistas y trazabilidad completa.

## 2. Resumen de la solución propuesta

| Dimensión | Decisión propuesta |
|---|---|
| Arquitectura | Monolito modular (NestJS) + frontend Next.js App Router |
| Base de datos | PostgreSQL 16 + Prisma ORM, migraciones versionadas |
| Inventario | Libro mayor (ledger) inmutable + saldos por ubicación, reservas y unidades serializadas |
| Identidad de producto | Separación estricta SKU / Barcode / SerialNumber |
| Seguridad | JWT corto + refresh con rotación y revocación, RBAC granular con alcance por sucursal/almacén, auditoría append-only |
| Documentos | Servicio desacoplado (Puppeteer / ExcelJS / docx) con snapshot histórico |
| Archivos | `StorageProvider` con backend local persistente, migrable a S3 |
| Despliegue | Docker Compose + Nginx + TLS Let's Encrypt en VPS Linux |
| Concurrencia | Transacciones + bloqueo de fila ordenado + restricciones únicas de idempotencia |

## 3. Documentos entregables

### Arquitectura (`docs/architecture/`)

| Documento | Contenido |
|---|---|
| [architecture-overview.md](architecture/architecture-overview.md) | Visión general, principios, contexto, contenedores, decisiones arquitectónicas, RNF |
| [backend-architecture.md](architecture/backend-architecture.md) | Capas, módulos, convenciones, transacciones, errores, eventos, pruebas |
| [frontend-architecture.md](architecture/frontend-architecture.md) | Rutas, RSC, design system, theming, tablas, formularios, escáner, accesibilidad |
| [database-architecture.md](architecture/database-architecture.md) | Convenciones, tipos, índices, restricciones, migraciones, particionado, rendimiento |
| [entity-relationship.md](architecture/entity-relationship.md) | Modelo entidad-relación por dominio y catálogo de entidades |
| [modules.md](architecture/modules.md) | Responsabilidades, entidades, endpoints, permisos y dependencias por módulo |
| [security.md](architecture/security.md) | Autenticación, autorización, hardening, archivos, secretos, auditoría |
| [infrastructure.md](architecture/infrastructure.md) | Docker, Nginx, redes, entornos, backups, despliegue, monitoreo |
| [inventory-design.md](architecture/inventory-design.md) | Estrategia de inventario, kardex, reservas, transferencias, serializados |
| [business-rules.md](architecture/business-rules.md) | Reglas de negocio identificadas, trazables al requerimiento |
| [decisions-pending.md](architecture/decisions-pending.md) | Decisiones que requieren aprobación del negocio (DP-xx) |
| [risks.md](architecture/risks.md) | Riesgos técnicos, funcionales, de seguridad y operativos |

### Planificación (`docs/planning/`)

| Documento | Contenido |
|---|---|
| [roadmap.md](planning/roadmap.md) | Fases 0–8, alcance, dependencias, estimación indicativa |
| [implementation-phases.md](planning/implementation-phases.md) | Backlog detallado por fase con criterios de aceptación y quality gates |

## 4. Cómo leer esta documentación

1. **Dirección / negocio:** `architecture-overview.md` → `decisions-pending.md` → `planning/roadmap.md`.
2. **Revisión funcional:** `business-rules.md` → `modules.md` → `inventory-design.md`.
3. **Revisión técnica:** `architecture/*` completo, empezando por `architecture-overview.md`.
4. **Aprobación:** las decisiones listadas en `decisions-pending.md` son bloqueantes para las fases indicadas en cada una.

## 5. Convenciones de esta documentación

- **DP-xx**: decisión pendiente de aprobación.
- **AD-xx**: decisión arquitectónica adoptada (sujeta a ratificación).
- **BR-xxx**: regla de negocio.
- **RF / RNF**: requisito funcional / no funcional.
- Los importes monetarios se expresan como `NUMERIC(18,2)` y los precios/costos unitarios como `NUMERIC(18,4)`.
- Las fechas se almacenan en UTC (`timestamptz`) y se presentan en la zona horaria configurada de la empresa.
- Toda referencia a una sección del requerimiento usa la forma `§n` (por ejemplo, `§15.1`).

## 6. Advertencia de seguridad detectada en el entorno

El archivo `importanteDatos.txt` de la raíz del proyecto contiene credenciales reales en texto plano (VPS, correo, panel de dominio). **No debe versionarse ni permanecer en el repositorio.** Acciones recomendadas antes de la Fase 1: rotar todas las credenciales, mover los secretos a un gestor de secretos, añadir el archivo a `.gitignore` y eliminarlo del historial si ya fue versionado. Ver `architecture/risks.md` (R-SEC-01).
