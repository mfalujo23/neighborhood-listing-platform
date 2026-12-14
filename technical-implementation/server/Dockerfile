FROM node:24-alpine AS build
WORKDIR /app/server
COPY package.json /app/package.json
COPY server/package*.json ./
RUN npm ci
COPY shared /app/shared
COPY server/tsconfig.json ./
COPY server/src ./src
RUN npm run build

FROM node:24-alpine AS runtime
ENV NODE_ENV=production
WORKDIR /app/server
COPY server/package*.json ./
RUN npm ci --omit=dev
COPY --from=build /app/server/dist ./dist
USER node
EXPOSE 5000
CMD ["node", "dist/server/src/index.js"]
