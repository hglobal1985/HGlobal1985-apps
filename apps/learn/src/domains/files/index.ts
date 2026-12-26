/** 檔案庫、上傳（負責：4 編）。 */
import type { Domain } from "../../kernel/domain.ts";
import { del, post, put } from "../../kernel/router.ts";
import { tables } from "./tables.ts";
import { sweepUploads, uploadDone, uploadOne, uploadPart, uploadStart, uploadStop } from "./upload.ts";

export const files: Domain = {
  name: "files",
  tables,
  routes: [
    post("/files/upload", "member", uploadOne),
    post("/files/uploads", "member", uploadStart),
    put("/files/uploads/:id/:part", "member", uploadPart),
    post("/files/uploads/:id/done", "member", uploadDone),
    del("/files/uploads/:id", "member", uploadStop),
  ],
  crons: [{ name: "files.sweep", label: "收走沒用到的上傳檔案", every: "daily@03:30", run: sweepUploads }],
};
