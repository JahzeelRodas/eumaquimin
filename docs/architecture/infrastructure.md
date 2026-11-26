# Infraestructura y Despliegue

**EUMAQUIMIN ERP — Arquitectura v1.2 — Fase 0 (Revisión definitiva)**
**Fecha de revisión:** 2026-11-24
**Base:** §19, §25, §26 y §9 de la revisión correctiva
**Documentos relacionados:** [security](security.md) · [database](database-architecture.md) · [risks](risks.md)
**Estado v1.2:** diseño documentado. No se ha desplegado, modificado ni inspeccionado el VPS en esta fase; no existe código, Compose ni certificados reales todavía.

---

## 1. Topología

```mermaid
flowchart TB
    subgraph Internet
        U[Usuarios]
        LE[Let's Encrypt ACME]
        SMTP[SMTP corporativo]
        OFF[("Backups fuera del VPS")]
    end
    subgraph VPS["VPS Linux (Ubuntu LTS)"]
        subgraph EDGE["Red: edge"]
            NG["nginx<br/>80/443<br/>TLS · proxy · headers · rate limit"]
        end
        subgraph APPNET["Red: app (bridge con salida)"]
            FE["frontend<br/>Next.js :3000"]
            BE["backend<br/>NestJS :3001"]
        end
        subgraph DATANET["Red: data (interna)"]
            PG[("postgres :5432")]
        end
        VPG[("bind mount pgdata")]
        VFILES[("bind mount files")]
        VBACK[("bind mount backups")]
    end
    U -->|443| NG
    LE -->|80/443| NG
    NG -->|/| FE
    NG -->|/api| BE
    FE -->|HTTP interno| BE
    BE -->|5432| PG
    BE -->|salida| SMTP
    PG --- VPG
    BE --- VFILES
    BE --- VBACK
    VBACK -->|rsync / rclone| OFF
```

**Servicios obligatorios:** `nginx`, `frontend`, `backend`, `postgres`.
**Servicios opcionales justificables:** `certbot` (renovación), `backup` (contenedor de tareas), `pgbouncer` (solo si el pool lo requiere).

---

## 2. Requisitos del VPS (estimación inicial)

| Recurso | Mínimo | Recomendado |
|---|---|---|
| vCPU | 2 | 4 |
| RAM | 4 GB | 8 GB |
| Disco SSD | 80 GB | 160 GB |
| SO | Ubuntu 22.04/24.04 LTS | ídem |
| Red | IPv4 pública, 100 Mbps | ídem |

Justificación: PostgreSQL + NestJS + Next.js + Chromium para PDF conviven en un solo host. Chromium consume 300–500 MB por instancia; se limita la concurrencia a 1–2 y se encola la generación. Si la generación es intensiva, se recomienda 8 GB o un servicio `documents` separado (DP-29).

**〔v1.1〕 Sin alta disponibilidad:** un único VPS no ofrece HA ni failover. La disponibilidad objetivo es **99,0 % mensual best-effort**, excluyendo mantenimientos planificados. No se promete 99,5 % (ver §9.4).

---

## 3. Docker Compose (estructura propuesta)

