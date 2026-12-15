FROM node:24-alpine AS build
WORKDIR /app/client
COPY package.json /app/package.json
COPY client/package*.json ./
RUN npm ci
COPY shared /app/shared
COPY client /app/client
ARG VITE_API_BASE_URL=/api
ENV VITE_API_BASE_URL=$VITE_API_BASE_URL
RUN npm run build

FROM nginxinc/nginx-unprivileged:alpine AS runtime
COPY --from=build /app/client/dist /usr/share/nginx/html
COPY client/nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 8080
CMD ["nginx", "-g", "daemon off;"]
