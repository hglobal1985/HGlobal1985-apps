/**
 * 中心、系統、小組的固定編號。
 * 編號由「第一次登記時的名字」算出來：同一個名字在會員中心、行動大學、搬資料的程式算出來都一樣，不用互相對照。
 * 登記之後編號就不再變；以後改名字，只改名字，編號照舊。
 */
import type { UnitKind } from "../../shared/src/member.ts";
import { norm } from "../../shared/src/text.ts";

const PREFIX: Record<Exclude<UnitKind, "hq" | "branch">, string> = { system: "s", center: "c", group: "g" };

/** 53 位元的短雜湊（cyrb53）。不是拿來保密的，只是把名字變成短短一串、每次都一樣。 */
function hash53(text: string): string {
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (const byte of new TextEncoder().encode(text)) {
    a = Math.imul(a ^ byte, 2654435761);
    b = Math.imul(b ^ byte, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36).padStart(11, "0");
}

/** 例：unitId("center", "示範一中心") → "c-…"。總部只有一個，固定是 "hq"。名字的空白、全形半形、大小寫不影響結果。 */
export function unitId(kind: UnitKind, name: string): string {
  if (kind === "hq") return "hq";
  if (kind === "branch") return unitId("center", name); // 別的系統底下的中心，會員中心裡一樣是中心
  const n = norm(name);
  if (!n) throw new Error("單位要有名字才算得出編號");
  return `${PREFIX[kind]}-${hash53(n)}`;
}
