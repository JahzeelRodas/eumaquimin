# Seguridad

**EUMAQUIMIN ERP — Arquitectura v1.2 — Fase 0 (Revisión definitiva)**
**Fecha de revisión:** 2026-11-24
**Base:** §7, §22, §21 del requerimiento y §8 de la revisión correctiva
**Documentos relacionados:** [backend](backend-architecture.md) · [infrastructure](infrastructure.md) · [risks](risks.md)

---

## 1. Modelo de seguridad

```mermaid
flowchart TB
    subgraph Cliente
        B[Navegador / tablet]
    end
    subgraph Borde
        NG[Nginx: TLS, rate limit, headers]
    end
    subgraph Aplicación
        AUTH[auth: login, refresh, sesiones]
        G1[JwtAuthGuard]
        G2[PermissionsGuard]
        G3[ScopeGuard sucursal/almacén]
        SVC[Servicios de dominio]
    end
    subgraph Datos
        PG[(PostgreSQL)]
        AUD[(audit_logs)]
    end
    B -->|HTTPS + cookies httpOnly| NG
    NG --> AUTH
    NG --> G1 --> G2 --> G3 --> SVC
    SVC --> PG
    SVC --> AUD
```

Principios: **mínimo privilegio**, **denegar por defecto**, **defensa en profundidad**, **autoridad final en backend**, **trazabilidad de acciones sensibles**.

---

## 2. Autenticación

### 2.1 Credenciales

- Contraseñas con **Argon2id** (memoria 64 MB, iteraciones 3, paralelismo 1; parámetros revisables).
- Política mínima (configurable): 12 caracteres, mayúscula, minúscula, número y símbolo; sin datos personales; verificación contra lista de contraseñas comunes.
- Sin expiración forzada periódica (no aporta valor con MFA ausente); sí cambio forzado en primer ingreso y tras restablecimiento administrativo.
- Nunca se registra la contraseña ni el hash en logs.

### 2.2 Tokens

| Token | Vida | Almacenamiento | Uso |
|---|---|---|---|
| Access (JWT) | 15 min | Cookie `httpOnly`, `Secure`, `SameSite=Lax`, `Path=/` | Autorización de API |
| Refresh | 7 días | Cookie `httpOnly`, `Secure`, `SameSite=Strict`, `Path=/api/v1/auth` | Renovación |
| CSRF | sesión | Cookie legible + cabecera `X-CSRF-Token` | Double-submit en métodos mutantes |

- Firma HS256 con secreto ≥ 256 bits rotable (o RS256 con par de claves; DP-26).
- Claims mínimos: `sub`, `sid`, `iat`, `exp`, `iss`, `aud`; **no** se incluyen permisos en el token (se resuelven por sesión/BD para permitir revocación inmediata).
- **Rotación de refresh:** cada uso emite un token nuevo y revoca el anterior. El reuso de un token revocado revoca toda la familia (`family_id`) y registra alerta de auditoría.
- **Revocación:** logout, logout-all, desactivación de usuario, cambio de contraseña, cambio de roles y bloqueo revocan sesiones activas.
- Detección de robo: reuso de refresh → sesión comprometida → revocación total + evento `SecurityAlert`.
- **〔v1.1〕 Sesiones concurrentes:** límite configurable por usuario (por defecto 5, DP-44). Al excederlo se revoca la sesión más antigua y se registra auditoría. El usuario puede ver y cerrar sus sesiones activas.
- **〔v1.1〕 CSRF:** además del double-submit, todo método mutante valida `Origin`/`Referer` contra el dominio permitido; una cabecera ausente o ajena se rechaza. CORS con lista explícita de orígenes, sin comodines.
- Cookies `Secure` obligatorias en producción; `SameSite=Strict` para refresh y `Lax` para access.

### 2.3 Flujo

```mermaid
sequenceDiagram
    participant U as Usuario
    participant FE as Frontend
    participant API as Backend
    participant DB as PostgreSQL
    U->>FE: email + contraseña
    FE->>API: POST /auth/login
    API->>DB: verificar usuario, estado, bloqueo
    API->>API: Argon2id verify
    alt credenciales inválidas
        API->>DB: incrementar failed_attempts + audit
        API-->>FE: 401 genérico
    else válidas
        API->>DB: crear sesión + refresh hash
        API-->>FE: Set-Cookie access + refresh + csrf
        FE->>API: GET /auth/me
        API-->>FE: usuario, permisos, alcance, tema
    end
```

### 2.4 Bloqueo y recuperación

