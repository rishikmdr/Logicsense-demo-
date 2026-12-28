# LogiSense. Use it through docker compose, which adds the database: docker compose up -d --build
FROM node:22-alpine AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1 NPM_CONFIG_UPDATE_NOTIFIER=false
COPY package.json package-lock.json scripts/docker-packages.mjs ./
# The download is kept between builds, so a dropped connection carries on where it stopped.
RUN --mount=type=cache,target=/root/.npm node docker-packages.mjs && npm ci --no-audit --no-fund --prefer-offline --fetch-retries=6 --fetch-timeout=900000 --maxsockets=6
COPY . .
RUN rm -f docker-packages.mjs && npx --no-install next build && mv .next/static .next/standalone/.next/static && mv public .next/standalone/public && mkdir -p .next/standalone/scripts && cp scripts/docker-start.sh scripts/docker-reset.mjs .next/standalone/scripts/

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
COPY --from=build --chown=node:node /app/.next/standalone ./
USER node
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=10s --start-period=90s --retries=5 CMD ["node", "-e", "fetch('http://127.0.0.1:3000/api/health').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
ENTRYPOINT ["sh", "scripts/docker-start.sh"]
CMD ["node", "server.js"]
