/** 放短片真的會用到的工具：剪片、上傳、放進大卡。網路斷一下會自己再試；同一段送兩次，伺服器認得，不會變成兩支。 */
import { api, upload } from "@kit/data";
import { again } from "../../files/send.ts";
import { openTape } from "./cutter";
import type { Tools } from "./cuts.ts";

export const TOOLS: Tools = {
  open: openTape,
  rand: Math.random,
  send: (path, file, opt) => again(() => upload(path, file, opt), opt.signal),
  save: (b, signal) => again(() => api("POST", "/admin/openers", b, { signal }), signal),
};
