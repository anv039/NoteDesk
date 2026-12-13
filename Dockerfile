FROM node:22-alpine AS ui
WORKDIR /ui
COPY web/package*.json ./
RUN npm install --no-audit --no-fund
COPY web/ ./
RUN npm run build
FROM node:22-alpine
WORKDIR /app
COPY server/package*.json ./
RUN npm install --omit=dev --no-audit --no-fund
COPY server/*.js ./
COPY --from=ui /ui/dist /web
ENV WEB_DIST=/web
USER node
CMD ["node","index.js"]
