/**
 * 打包好的程式再瘦一圈：幾百個模組裡都重複寫著一樣的「匯出」句子，換成開頭共用的兩支小函式。
 * 意思完全一樣，只是短很多。Expo 哪天換了寫法就換不到，只是比較大，不會壞。
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

/** 放在最先執行的那一檔最前面。$m＝標記這是新式模組；$g＝匯出一個名字。 */
export const HELPERS = 'globalThis.$m=function(e){Object.defineProperty(e,"__esModule",{value:!0})};globalThis.$g=function(e,n,f){Object.defineProperty(e,n,{enumerable:!0,get:f})};\n';
/** 換法改了，檔名也要跟著變：手機裡存著的舊檔才不會和新的混著用。 */
export const SLIM_KEY = createHash("sha1").update(readFileSync(fileURLToPath(import.meta.url))).digest("hex");

const V = "[\\w$]+";
const GET = new RegExp(`Object\\.defineProperty\\((${V}),(["']${V}["']),\\{enumerable:!0,get:function\\(\\)\\{return (${V}(?:\\.${V})?)\\}\\}\\)`, "g");
const MARK = new RegExp(`Object\\.defineProperty\\((${V}),["']__esModule["'],\\{value:!0\\}\\)`, "g");
/** 模組自己剛好也有叫這個名字的變數：那一個就不換。 */
const TAKEN = /(?<![\w$])\$[gm](?![\w$])/;
export const slim = (js) =>
  js
    .split(/\n(?=__d\()/)
    .map((m) => (TAKEN.test(m) ? m : m.replace(GET, "$$g($1,$2,()=>$3)").replace(MARK, "$$m($1)")))
    .join("\n");
