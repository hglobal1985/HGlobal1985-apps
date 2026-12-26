/** 本機開會員中心：node --no-warnings dev/serve.mjs（埠號可用 PORT 改；LEARN＝行動大學本機網址）。 */
import { serve } from "../../../packages/devkit/src/index.ts";
import { localId } from "./local.ts";

const port = Number(process.env.PORT ?? 8810);
const id = await localId({ port, learn: process.env.LEARN, folder: process.env.FOLDER });
const s = await serve({ port, fetch: id.public });
console.log(`會員中心（本機）：${s.url}/login`);
