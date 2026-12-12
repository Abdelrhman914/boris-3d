# Neon Apex — zero-dependency runtime (three.js and ws are vendored)
FROM node:20-alpine

WORKDIR /app

COPY package.json ./
COPY server.js ./
COPY public ./public
COPY vendor ./vendor

# most free hosts inject PORT; default to 8080
ENV PORT=8080
EXPOSE 8080

CMD ["node", "server.js"]
