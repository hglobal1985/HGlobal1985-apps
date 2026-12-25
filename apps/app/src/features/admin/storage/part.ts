import { FILE_ROLES, type FileRole, type RoleSize, TYPE_LABEL } from "@shared/storage.ts";
import { sizeText } from "@shared/text.ts";

export const STORAGE = "/admin/storage";
export const size = (n: number): string => (sizeText(n) || "0 KB").replace(".0 ", " ");
/** 占全部的幾 %；太小的寫「不到 1%」。 */
export function partOf(n: number, all: number): string {
  const p = all ? (n / all) * 100 : 0;
  return p > 0 && p < 1 ? "不到 1%" : `${Math.round(p)}%`;
}
export const roleOf = (key: FileRole) => FILE_ROLES[key];
/** 「影片 2.4 GB、照片 40 MB」；只有一種就不用寫。 */
export const typesText = (r: RoleSize): string => (r.types.length > 1 ? r.types.slice(0, 3).map((t) => `${TYPE_LABEL[t.type]} ${size(t.bytes)}`).join("、") : "");
