FROM node:24-alpine
# --no-scripts：華芸的系統會擋掉套件裝好後的整理程式（2027-01-02 實際遇到），縮圖用不到它們。
# /state 先建好、誰都能寫：跑的身分是影片資料夾的主人（FILM_USER），寫不進去就會忘記送過哪些影片。
RUN apk add --no-cache --no-scripts vips-tools && mkdir /state && chmod 777 /state
WORKDIR /app
COPY package.json lib.mjs now.mjs trash.mjs edits.mjs server.mjs ./
USER node
CMD ["node", "server.mjs"]
