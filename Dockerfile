# Selbsthosting: Next.js-App (schlankes Standalone-Image), Postgres kommt aus der Compose-Datei.
#
#   docker compose build nv-support            → App-Image (nur server.js + benötigte Pakete)
#   docker compose run --rm --build setup      → Schema-Abgleich + Basisdaten (kleines eigenes Image)

# ─── Abhängigkeiten + Quelltext (gemeinsame Basis für Build und Setup-Bundle) ───
FROM node:24-alpine AS deps
WORKDIR /app
RUN apk add --no-cache libc6-compat openssl
COPY package.json package-lock.json ./
COPY prisma ./prisma
RUN npm ci
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
RUN npx prisma generate

# ─── Setup-Bundle: Skript samt Basisdaten (Artikel, Bausteine …) in eine Datei,
#     dazu eine package.json nur mit dem, was zur Laufzeit gebraucht wird (Versionen aus dem Lockfile) ───
FROM deps AS setup-build
RUN npx esbuild scripts/build-db-push.mts --bundle --platform=node --format=esm --target=node24 \
      --external:@prisma/client --external:@prisma/adapter-pg --external:pg --external:dotenv \
      "--banner:js=import{createRequire as __cr}from'node:module';const require=__cr(import.meta.url);" \
      --outfile=/out/setup.mjs --log-level=warning \
 && node -e "const l=require('./package-lock.json').packages;const v=n=>l['node_modules/'+n].version;require('fs').writeFileSync('/out/package.json',JSON.stringify({name:'nv-support-setup',private:true,dependencies:Object.fromEntries(['prisma','@prisma/client','@prisma/adapter-pg','dotenv'].map(n=>[n,v(n)]))},null,2))"

# ─── Setup: prisma db push (ohne --accept-data-loss) + Basisdaten – ohne Next, Dev-Werkzeuge usw. ───
FROM node:24-alpine AS setup
WORKDIR /app
RUN apk add --no-cache openssl
COPY --from=setup-build /out/ ./
COPY prisma/schema.prisma ./prisma/schema.prisma
RUN npm install --omit=dev --no-audit --no-fund \
 && npx prisma generate \
 && find node_modules/@prisma/client/runtime -maxdepth 1 -type f \( -name '*mysql*' -o -name '*sqlite*' -o -name '*sqlserver*' -o -name '*cockroachdb*' \) -delete \
 && npm cache clean --force
CMD ["node", "setup.mjs"]

# ─── Build ───
FROM deps AS build
# Danach aus dem Standalone-Ordner werfen, was im Container nie gebraucht wird:
# Prisma-Dateien für andere Datenbanken (MySQL, SQLite, SQL Server, CockroachDB).
RUN set -a; [ -f build-public.env ] && . ./build-public.env; set +a; npx next build \
 && for d in .next/standalone/node_modules/@prisma/client/runtime .next/standalone/node_modules/.prisma/client; do \
      [ -d "$d" ] && find "$d" -maxdepth 1 -type f \( -name '*mysql*' -o -name '*sqlite*' -o -name '*sqlserver*' -o -name '*cockroachdb*' \) -delete; \
    done; true

# ─── Node ohne npm, npx, corepack und yarn (braucht der laufende Server nicht) ───
FROM node:24-alpine AS node-slim
RUN rm -rf /usr/local/lib/node_modules /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack \
      /usr/local/bin/yarn /usr/local/bin/yarnpkg /opt/yarn-* /usr/local/include /usr/local/share \
      /root/.npm /tmp/*

# ─── Laufzeit: nur das, was der Server wirklich braucht (eine Schicht fürs System) ───
FROM scratch AS runner
COPY --from=node-slim / /
WORKDIR /app
ENV PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin \
    NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
COPY --from=build --chown=node:node /app/public ./public
USER node
EXPOSE 3000
CMD ["node", "server.js"]
