import { useState } from "react";
import { api } from "@/api/client";
import { parseTw } from "@/format";
import { Btn, Field, flash, flashError, Sheet, T } from "@/kit";

/** 新增課程（只有超級管理員）：建立後先是草稿。 */
export function NewActivity({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: (id: string) => void }) {
  const [title, setTitle] = useState("");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [busy, setBusy] = useState(false);
  const toDate = (s: string) => (s.trim() ? (parseTw(s)?.slice(0, 10) ?? "x") : "");
  return (
    <Sheet
      open={open}
      onClose={onClose}
      dirty={!!(title.trim() || start.trim() || end.trim())}
      title="新增課程"
      footer={
        <>
          <Btn label="取消" kind="cancel" onPress={onClose} />
          <Btn
            label="建立"
            busy={busy}
            disabled={!title.trim()}
            onPress={async () => {
              const s = toDate(start);
              const e = toDate(end);
              if (s === "x" || e === "x") return flash("日期格式不正確", "例如 2026/12/05", true);
              setBusy(true);
              try {
                const { id } = await api<{ id: string }>("POST", "/activities", { title, startsOn: s, endsOn: e });
                flash("已建立", "先是草稿，設定好再開放");
                onDone(id);
              } catch (err) {
                flashError(err);
              } finally {
                setBusy(false);
              }
            }}
          />
        </>
      }
    >
      <Field label="作業名稱" value={title} onChangeText={setTitle} placeholder="例如：美力之星 第二屆" />
      <Field label="開始日期（選填）" value={start} onChangeText={setStart} placeholder="2026/12/05" />
      <Field label="結束日期（選填）" value={end} onChangeText={setEnd} placeholder="2027/02/20" />
      <T small muted>建立後先是草稿，只有你和班主任看得到。設定好每一堂與作業項目再開放。</T>
    </Sheet>
  );
}
