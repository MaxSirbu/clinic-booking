# Step 1: build the website.
FROM node:24-alpine AS website
WORKDIR /app
COPY package.json package-lock.json ./
COPY server/package.json server/
COPY web/package.json web/
RUN npm ci -w web
COPY web web
COPY server/src/schemas.ts server/src/schemas.ts
RUN npm run build -w web

# Step 2: the final image has only what the server needs to run.
FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3000
COPY package.json package-lock.json ./
COPY server/package.json server/
COPY web/package.json web/
RUN npm ci -w server --omit=dev && npm cache clean --force
COPY server/src server/src
COPY server/migrations server/migrations
COPY --from=website /app/web/dist web/dist

USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s \
  CMD wget -qO- "http://127.0.0.1:$PORT/api/health" || exit 1
CMD ["node", "server/src/main.ts"]
