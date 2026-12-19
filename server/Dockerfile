FROM node:22-alpine

WORKDIR /app

# install production dependencies first (cached unless package files change)
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

# app code + the static pages served by Express
COPY src ./src
COPY public ./public

ENV NODE_ENV=production \
    PORT=8006
EXPOSE 8006

USER node

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||8006)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

# create the database/table if missing (idempotent), then start the server
CMD ["sh", "-c", "node src/initDb.js && exec node src/index.js"]