- Bloqueo temporal tras N intentos fallidos (5 por defecto, 15 min) por usuario + IP.
- Recuperación por token de un solo uso, 30 min, hash en BD, respuesta siempre neutra (no revela si el correo existe).
- Restablecimiento administrativo fuerza cambio en el siguiente ingreso.
- MFA/TOTP: **no** en alcance inicial; se documenta como evolución (DP-27) recomendada para superadministradores.

---

## 3. Autorización

### 3.1 Componentes

| Componente | Función |
|---|---|
| Rol | Agrupa permisos (configurable) |
| Permiso | Acción granular por recurso (`sales.sale.confirm`) |
| Alcance de sucursal | `user_branch_access` limita datos visibles/operables |
| Alcance de almacén | Derivado de sucursal o asignación explícita para responsables de almacén |
| Guard de recurso | Verifica que el recurso solicitado pertenezca al alcance |

### 3.2 Regla de decisión

```
permitido = usuario.activo
         AND sesión.válida
         AND rol.tiene(permiso)
         AND recurso.dentroDe(alcance(usuario))
         AND reglaDeNegocio.seCumple(contexto)
```

- El backend evalúa siempre; el frontend solo oculta/deshabilita.
- Nunca se acepta `branchId` del cliente sin verificar pertenencia.
- Los listados aplican el filtro de alcance en la consulta, no en memoria.

### 3.3 Matriz de roles y permisos (inicial, configurable)

Leyenda: **C** crear · **R** consultar · **U** editar · **D** eliminar · **Ap** aprobar · **Re** rechazar · **An** anular · **Ex** exportar · **Pr** imprimir · **Au** autorizar · **Fi** ver información financiera · **—** sin acceso · **A** alcance total · **S** alcance por sucursal · **W** alcance por almacén · **P** solo lo propio

| Grupo funcional | SUPER_ADMIN | ADMIN | GERENTE | RESP. SUCURSAL | RESP. ALMACÉN | VENDEDOR | COMPRAS | FINANZAS | CONTABILIDAD | AUDITOR | REVISOR |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Usuarios y roles | CRUD+Au A | CRUD+Au A | R A | R S | — | — | — | — | — | R A | R A |
| Configuración | CRUD A | CRU A | R A | — | — | — | — | R A | R A | R A | R A |
| Auditoría | R+Ex A | R+Ex A | R A | — | — | — | — | R A | R A | R+Ex A | R A |
| Sucursales | CRUD A | CRUD A | R A | R S | R S | R S | R S | R A | R A | R A | R A |
| Almacenes | CRUD A | CRUD A | R A | CRU S | RU W | R S | R S | R A | R A | R A | R A |
| Socios y capital | CRUD+Ap+Fi A | CRUD+Ap+Fi A | R+Fi A | — | — | — | — | R+Fi A | R+Fi A | R (sin Fi) A | R A |
| Vendedores | CRUD A | CRUD A | CRU A | CRU S | — | R P | — | R+Fi A | R A | R A | R A |
| Clientes | CRUD A | CRUD A | CRUD A | CRUD S | R S | CRU S | R A | R+Fi A | R A | R A | R A |
| Proveedores | CRUD A | CRUD A | CRUD A | R S | R S | — | CRUD A | R A | R A | R A | R A |
| Catálogo (productos, categorías, marcas) | CRUD+Au A | CRUD+Au A | CRUD A | R S | R S | R S | R A | R A | R A | R A | R A |
| Precios y costos | CRUD+Au+Fi A | CRUD+Au+Fi A | R+Fi A | R S | R S | R S | R A | R+Fi A | R+Fi A | R A | R A |
| Códigos de barras y etiquetas | CRUD+Pr A | CRUD+Pr A | CRU+Pr A | R+Pr S | R+Pr W | R+Pr S | R A | — | — | R A | R A |
| Inventario (saldos, kardex) | R+Ex A | R+Ex A | R+Ex A | R+Ex S | R+Ex W | R S | R A | R A | R A | R+Ex A | R A |
| Ajustes y conteos | CRUD+Ap A | CRUD+Ap A | Ap+Re A | C+Ap S | C+Ap W | — | — | — | — | R A | Ap+Re A |
| Transferencias | CRUD+Au+Ap A | CRUD+Au+Ap A | Ap A | CRUD S | Ap W | — | R A | — | — | R A | Ap A |
| Reservas | CRUD A | CRUD A | CRU A | CRU S | CRU W | C S | — | — | — | R A | R A |
| Compras (solicitudes, órdenes) | CRUD+Ap A | CRUD+Ap A | Ap+Re A | CR S | R S | — | CRUD A | R+Fi A | R A | R A | Ap+Re A |
| Recepciones | CRUD+Ap A | CRUD+Ap A | Ap A | C+Ap S | CRUD+Ap W | — | CRUD+Ap A | R A | R A | R A | Ap A |
| Cotizaciones | CRUD+An+Pr A | CRUD+An+Pr A | Ap+Re+Pr A | CRUD+Pr S | — | CRUD+Pr P | R A | R+Fi A | R A | R A | R A |
| Ventas | CRUD+Au+An+Pr A | CRUD+Au+An+Pr A | Au+An+Pr A | CRU+Pr S | R S | CRU+Pr P | R A | R+Fi A | R A | R A | R A |
| Reasignación de vendedor | Au A | Au A | Au A | — | — | — | — | — | — | — | — |
| Pagos | CRUD+Ap+An A | CRUD+Ap+An A | R+Fi A | C S | — | C S | — | CRUD+Ap+An+Fi A | R+Fi A | R A | Ap A |
| Comisiones | CRUD+Ap+Au+Fi A | CRUD+Ap+Au+Fi A | Ap+Fi A | R S | — | R P | — | CRUD+Ap+Au+Fi A | R+Fi A | R A | Ap A |
| Fabricación | CRUD+Ap A | CRUD+Ap A | Ap A | R S | RU W | — | R A | R A | R A | R A | Ap A |
| Documentos y plantillas | CRUD+Pr A | CRUD+Pr A | R+Pr A | R+Pr S | R+Pr W | Pr P | R+Pr A | R+Pr+Fi A | R+Pr A | R A | R A |
| Reportes | R+Ex A | R+Ex A | R+Ex A | R+Ex S | R+Ex W | R P | R A | R+Ex+Fi A | R+Ex+Fi A | R+Ex A | R A |
| Dashboard | R A | R A | R A | R S | R W | R P | R A | R+Fi A | R+Fi A | R A | R A |
| Notificaciones | propias | propias | propias | propias | propias | propias | propias | propias | propias | propias | propias |