```yaml
# infra/docker-compose.yml (esquema, no definitivo)
services:
  postgres:
    image: postgres:16-alpine
    restart: unless-stopped
    env_file: .env
    volumes:
      - /srv/mining-system/pgdata:/var/lib/postgresql/data
    networks: [data]
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U $${POSTGRES_USER} -d $${POSTGRES_DB}"]
      interval: 10s
      timeout: 5s
      retries: 5
    logging:
      options: { max-size: "10m", max-file: "5" }
    # sin ports publicados

  backend:
    build:
      context: ../backend
      target: production
    restart: unless-stopped
    env_file: .env
    depends_on:
      postgres:
        condition: service_healthy
    volumes:
      - /srv/mining-system/files:/srv/mining-system/files
      - /srv/mining-system/backups:/srv/mining-system/backups
    networks: [app, data]
    expose: ["3001"]
    healthcheck:
      test: ["CMD", "node", "dist/healthcheck.js"]
      interval: 30s
      timeout: 5s
      retries: 3
    deploy:
      resources:
        limits: { cpus: "2.0", memory: 2g }

  frontend:
    build:
      context: ../frontend
      target: production
    restart: unless-stopped
    env_file: .env
    depends_on: [backend]
    networks: [app]
    expose: ["3000"]
    healthcheck:
      test: ["CMD", "node", "healthcheck.js"]
      interval: 30s
      timeout: 5s
      retries: 3
    deploy:
      resources:
        limits: { cpus: "1.0", memory: 1g }

  nginx:
    image: nginx:1.27-alpine
    restart: unless-stopped
    ports:
      - "80:80"
      - "443:443"
    volumes:
      - ./nginx/conf.d:/etc/nginx/conf.d:ro
      - ./nginx/certs:/etc/letsencrypt:ro
      - ./nginx/www:/var/www/certbot:ro
    depends_on: [frontend, backend]
    networks: [edge, app]

networks:
  edge:
  app:          # bridge normal: necesita salida a SMTP, ACME y backups
  data:
    internal: true
```

**Notas:**
- **〔v1.1〕** `app` **no** es `internal: true`: el backend necesita salida para SMTP, backups remotos y ACME. Marcarla interna rompería esos flujos.
- `data` sí es interna: PostgreSQL no es alcanzable desde fuera ni desde Nginx.
- `frontend` y `backend` no publican puertos; solo Nginx. Se usa `expose` para documentar el puerto interno.
- **〔v1.1〕** Archivos y backups usan **bind mounts** documentados, no volúmenes anónimos. Esto hace visible la ruta real, permite `rsync` externo y evita perder archivos al recrear contenedores.
- `pgdata` usa bind mount documentado; si se prefiere volumen nombrado, debe documentarse la ruta real y el procedimiento de backup.
- Límites de recursos y rotación de logs explícitos.
- Sin `privileged`, sin montar el socket de Docker, usuario no root.

---

## 4. Dockerfiles (multi-stage)

### 4.1 Backend

1. `deps`: instalar dependencias con lockfile.
2. `build`: `prisma generate` + `nest build`.
3. `production`: imagen `node:22-alpine`, usuario no root (`node`), solo `dist`, `node_modules` de producción, `prisma` (para migraciones), Chromium si se usa en el mismo contenedor.
4. `HEALTHCHECK` y `STOPSIGNAL SIGTERM`, apagado graceful.

**Chromium:** si Puppeteer se ejecuta en el backend, instalar `chromium` y dependencias del sistema; alternativa: servicio `documents` separado (DP-29). Se prefiere la opción simple en Fase 1 y se mide consumo.

### 4.2 Frontend

1. `deps` → 2. `build` (`next build`) → 3. `production` con `output: standalone`, usuario no root, solo artefactos necesarios.

### 4.3 Reglas

- Sin secretos en capas ni en `ARG`.
- `.dockerignore` para `node_modules`, `.git`, tests y artefactos locales.
- Imágenes fijadas por versión (no `latest`).
- Escaneo de vulnerabilidades en CI (Trivy o equivalente).

---

## 5. Nginx

Responsabilidades:
- Terminación TLS y redirección 80 → 443.
- Proxy a `frontend` (`/`) y `backend` (`/api`).
- Cabeceras de seguridad y `Permissions-Policy: camera=(self)`.
- Rate limiting en `/api/v1/auth/*` y límites generales.
- Tamaño máximo de subida alineado con el backend.
- Compresión y caché de estáticos de Next.js.
- Health check de borde.
- **〔v1.1〕** Timeouts explícitos y `proxy_http_version 1.1` para streaming; límite de subida coherente (25 MB) con backend.

