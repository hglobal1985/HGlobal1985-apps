/** 新增一個標籤：分類，或品牌（會順便做好它的品牌卡）。 */
import { useState } from "react";
import { api } from "@kit/data";
import { EditSheet, Field, flashText, SegmentTabs } from "@kit/ui";
import type { DepotTag } from "@shared/depot.ts";
import { KIND_WORD } from "./part.ts";

export default function TagAdd({ onDone, onClose }: { onDone: (no: number) => void; onClose: () => void }) {
  const [kind, setKind] = useState<DepotTag["kind"]>("cat");
  const [name, setName] = useState("");
  const save = async () => {
    const { tag, made } = await api<{ tag: DepotTag; made: boolean }>("POST", "/depot/tags/new", { kind, name: name.trim() });
    flashText(made ? `新增了「${tag.name}」` : `本來就有「${tag.name}」`);
    onDone(tag.no);
  };
  return (
    <EditSheet title="新增標籤" always dirty={!!name.trim()} saveLabel="新增" why={name.trim() ? undefined : "先寫名稱"} onSave={save} onClose={onClose}>
      <SegmentTabs value={kind} onChange={setKind} options={[{ key: "cat", label: KIND_WORD.cat }, { key: "brand", label: KIND_WORD.brand }]} />
      <Field label="名稱" value={name} max={40} autoFocus onChange={setName} placeholder={kind === "cat" ? "例如：中醫草本" : "例如：紐崔萊"} hint={kind === "cat" ? "課程編輯的「分類」也選得到。" : "會多一張品牌卡，課程編輯的「品牌」也選得到。"} />
    </EditSheet>
  );
}
