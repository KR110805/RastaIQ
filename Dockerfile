# Multi-stage Dockerfile for Google Cloud Run
FROM node:22-alpine AS builder
WORKDIR /app

ARG VITE_FIREBASE_PROJECT_ID=""
ARG VITE_FIREBASE_API_KEY=""
ARG VITE_FIREBASE_AUTH_DOMAIN=""
ARG VITE_FIREBASE_APP_ID=""
ARG VITE_FIREBASE_DATABASE_ID=""
ARG VITE_FIREBASE_STORAGE_BUCKET=""
ARG VITE_FIREBASE_MESSAGING_SENDER_ID=""
ARG VITE_GOOGLE_MAPS_API_KEY=""
ARG VITE_FRONTEND_ONLY="false"
ARG VITE_API_BASE_URL=""

ENV VITE_FIREBASE_PROJECT_ID=$VITE_FIREBASE_PROJECT_ID
ENV VITE_FIREBASE_API_KEY=$VITE_FIREBASE_API_KEY
ENV VITE_FIREBASE_AUTH_DOMAIN=$VITE_FIREBASE_AUTH_DOMAIN
ENV VITE_FIREBASE_APP_ID=$VITE_FIREBASE_APP_ID
ENV VITE_FIREBASE_DATABASE_ID=$VITE_FIREBASE_DATABASE_ID
ENV VITE_FIREBASE_STORAGE_BUCKET=$VITE_FIREBASE_STORAGE_BUCKET
ENV VITE_FIREBASE_MESSAGING_SENDER_ID=$VITE_FIREBASE_MESSAGING_SENDER_ID
ENV VITE_GOOGLE_MAPS_API_KEY=$VITE_GOOGLE_MAPS_API_KEY
ENV VITE_FRONTEND_ONLY=$VITE_FRONTEND_ONLY
ENV VITE_API_BASE_URL=$VITE_API_BASE_URL

COPY package.json package-lock.json* ./
RUN npm ci

COPY . .
RUN npm run lint && npm run lint:rules && npm test && npm run build
RUN npm prune --omit=dev

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3000

RUN addgroup -g 1001 -S nodejs && adduser -S rastiq -u 1001

COPY --from=builder --chown=rastiq:nodejs /app/package.json ./
COPY --from=builder --chown=rastiq:nodejs /app/node_modules ./node_modules
COPY --from=builder --chown=rastiq:nodejs /app/dist ./dist
COPY --from=builder --chown=rastiq:nodejs /app/dist-server ./dist-server
COPY --from=builder --chown=rastiq:nodejs /app/firebase-applet-config.json ./

RUN mkdir -p /app/uploads && chown -R rastiq:nodejs /app/uploads

USER rastiq
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- "http://127.0.0.1:${PORT}/api/health" || exit 1

CMD ["node", "dist-server/server.mjs"]