```nginx
# esquema
server {
    listen 80;
    server_name erp.ejemplo.com;
    location /.well-known/acme-challenge/ { root /var/www/certbot; }
    location / { return 301 https://$host$request_uri; }
}

server {
    listen 443 ssl http2;
    server_name erp.ejemplo.com;

    ssl_certificate     /etc/letsencrypt/live/erp.ejemplo.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/erp.ejemplo.com/privkey.pem;
    ssl_protocols TLSv1.2 TLSv1.3;

    client_max_body_size 25m;
    proxy_read_timeout 60s;
    proxy_send_timeout 60s;

    add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;
    add_header X-Content-Type-Options "nosniff" always;
    add_header Referrer-Policy "strict-origin-when-cross-origin" always;
    add_header Permissions-Policy "camera=(self), microphone=(), geolocation=()" always;

    location /api/ {
        proxy_pass http://backend:3001;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    location / {
        proxy_pass http://frontend:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

### 5.1 Primer despliegue sin TLS 〔v1.1〕

1. Levantar Nginx en HTTP con el bloque `/.well-known/acme-challenge/` y un `server` 443 comentado.
2. Obtener el certificado con `certbot certonly --webroot -w /var/www/certbot -d erp.dominio.com`.
3. Activar el `server` 443 y recargar Nginx.
4. Programar renovación (`certbot renew`) y recarga; monitorear expiración.

No se debe arrancar Nginx con un `ssl_certificate` inexistente: el contenedor falla. Alternativa aceptada: certificado autofirmado temporal solo para el primer arranque, reemplazado de inmediato.

---

## 6. Entornos

| Entorno | Propósito | Datos | Acceso |
|---|---|---|---|
| Desarrollo | Local de cada desarrollador | Datos sintéticos | Local |
| Pruebas/Staging | Validación previa a producción | Copia anonimizada o sintética | Restringido + auth básica |
| Producción | Operación real | Reales | Público con login |

**Reglas:**
- Bases de datos y secretos **distintos** por entorno (§26.1).
- Nunca se restaura producción en desarrollo sin anonimizar.
- Staging replica la versión de producción y las migraciones pendientes.
- Variables de entorno por archivo `.env.<entorno>` fuera del repositorio.

---

## 7. Configuración y secretos

| Variable | Ejemplo de forma | Secreto |
|---|---|---|
| `NODE_ENV` | `production` | No |
| `DATABASE_URL` | `postgresql://user:pass@postgres:5432/db` | Sí |
| `JWT_SECRET` | 64+ caracteres aleatorios | Sí |
| `JWT_ACCESS_TTL` | `15m` | No |
| `JWT_REFRESH_TTL` | `7d` | No |
| `APP_URL` | `https://erp.dominio.com` | No |
| `API_INTERNAL_URL` | `http://backend:3001/api/v1` | No |
| `CORS_ORIGINS` | `https://erp.dominio.com` | No |
| `STORAGE_ROOT` | `/srv/mining-system/files` | No |
| `STORAGE_MAX_MB` | `20` | No |
| `BACKUP_DIR` | `/srv/mining-system/backups` | No |
| `BACKUP_REMOTE` | destino externo | Sí |
| `IDEMPOTENCY_TTL_HOURS` | `48` (DP-43) | No |
| `MAIL_*` | credenciales SMTP | Sí |
| `COMPANY_TIMEZONE` | `America/La_Paz` (pendiente confirmar) | No |
| `BASE_CURRENCY` | pendiente (DP-01) | No |

Validación al arranque; sin valores por defecto inseguros.

**〔v1.1〕** `API_INTERNAL_URL` es de servidor (nunca `NEXT_PUBLIC_*`). El navegador usa rutas relativas `/api`; no se exponen nombres de contenedores.

---

## 8. Despliegue

### 8.1 Preparación inicial del VPS

1. Crear usuario de despliegue con sudo; deshabilitar login root por SSH.
2. SSH por clave; `PasswordAuthentication no`.
3. `ufw`: permitir 22 (restringido por IP si es posible), 80, 443.
4. `fail2ban` para SSH.
5. Actualizaciones automáticas de seguridad.
6. Instalar Docker Engine y Compose plugin.
7. Crear `/srv/mining-system/{pgdata,files,backups}` con permisos del usuario de despliegue.
8. Clonar repositorio en `/srv/mining-system/app`.
9. Configurar `.env` (permisos 600).
10. Obtener certificados TLS (§5.1).
11. Levantar stack y aplicar migraciones.