**Notas:**
- `Fi` (información financiera) es un permiso transversal y explícito: sin él, los campos de costo, margen, capital y utilidad se ocultan y el backend no los devuelve.
- **〔v1.1〕** `AUDITOR` **no** obtiene acceso financiero por ser auditor: requiere `Fi` explícito. Sus exportaciones y vistas de auditoría redactan campos financieros si no lo tiene.
- `RESP. ALMACÉN` no puede ver costos si no tiene `Fi`; puede operar stock.
- `AUDITOR` es de solo lectura, incluido el registro de auditoría; no puede aprobar ni modificar.
- `REVISOR` puede aprobar/rechazar en flujos designados, sin crear ni editar.
- La matriz es una **semilla**; los roles son configurables (§7). Los permisos son catálogo estable.
- El superadministrador no puede eliminarse a sí mismo ni dejar el sistema sin al menos un superadministrador activo.

### 3.4 Segregación de funciones 〔v1.1〕

| Operación | Regla por defecto | Excepción |
|---|---|---|
| Aprobación de compra | Creador ≠ aprobador | Permitida con `force_approve` y auditoría (DP-46) |
| Aplicación de ajuste de inventario | Creador ≠ aprobador | Ídem |
| Confirmación de devolución/inspección | Receptor ≠ inspector cuando sea posible | Roles pequeños pueden combinar con justificación |
| Aprobación de liquidación de comisiones | Generador ≠ aprobador | Ídem |
| Movimiento de capital | Registrador ≠ aprobador | Ídem |
| Anulación de venta | Requiere permiso y motivo; no requiere segundo aprobador por defecto | Configurable |

- La regla se implementa con `@RequireDifferentUser()` y validación de dominio, no solo en UI.
- Todo uso de excepción queda auditado con motivo.
- Los umbrales de aprobación por monto son **DP-46**; no se inventan.

### 3.5 Protección de sesiones y tokens 〔v1.2〕

- El refresh token se guarda **hasheado** (nunca en claro) y se asocia a `family_id`; la rotación revoca el anterior.
- El access token no contiene permisos ni alcance; el backend resuelve ambos por sesión/BD para permitir revocación inmediata.
- Cambio de contraseña, roles, estado del usuario o cierre administrativo revocan las sesiones activas.
- El límite de sesiones concurrentes (DP-44) se aplica en backend y se refleja en la pantalla de sesiones.
- CSRF combina double-submit con validación de `Origin`/`Referer`; CORS usa lista explícita, sin comodines.
- Descargas y documentos financieros usan permiso por solicitud o token firmado de corta vida; nunca URLs públicas permanentes.
- Los backups se cifran y su clave se custodia fuera del VPS; el acceso a restaurar es restringido y auditado.

