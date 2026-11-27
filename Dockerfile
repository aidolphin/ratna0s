# syntax=docker/dockerfile:1
FROM node:20-alpine AS deps
WORKDIR /app/backend
COPY backend/package*.json ./
RUN npm ci --omit=dev

FROM node:20-alpine AS runtime
ENV NODE_ENV=production
WORKDIR /app/backend
COPY --from=deps /app/backend/node_modules ./node_modules
COPY backend/ ./
EXPOSE 4000
# Run as non-root
RUN addgroup -S ratna && adduser -S ratna -G ratna && chown -R ratna:ratna /app/backend
USER ratna
CMD ["node", "src/index.js"]