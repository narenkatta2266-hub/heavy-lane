# Kinora production image
FROM node:22-bookworm-slim AS deps
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends openssl && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
COPY prisma ./prisma
RUN npm ci

FROM deps AS build
COPY . .
RUN npx prisma generate && npm run build

FROM node:22-bookworm-slim AS run
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends openssl && rm -rf /var/lib/apt/lists/* \
  && useradd --system --uid 1001 kinora && mkdir -p /app/storage && chown kinora /app/storage
ENV NODE_ENV=production PORT=3000 STORAGE_DIR=/app/storage
COPY --from=build --chown=kinora /app ./
USER kinora
EXPOSE 3000
CMD ["sh", "-c", "npx prisma migrate deploy && npm start"]