---

## 4. Protección de la aplicación

| Control | Implementación |
|---|---|
| Validación de entrada | class-validator + `whitelist` + `forbidNonWhitelisted`; límites de tamaño |
| SQL Injection | Prisma con consultas parametrizadas; prohibido SQL concatenado; `$queryRaw` solo con `Prisma.sql` y revisión |
| XSS | React escapa por defecto; prohibido `dangerouslySetInnerHTML` con datos de usuario; CSP estricta |
| CSRF | Cookies `SameSite` + double-submit token en métodos mutantes + validación de `Origin`/`Referer`; CORS con lista explícita de orígenes |
| Clickjacking | `X-Frame-Options: DENY` / `frame-ancestors 'none'` |
| MIME sniffing | `X-Content-Type-Options: nosniff` |
| Fuerza bruta | Rate limiting por IP y por cuenta; bloqueo progresivo |
| Enumeración de usuarios | Mensajes genéricos en login y recuperación |
| Mass assignment | DTOs explícitos; sin `...body` hacia Prisma |
| IDOR | Verificación de alcance por recurso en cada operación |
| SSRF | Sin fetch a URLs de usuario; descargas solo desde storage propio |
| Path traversal | Nombres de archivo generados; `storage_key` no derivado de entrada del usuario |
| Upload malicioso | Validación MIME real (magic bytes), extensión, tamaño, antivirus opcional (DP-28) |
| Dependencias | `npm audit`/Dependabot en CI; lockfile versionado |
| Secretos | Variables de entorno / gestor de secretos; nunca en repo ni en logs |
| Errores | Sin stack traces ni detalles de BD al cliente en producción |

### 4.1 Cabeceras de seguridad (Nginx + app)

```
Strict-Transport-Security: max-age=31536000; includeSubDomains
Content-Security-Policy: default-src 'self'; img-src 'self' data: blob:; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'
X-Content-Type-Options: nosniff
Referrer-Policy: strict-origin-when-cross-origin
Permissions-Policy: camera=(self), microphone=(), geolocation=()
```

`camera=(self)` es necesario para el escaneo por cámara (§11.2).

### 4.2 Rate limiting

| Ámbito | Límite propuesto |
|---|---|
| Login | 5/min por IP + 5 intentos por cuenta / 15 min |
| Recuperación de contraseña | 3/hora por IP y por correo |
| API autenticada | 300 req/min por usuario |
| Resolución de códigos | 600 req/min por usuario (escaneo intensivo) |
| Exportaciones y documentos | 10/min por usuario |
| Global por IP en Nginx | 60 req/s con ráfaga controlada |

---

## 5. Seguridad de archivos (§19)

- Binarios fuera de PostgreSQL; ruta base `/srv/mining-system/files/` en volumen persistente.
- `StorageProvider` con métodos `put`, `get`, `delete`, `exists`, `signedUrl` (local hoy, S3 futuro).
- Validación: MIME real, extensión permitida por categoría, tamaño máximo configurable (p. ej. 20 MB), nombre aleatorio (UUID), checksum SHA-256.
- Descarga mediante endpoint autorizado con `Content-Disposition: attachment`; nunca servir el directorio directamente.
- **〔v1.1〕** Descargas sensibles usan token firmado de corta vida o verificación de permiso por solicitud; no hay URLs públicas permanentes.
- **〔v1.1〕** Documentos con contenido financiero requieren `view_financial`; sin él se sirve versión redactada o se deniega (BR-156).
- Registro de metadatos y auditoría de cada descarga sensible.
- Copia de seguridad incluida en el plan de backups.

---

## 6. Auditoría de seguridad (§21)

Se registran obligatoriamente:

- Inicio y cierre de sesión, intentos fallidos, bloqueos, revocaciones.
- Cambios de roles, permisos y alcance.
- Creación, modificación, anulación, aprobación y rechazo de documentos.
- Reasignaciones de vendedor.
- Movimientos de inventario y ajustes.
- Cambios de precios y costos.
- Operaciones financieras (capital, pagos, liquidaciones).
- Descargas y generación de documentos.
- Cambios de configuración.

Cada registro: actor, fecha/hora, acción, entidad, id, valores antes/después relevantes, IP, user-agent, `trace_id`. Inmutable y de solo lectura (§21).

**〔v1.1〕 Redacción financiera:** `before_data`/`after_data` y las exportaciones de auditoría se filtran para quien no tiene `view_financial`. Un auditor ve la acción y los metadatos, no los importes, costos, márgenes ni capital.

---

## 7. Protección de datos

