# One image for both Gongchanjuan services:
#   web:      node build                                   (the SvelteKit site)
#   realtime: node --experimental-strip-types realtime/server.ts
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build && npm prune --omit=dev

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/build ./build
# The whole realtime folder (server.ts imports ticket.ts and rooms.ts), without its tests.
COPY --from=build /app/realtime ./realtime
RUN rm -f realtime/*.spec.ts
# Accounts and couple data (SQLite) live here; mount a volume on it.
RUN mkdir -p /app/data && chown node:node /app/data
ENV DATABASE_PATH=/app/data/lamplight.db
# Films uploaded to the library or shared between partners live next to the database.
ENV MEDIA_PATH=/app/data/media
# Large bodies are allowed only for film uploads (the site limits everything else to 1 MB).
ENV BODY_SIZE_LIMIT=Infinity
USER node
EXPOSE 3000 8787
CMD ["node", "build"]
