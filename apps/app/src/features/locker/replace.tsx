/** 換成新的內容：編號、網址、留言、讚、資料夾、誰看得到都不變；名稱留著，只換副檔名。五秒內可以復原。 */
import { type ReactNode, useState } from "react";
import { api, errorText, refresh, RequestError } from "@kit/data";
import { Button, EditSheet, Field, flashText, pasteText, pickFiles, undoBar, type UndoInfo } from "@kit/ui";
import { httpsUrl } from "@shared/links.ts";
import type { LockerFile } from "@shared/locker.ts";
import { uploadLater } from "../files/uploads.ts";
import { MINE, ofPath, pagePath } from "./acts.ts";

type Done = { file: LockerFile; undo?: UndoInfo | null };
type Which = Pick<LockerFile, "id" | "owner" | "link">;
const fresh = (f: Which) => refresh("/depot", pagePath(f.id), MINE, ofPath(f.owner), `/speech/file/${f.id}`, `/docs/file/${f.id}`);
const said = (f: Which, { undo }: Done) => (void fresh(f), undo ? undoBar(undo, () => fresh(f)) : flashText("換好了", "good"));

export function useReplace(f: Which): { label: string; start: () => void; node: ReactNode } {
  const [open, setOpen] = useState(false);
  const link = f.link !== undefined;
  /** 選檔案的畫面要在按下去的當下打開。 */
  const pick = async () => {
    const [p] = await pickFiles({});
    if (!p) return;
    try {
      said(f, await uploadLater(p, (file) => api<Done>("POST", `${pagePath(f.id)}/replace`, { hash: file.hash, name: p.name })));
    } catch (e) {
      if (!(e instanceof RequestError && e.cancelled)) flashText(errorText(e), "bad");
    } finally {
      p.forget();
    }
  };
  return { label: link ? "更換連結" : "更換檔案", start: link ? () => setOpen(true) : () => void pick(), node: open ? <LinkSheet file={f} onClose={() => setOpen(false)} /> : null };
}
function LinkSheet({ file: f, onClose }: { file: Which; onClose: () => void }) {
  const [url, setUrl] = useState(f.link ?? "");
  const ok = !!httpsUrl(url.trim());
  const paste = async () => {
    const text = await pasteText();
    if (text) setUrl(/https?:\/\/\S+/.exec(text)?.[0] ?? text.trim());
    else flashText("讀不到剪貼簿，請長按網址欄選「貼上」");
  };
  const save = async () => {
    try {
      said(f, await api<Done>("POST", `${pagePath(f.id)}/replace`, { url: url.trim() }));
      return true;
    } catch (e) {
      flashText(errorText(e), "bad");
      return false;
    }
  };
  return (
    <EditSheet title="更換連結" subtitle="分享出去的網址、留言和讚都不變" dirty={url.trim() !== (f.link ?? "")} why={ok ? undefined : "網址格式不正確，請複製完整的網址"} onSave={save} onClose={onClose}>
      <Field label="新的網址" kind="url" value={url} onChange={setUrl} placeholder="https://" autoFocus clearable />
      <Button variant="secondary" icon="clipboard-outline" label="貼上剛才複製的網址" onPress={() => void paste()} />
    </EditSheet>
  );
}