### 8.2 Despliegue de una versión

```bash
# procedimiento documentado, ejecutado por el responsable
cd /srv/mining-system/app
git fetch --all
git checkout <tag>
docker compose -f infra/docker-compose.yml build
docker compose -f infra/docker-compose.yml run --rm backend npx prisma migrate deploy
docker compose -f infra/docker-compose.yml up -d
docker compose -f infra/docker-compose.yml ps
```

**Orden:** backup previo → migraciones → arranque → health checks → verificación funcional mínima (login, listado, escaneo).

### 8.3 Rollback

- Código: volver al tag anterior y `up -d`.
- Base de datos: las migraciones deben ser compatibles hacia atrás (expand–migrate–contract). Si una migración es destructiva, el rollback requiere restaurar el backup previo; por eso el backup es obligatorio antes de migrar.
- Documentar en el registro de despliegues: versión, fecha, responsable, migraciones aplicadas, resultado.

### 8.4 Staging y autorización de despliegue 〔v1.2〕

- Staging replica la topología de producción en un entorno separado, con base y secretos propios; no se reutilizan datos reales sin anonimizar.
- **No se ha desplegado nada en el VPS durante la Fase 0.** Cualquier despliegue requiere inspección previa del host (servicios, puertos, discos, contenedores existentes), plan de cambios presentado y autorización expresa del propietario.
- No se asume que el VPS está vacío ni se modifican servicios ajenos.
- Antes de tocar el host: backup o snapshot, ventana acordada y rollback documentado.
- El primer despliegue de staging se registra con evidencias: `docker compose ps`, health checks, TLS, migraciones y restauración.

### 8.5 CI/CD 〔v1.2〕

GitHub Actions con etapas: instalación reproducible (lockfile) → lint → typecheck → pruebas unitarias/integración → build backend → build frontend → verificación de migraciones desde base limpia → auditoría de dependencias → escaneo de imagen.

- Ramas: `development → staging → production`.
- La promoción a `production` requiere aprobación manual; no hay despliegue automático a producción.
- Los secretos viven en GitHub Environments, nunca en el repositorio.
- Un pipeline rojo bloquea la promoción.

---

## 9. Backups y recuperación

### 9.1 Estrategia

| Elemento | Método | Frecuencia | Retención |
|---|---|---|---|
| PostgreSQL | `pg_dump -Fc` comprimido | Diario | 7 diarios, 4 semanales, 6 mensuales (configurable) |
| PostgreSQL (PITR) | WAL archiving | Continuo (opcional) | Según RPO (DP-22) |
| Archivos | `rsync`/`rclone` incremental | Diario | Igual que BD |
| Configuración | Copia de `.env` y `docker-compose` cifrada | En cada cambio | Últimas 10 |
| Documentos generados | Incluidos en archivos | Diario | Permanente |

- Los backups se guardan **fuera del contenedor** y **fuera del VPS** (§25).
- Cifrado en reposo cuando el destino lo permita; contraseña de cifrado custodiada.
- **〔v1.2〕** La clave de cifrado de backups no se guarda en el mismo VPS ni en el repositorio; se custodia en el gestor de secretos del propietario. La restauración se registra con actor, fecha y resultado.
- Verificación automática: intento de restauración en un contenedor temporal al menos semanal.
- **Un backup no se considera válido hasta que se restaura con éxito.**

### 9.2 Consistencia BD + archivos 〔v1.1〕

Un `pg_dump` y un `rsync` de archivos ejecutados en momentos distintos pueden producir un backup incoherente: la BD referencia un archivo que aún no existía o viceversa. Estrategia adoptada:

