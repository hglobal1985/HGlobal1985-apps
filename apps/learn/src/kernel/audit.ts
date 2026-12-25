/** 操作紀錄：改到別人的資料、後台的動作，都和改資料放在同一個 batch。不可以有電話、信箱、生日、鑰匙。 */
import { clip } from "../shared.ts";
import type { Base } from "./base.ts";
import type { Ctx } from "./ctx.ts";
import { type Stmt, st } from "./db.ts";

export const audit = (c: Ctx, action: string, kind: string, target: string, detail = ""): Stmt => auditBy(c, c.real?.id ?? "", action, kind, target, detail);
export const auditBy = (b: Base, by: string, action: string, kind: string, target: string, detail = ""): Stmt =>
  st(b.db, "INSERT INTO audit (at, by_id, action, kind, target_id, detail) VALUES (?, ?, ?, ?, ?, ?)", b.now, by, action, kind, target, clip(detail, 1000));
