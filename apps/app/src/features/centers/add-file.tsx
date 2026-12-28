/** 中心頁「附件」的＋：選檔案（可以很多個）或貼網址，直接放在這個中心，不用開課。按了就放上去，五秒內可以復原。 */
import { useState } from "react";
import { View } from "react-native";
import { api, errorText, refresh } from "@kit/data";
import { useTheme } from "@kit/theme";
import { BottomSheet, Button, Field, flashText, pickFiles, SheetRow, undoBar, type UndoInfo, useSheetDismiss } from "@kit/ui";
import type { CenterFileScope } from "@shared/gate.ts";
import { httpsUrl, kindOfFile, linksIn } from "@shared/links.ts";
import { sendFile } from "../files/send.ts";
import { ScopePick } from "./own-files.tsx";

export default function AddFile({ url, onClose }: { url: string; onClose: () => void }) {
  return (
    <BottomSheet title="新增附件" onClose={onClose}>
      <Body url={url} />
    </BottomSheet>
  );
}
type Put = { files?: { hash: string; name: string }[]; links?: { url: string; name: string }[] };
function Body({ url }: { url: string }) {
  const { sp } = useTheme();
  const close = useSheetDismiss();
  const [scope, setScope] = useState<CenterFileScope>("hglobal");
  const [text, setText] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const links = linksIn(text).filter((u) => httpsUrl(u));
  const put = async (get: () => Promise<Put>) => {
    try {
      const { undo } = await api<{ undo: UndoInfo }>("POST", `${url}/files`, { ...(await get()), scope });
      const fresh = () => refresh(url);
      void fresh();
      close(() => undoBar(undo, fresh));
    } catch (e) {
      flashText(errorText(e), "bad");
      setBusy(null);
    }
  };
  const pick = async () => {
    const got = await pickFiles({ many: true });
    // 影片和聲音不當附件：放在「重播」才能在網站上播。
    const ok = got.filter((p) => !["audio", "video"].includes(kindOfFile(p.name, p.type).kind)).slice(0, 20);
    if (ok.length < got.length) flashText("影片和聲音請到「重播」按＋", "bad");
    if (!ok.length) return;
    setBusy("正在上傳…");
    await put(async () => {
      const files = [];
      for (const [i, p] of ok.entries()) {
        const x = await sendFile(p, { onProgress: (r) => setBusy(`正在上傳 ${ok.length > 1 ? `第 ${i + 1} 個 ` : ""}${Math.round(r * 100)}%`) });
        files.push({ hash: x.hash, name: x.name });
      }
      return { files };
    });
    for (const p of got) p.forget();
  };
  const byLink = () => {
    setBusy("正在放上去…");
    void put(async () => ({ links: links.map((u) => ({ url: u, name: links.length === 1 ? name : "" })) }));
  };
  return (
    <View style={{ gap: sp(12) }}>
      <ScopePick value={scope} onChange={setScope} />
      <SheetRow icon="ph-upload-simple-bold" title={busy ?? "選檔案上傳"} subtitle="簡報、PDF、圖片…可以一次選很多個" disabled={!!busy} onPress={() => void pick()} />
      <Field kind="url" multiline rows={2} value={text} onChange={setText} placeholder="或貼上網址" />
      {links.length === 1 ? <Field value={name} onChange={setName} placeholder="這個連結叫什麼（可以不填）" max={160} /> : null}
      <Button fullWidth label={links.length > 1 ? `加入 ${links.length} 個連結` : "加入連結"} loading={!!busy} disabled={!links.length} onPress={byLink} />
    </View>
  );
}
