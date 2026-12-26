/** 人名簿的名字和其他寫法。改名時舊名字會自動留成其他寫法，填過他當上手的人也跟著換。 */
import { useState } from "react";
import { api, RequestError } from "@kit/data";
import { go } from "@kit/layers";
import { EditSheet, Field, flashText, undoBar } from "@kit/ui";
import type { Saved } from "@shared/id-api.ts";
import { splitList } from "@shared/text.ts";
import { freshId } from "../data.ts";

export function NameSheet({ id, name = "", aliases = [], onClose }: { /** 沒有給就是新增。 */ id?: string; name?: string; aliases?: readonly string[]; onClose: () => void }) {
  const [was] = useState({ name, more: aliases.join("、") });
  const [v, setV] = useState(was);
  const [wrong, setWrong] = useState<string | null>(null);
  const save = async () => {
    try {
      const r = await api<Saved & { id: string }>("POST", "/id/book/save", { ...(id ? { id } : {}), name: v.name.trim(), aliases: splitList(v.more) });
      freshId();
      if (r.undo) undoBar(r.undo, freshId);
      else flashText(id ? "改好了" : "加好了");
      if (!id) go(`/admin/people/${r.id}`);
      return true;
    } catch (e) {
      if (!(e instanceof RequestError) || e.status >= 500) throw e;
      setWrong(e.message);
      return false;
    }
  };
  return (
    <EditSheet title={id ? "名字和其他寫法" : "新增到人名簿"} dirty={v.name !== was.name || v.more !== was.more} why={v.name.trim() ? undefined : "還沒打名字"} onSave={save} onClose={onClose}>
      <Field label="名字" value={v.name} onChange={(name) => { setV({ ...v, name }); setWrong(null); }} max={50} error={wrong} autoFocus={!id} placeholder="例如：王範例" hint={id ? "舊名字會自動留成其他寫法。" : undefined} />
      <Field label="其他寫法（選填）" value={v.more} onChange={(more) => setV({ ...v, more })} max={300} multiline placeholder="例如：王老師、Wang" hint="會員在上手欄打這些寫法，也認得是他。好幾個用「、」隔開。" />
    </EditSheet>
  );
}
