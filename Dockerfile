# Selbsthosting (statt Vercel): Next.js-App, Postgres kommt aus docker-compose.yml.
FROM node:24-alpine AS build
WORKDIR /app
RUN apk add --no-cache libc6-compat openssl
COPY package.json package-lock.json ./
COPY prisma ./prisma
RUN npm ci
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
RUN set -a; [ -f build-public.env ] && . ./build-public.env; set +a; npx prisma generate && npx next build

FROM node:24-alpine
WORKDIR /app
RUN apk add --no-cache openssl
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
# ganzes /app: auch die Setup-Skripte (db push, seed) laufen aus diesem Image
COPY --from=build /app ./
EXPOSE 3000
CMD ["npx", "next", "start"]
