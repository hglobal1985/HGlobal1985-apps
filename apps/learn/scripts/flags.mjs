/**
 * 讀指令後面寫的旗標。不認得的、後面少寫內容的、寫的檔案不在的，一律停下來：
 * 「--rehearsal」少寫檔名、或打錯一個字，本來要做演練的就會做到正式站上。
 */
import { existsSync } from "node:fs";

/** on＝只有開關的；text＝後面要接內容的；file＝後面要接一個已經有的檔案（或資料夾）。 */
export function readFlags(args, { on = [], text = [], file = [] }) {
  const got = new Map();
  const rest = [];
  for (let i = 0; i < args.length; i++) {
    const name = args[i];
    if (!name.startsWith("--")) rest.push(name);
    else if (on.includes(name)) got.set(name, true);
    else if (text.includes(name) || file.includes(name)) {
      const value = args[++i];
      if (!value || value.startsWith("--")) throw new Error(`${name} 後面少寫了內容，什麼都還沒有做`);
      if (file.includes(name) && !existsSync(value)) throw new Error(`${name} 寫的檔案不在（${value}），什麼都還沒有做`);
      got.set(name, value);
    } else throw new Error(`不認得「${name}」，什麼都還沒有做。可以用的：${[...on, ...text, ...file].join("、")}`);
  }
  return { rest, has: (name) => got.has(name), get: (name) => got.get(name) };
}
