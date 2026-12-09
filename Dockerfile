FROM node:22-alpine

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY migrations ./migrations
COPY src ./src

ENV NODE_ENV=production
ENV PORT=3000

USER node
EXPOSE 3000

CMD ["sh", "-c", "node src/db/migrate.js && exec node src/server.js"]
