FROM node:24-alpine
RUN apk add --no-cache vips-tools
WORKDIR /app
COPY package.json lib.mjs server.mjs ./
USER node
CMD ["node", "server.mjs"]
