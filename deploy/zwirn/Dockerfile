# Zwirn: the event tool alone, without the rest of the E23 site.
# Build from the repository root: docker build -f deploy/zwirn/Dockerfile -t zwirn-app .
FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
# ZWIRN=1 limits the build to the tool's pages (see next.config.ts).
ENV ZWIRN=1 NEXT_TELEMETRY_DISABLED=1
RUN npm run build

FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production HOSTNAME=0.0.0.0 PORT=3000 TZ=UTC NEXT_TELEMETRY_DISABLED=1
COPY --from=build /app/.next/standalone ./
COPY --from=build /app/.next/static ./.next/static
COPY --from=build /app/public/fonts ./public/fonts
USER node
EXPOSE 3000
CMD ["node", "server.js"]
