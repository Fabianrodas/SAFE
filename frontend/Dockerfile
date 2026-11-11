# syntax=docker/dockerfile:1.7
# PROD-15 / D64: compila el SPA y lo sirve Caddy, que además termina HTTPS y
# reenvía /api/v1 a la API. El Caddyfile se monta desde deploy/.

FROM node:24.22.2-bookworm-slim AS build
WORKDIR /src
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build

FROM caddy:2.11.9-alpine AS runtime
COPY --from=build /src/dist /srv