1. **Ventana de mantenimiento breve** (o modo solo lectura) durante el backup: se detienen las escrituras de negocio, se ejecuta `pg_dump`, se sincronizan archivos y se reanuda.
2. **Manifest de consistencia:** antes y después se registra `timestamp`, lista de archivos con checksum y checksum del dump.
3. **Verificación:** tras restaurar, se comprueba que cada `stored_files.storage_key` existe y su checksum coincide; discrepancias se reportan.
4. Si no se acepta ventana de mantenimiento, se documenta la inconsistencia aceptada y el procedimiento de reconciliación; no se afirma consistencia perfecta (DP-45).

### 9.3 Restauración

```bash
# esquema del procedimiento
docker compose stop backend frontend
docker compose exec -T postgres pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --clean --if-exists < backup.dump
rsync -a /ruta/backup/files/ /srv/mining-system/files/
docker compose start backend frontend
# verificar: login, integridad de saldos, último documento, conteo de registros
```

Documentar tiempos reales de restauración y validar RTO.

### 9.4 RPO, RTO y disponibilidad 〔v1.1〕

| Métrica | Objetivo | Comentario |
|---|---|---|
| RPO | 24 h con dump diario; 1 h si se habilita WAL | Depende de DP-22 |
| RTO | 8 h | Restauración manual en un único VPS |
| Disponibilidad | 99,0 % mensual best-effort | Sin HA; mantenimientos planificados excluidos |

**Matemática:** 99,5 % mensual permite ~3 h 39 min de caída al mes; con un solo VPS, RTO de 8 h y sin failover, esa cifra no es honesta. 99,0 % permite ~7 h 18 min, coherente con el RTO documentado. No se promete HA.

---

## 10. Monitoreo y operación

| Aspecto | Herramienta / acción |
|---|---|
| Salud de servicios | Health checks de Docker + `/api/v1/health` (backend) y `/api/health` (frontend) |
| Disponibilidad externa | Monitor externo (uptime) con alerta |
| Logs | JSON a stdout, rotación de Docker (`max-size`, `max-file`) |
| Errores | Revisión diaria de logs de error; alertas en 5xx repetidos |
| Disco | Alerta al 80 % (archivos, backups, PostgreSQL) |
| TLS | Alerta 15 días antes de expirar |
| Backups | Alerta si falla o si la verificación de restauración falla |
| Base de datos | `pg_stat_statements`, consultas lentas, conexiones |
| Recursos | CPU/RAM del VPS; Chromium es el principal consumidor |

Sin stack de observabilidad complejo en Fase 1 (sin Prometheus/Grafana salvo justificación). Se documenta como evolución.

**〔v1.1〕** Los healthchecks referencian endpoints que existen desde Fase 1; no se usan rutas ficticias. El frontend expone una ruta `/api/health` propia.

---

## 11. Continuidad

- Procedimiento de arranque tras reinicio: servicios `restart: unless-stopped`.
- Runbook de incidentes: caída de PostgreSQL, disco lleno, certificado vencido, backup fallido, corrupción de archivos.
- Contacto responsable y escalamiento definidos por la empresa.
- Prueba de restauración trimestral obligatoria con acta.

---

## 12. Criterios de aceptación de infraestructura

- [ ] `docker compose up` reproducible desde cero siguiendo la documentación.
- [ ] PostgreSQL sin exposición pública verificada desde fuera.
- [ ] TLS válido, redirección 80→443 y renovación automática probada.
- [ ] Primer despliegue sin TLS documentado y probado.
- [ ] Health checks y reinicio automático funcionando con rutas reales.
- [ ] Backups diarios generados y **restauración verificada**.
- [ ] Backups fuera del VPS; consistencia BD+archivos documentada y probada.
- [ ] Secretos fuera del repositorio y con permisos restringidos.
- [ ] Firewall y SSH endurecidos.
- [ ] Procedimiento de despliegue y rollback documentado y probado en staging.
- [ ] Monitoreo mínimo con alertas de disco, TLS y backups.
- [ ] **〔v1.1〕** Red `app` con salida; `data` interna; bind mounts documentados.
- [ ] **〔v1.1〕** RPO/RTO y disponibilidad coherentes con un único VPS (sin promesa de HA).
