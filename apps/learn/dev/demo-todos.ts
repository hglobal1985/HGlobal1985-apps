/** 示範資料專用（正式站沒有）：幾件假的待辦、一種主動提醒、幾件正在做的背景工作，讓「今天」和聊天的「AI助理」有東西可以看、可以按。 */
import type { Domain } from "../src/kernel/domain.ts";
import { post } from "../src/kernel/router.ts";
import { type Todo, isHq, iso } from "../src/shared.ts";

const ago = (min: number) => iso(Date.now() - min * 60_000);
const act = (id: string, label: string, tone: "main" | "no", ask?: { field: string; hint: string }) => ({ label, path: `/demo/todo/${id}`, body: { label }, tone, ...(ask ? { ask } : {}) });
const all: Record<string, Todo[]> = {
  "demo-order": [
    { id: "demo-order:1", kind: "demo-order", title: "林示範 想報名《示範銅章會議》", at: ago(8), link: "/admin/all", lines: ["中心：示範中心 001", "上手：王範例", "以前報名：這是第一次", "看過的課：11 門，累積 38 小時"], pic: { src: "/icon-512.png" }, buttons: [act("order-1", "通過", "main"), act("order-1", "先不要", "no", { field: "note", hint: "要跟他說什麼（可以不填）" })] },
    { id: "demo-order:2", kind: "demo-order", title: "陳假名 想報名《示範領袖班》", at: ago(70), lines: ["中心：示範中心 002", "以前報名：3 次"], buttons: [act("order-2", "通過", "main"), act("order-2", "先不要", "no")] },
  ],
  "demo-same": [{ id: "demo-same:1", kind: "demo-same", title: "張假名 好像有兩個帳號", at: ago(12), lines: ["兩個帳號的電話一樣", "名字只差一個字"], buttons: [act("same-1", "是同一個人", "main"), act("same-1", "不是", "no")] }],
  "demo-tag": [{ id: "demo-tag:1", kind: "demo-tag", title: "小編想新增標籤「示範飲料」", at: ago(60 * 26), buttons: [act("tag-1", "可以", "main"), act("tag-1", "不要", "no"), { label: "換一個字", path: "/demo/todo/tag-1", ask: { field: "name", hint: "改成什麼" } }] }],
};
const done = new Set<string>();
const source = (kind: string, label: string, unit: string, icon: string, tint: string) => ({
  kind, label, unit, icon, tint,
  mine: async (c: { me: Parameters<typeof isHq>[0] }) => {
    const items = isHq(c.me) ? all[kind]!.filter((t) => !done.has(t.id)) : [];
    return { n: items.length, items };
  },
  waiting: async () => [],
});

export const demoTodos: Domain = {
  name: "demo",
  tables: {},
  routes: [
    post("/demo/todo/:id", "ready", async (c) => {
      const kind = `demo-${c.params["id"]!.split("-")[0]}`;
      const id = `${kind}:${c.params["id"]!.split("-")[1]}`;
      done.add(id);
      setTimeout(() => done.delete(id), 60_000).unref?.();
      return { ok: true };
    }),
  ],
  todos: [source("demo-order", "報名", "筆", "ph-ticket-fill", "green"), source("demo-same", "同一個人", "組", "ph-users-fill", "blue"), source("demo-tag", "新標籤", "個", "ph-tag-fill", "teal")],
};
