FROM node:22-alpine

WORKDIR /app

# Install production dependencies for Backend first for better layer caching
COPY Backend/package*.json ./Backend/
RUN cd Backend && npm ci --omit=dev

# Copy application source (respecting .dockerignore)
COPY Backend/ ./Backend/
COPY frontend/ ./frontend/

ENV NODE_ENV=production \
    PORT=5507

WORKDIR /app/Backend

RUN chown -R node:node /app
USER node

EXPOSE 5507

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 5507) + '/api/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "server.js"]
