/** 接上一款新的 App：怎麼接、名字、網址。登記好直接打開它那一頁，系統自己檢查、給說明和鑰匙。 */
import { useState } from "react";
import { api } from "@kit/data";
import { go } from "@kit/layers";
import { EditSheet, Field, flashText, Select } from "@kit/ui";
import type { AppView } from "@shared/id-api.ts";
import { SITES } from "@shared/sites.ts";
import { freshId } from "../data.ts";
import { badId, guessId, isHttps, KIND, onePath } from "./say.ts";

export default function AddApp({ had, onClose }: { had: string[]; onClose: () => void }) {
  const [kind, setKind] = useState<AppView["kind"]>("inside");
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const [typed, setTyped] = useState<string | null>(null);
  const id = typed ?? guessId(url);
  const wrong = badId(id, had);
  const why = !name.trim() ? "寫一下名字" : !isHttps(url) ? "網址要用 https:// 開頭" : !id ? "還沒有代號" : wrong || undefined;
  const save = async () => {
    const r = await api<{ id: string }>("POST", "/id/apps/save", { create: true, id, name: name.trim(), url: url.trim(), kind });
    freshId();
    flashText("登記好了，接下來照這一頁做");
    go(`${onePath(r.id)}?fresh=1`);
  };
  return (
    <EditSheet title="接上一款新的 App" saveLabel="登記" dirty={!!(name || url)} why={why} onSave={save} onClose={onClose}>
      <Select label="怎麼接" value={kind} options={(["inside", "outside", "login"] as const).map((k) => ({ key: k, label: KIND[k].label, sub: KIND[k].say }))} onChange={setKind} hint={KIND[kind].say} />
      <Field label="名字" value={name} onChange={setName} max={40} placeholder="例：寰宇點餐系統" />
      <Field label="網址" kind="url" value={url} onChange={setUrl} placeholder={SITES.join} hint="轉回的網址會照這個自動填好，之後可以改。" />
      <Field label="代號" value={id} onChange={(x) => setTyped(x.trim().toLowerCase())} max={32} error={wrong || null} hint="程式認它用的，登記以後不能改。" />
    </EditSheet>
  );
}
