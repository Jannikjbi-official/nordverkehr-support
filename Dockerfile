# Selbsthosting: Next.js-App (schlankes Standalone-Image), Postgres kommt aus der Compose-Datei.
#
#   docker compose build nv-support            → App-Image (nur server.js + benötigte Pakete)
#   docker compose run --rm --build setup      → Schema-Abgleich + Basisdaten (eigenes Image mit allen Werkzeugen)

# ─── Abhängigkeiten + Quelltext (gemeinsame Basis für Build und Setup) ───
FROM node:24-alpine AS deps
WORKDIR /app
RUN apk add --no-cache libc6-compat openssl
COPY package.json package-lock.json ./
COPY prisma ./prisma
RUN npm ci
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
RUN npx prisma generate

# ─── Setup: prisma db push (ohne --accept-data-loss) + Basisdaten ───
FROM deps AS setup
CMD ["npx", "tsx", "scripts/build-db-push.mts"]

# ─── Build ───
FROM deps AS build
RUN set -a; [ -f build-public.env ] && . ./build-public.env; set +a; npx next build

# ─── Laufzeit: nur das, was der Server wirklich braucht ───
FROM node:24-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
COPY --from=build --chown=node:node /app/public ./public
USER node
EXPOSE 3000
CMD ["node", "server.js"]