- Minimización: solo datos necesarios de clientes, proveedores y socios.
- Documentos de identidad y datos bancarios tratados como sensibles: acceso restringido y auditado.
- Logs sin PII innecesaria; enmascaramiento de documentos y correos cuando se registren.
- Retención según DP-22; backups cifrados en reposo cuando el proveedor lo permita.
- No se exponen datos financieros sin permiso `view_financial`.

---

## 8. Seguridad de la infraestructura (resumen)

Detalle en [infrastructure.md](infrastructure.md).

- SSH solo con clave, puerto no estándar opcional, `root` deshabilitado para login directo, `fail2ban`.
- Firewall: solo 22 (restringido), 80 y 443.
- PostgreSQL sin puerto público; solo red Docker interna.
- Contenedores no privilegiados, sistemas de archivos de solo lectura cuando sea posible.
- Actualizaciones de seguridad programadas; reinicio automático de servicios.
- TLS con Let's Encrypt y renovación automática; TLS 1.2+ y cifrados modernos.

---

## 9. Gestión de secretos

- Secretos en `.env` fuera del repositorio, permisos `600`, propietario del usuario de despliegue.
- Rotación documentada de: `JWT_SECRET`, contraseña de BD, credenciales de correo, claves de backup.
- Prohibido incluir secretos en imágenes Docker, logs, documentación o tickets.
- **Hallazgo actual:** `importanteDatos.txt` contiene credenciales reales en texto plano. **〔v1.1〕** El directorio no es un repositorio Git, por lo que el archivo no está versionado y no se encontraron copias en `docs/`. Persiste el riesgo de exposición local, respaldo o compartición. Acción inmediata: rotar credenciales, eliminar el archivo del equipo, excluirlo de cualquier repositorio futuro (`.gitignore`) y purgarlo si alguna vez se versiona (R-SEC-01, abierto).
- No se reproducen credenciales en documentación, código, tickets ni respuestas.

---

## 10. Respuesta a incidentes (mínimo viable)

1. Detectar (alertas de login anómalo, reuso de refresh, errores 5xx masivos).
2. Contener (revocar sesiones, bloquear usuario/IP, deshabilitar integración).
3. Erradicar (corregir causa, rotar secretos).
4. Recuperar (restaurar servicio, verificar integridad).
5. Documentar (línea de tiempo, causa raíz, acciones) y ajustar controles.

---

## 11. Amenazas principales y controles (resumen OWASP)

| Amenaza | Control |
|---|---|
| A01 Broken Access Control | Guards + alcance por recurso + pruebas de permisos |
| A02 Cryptographic Failures | TLS, Argon2id, secretos fuertes, no datos sensibles en claro |
| A03 Injection | Prisma parametrizado, validación estricta |
| A04 Insecure Design | Reglas de negocio en backend, idempotencia, límites |
| A05 Security Misconfiguration | Config validada, headers, Swagger protegido, sin defaults |
| A06 Vulnerable Components | Auditoría de dependencias en CI |
| A07 Auth Failures | Rotación de refresh, bloqueo, política de contraseñas |
| A08 Integrity Failures | Lockfile, checksums de archivos, auditoría |
| A09 Logging Failures | Logs estructurados + auditoría inmutable + alertas |
| A10 SSRF | Sin peticiones a URLs de usuario |

---

## 12. Criterios de aceptación de seguridad

- [ ] Login, refresh y revocación probados, incluido reuso de refresh.
- [ ] Todos los endpoints tienen permiso declarado y prueba negativa (403).
- [ ] Alcance por sucursal/almacén probado con usuario restringido.
- [ ] Campos financieros ocultos y no devueltos sin `view_financial`.
- [ ] Rate limiting activo en login, recuperación y API.
- [ ] Cabeceras de seguridad verificadas.
- [ ] Upload rechaza MIME falso, extensión no permitida y tamaño excesivo.
- [ ] Auditoría registra las acciones listadas en §6 con antes/después.
- [ ] Sin secretos en repositorio, imágenes ni logs.
- [ ] Backups cifrados y restauración verificada.
- [ ] **〔v1.1〕** Un auditor sin `Fi` no recibe importes, costos ni capital, ni en API ni en documentos ni en auditoría.
- [ ] **〔v1.1〕** Creador y aprobador son distintos en compras, ajustes, devoluciones, liquidaciones y capital (o excepción auditada).
- [ ] **〔v1.1〕** Reutilización de `Idempotency-Key` con contenido distinto devuelve 422.
- [ ] **〔v1.1〕** `Origin`/`Referer` inválidos se rechazan en métodos mutantes.
- [ ] **〔v1.1〕** Límite de sesiones concurrentes aplicado y visible para el usuario.
