FROM node:22-bookworm-slim

WORKDIR /app

# Dependencias del sistema necesarias para Prisma y Argon2
RUN apt-get update \
    && apt-get install -y --no-install-recommends openssl \
    && rm -rf /var/lib/apt/lists/*

# Archivos de dependencias
COPY package.json package-lock.json ./

# Instalar dependencias
RUN npm ci

# Copiar el código del backend
COPY . .

# Generar Prisma Client
RUN npx prisma generate

# Compilar NestJS
RUN npm run build

# Puerto de la API
EXPOSE 3001

# Ejecutar migraciones y después iniciar la API
CMD ["sh", "-c", "npx prisma migrate deploy && node dist/main.js"]
