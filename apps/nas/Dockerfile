FROM node:24-alpine
# /state 先建好、誰都能寫：跑的身分是影片資料夾的主人（FILM_USER），寫不進去就會忘記送過哪些影片。
RUN apk add --no-cache vips-tools && mkdir /state && chmod 777 /state
WORKDIR /app
COPY package.json lib.mjs server.mjs ./
USER node
CMD ["node", "server.mjs"]
