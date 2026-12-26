/**
 * 放東西進來：照片影片、拍照、檔案、連結、資料夾。選好以後才問誰看得到（有設預設的不問），傳檔案在背後進行。
 *   const add = useAdd({ owner, folder, info });  add.open()；最後畫 {add.node}
 */
import { type ReactNode, useState } from "react";
import { useTheme } from "@kit/theme";
import { BottomSheet, Button, EditSheet, Field, flashText, Fold, pasteText, type Picked, pickFiles, SheetRow, Text, useSheetDismiss } from "@kit/ui";
import { FOLDER_NAME, type LevelChoice, type LockerInfo } from "@shared/locker.ts";
import { httpsUrl } from "@shared/links.ts";
import { addFiles, addFolder, addLink } from "./acts.ts";
import { LevelSheet } from "./level-sheet.tsx";
import { NameSheet } from "./name-sheet.tsx";

type Ask = { title: string; run: (to: LevelChoice | null) => void };
type What = "menu" | "link" | "folder" | null;
export function useAdd({ owner, folder, info }: { owner: string; folder: string; info: LockerInfo }): { open: () => void; drop: (files: Picked[]) => void; node: ReactNode } {
  const [what, setWhat] = useState<What>(null);
  const [ask, setAsk] = useState<Ask | null>(null);
  const close = () => setWhat(null);
  /** 有固定的（創辦人）或設好預設的就直接存，不問。 */
  const choose = (a: Ask) => (info.fixed || info.defaults?.upload ? a.run(null) : setAsk(a));
  const drop = (files: Picked[]) => {
    if (files.length) choose({ title: files.length > 1 ? `這 ${files.length} 個檔案誰看得到？` : `「${files[0]!.name}」誰看得到？`, run: (to) => void addFiles(owner, files, folder, to) });
  };
  const node = (
    <>
      {what === "menu" ? <Menu next={setWhat} onPicked={drop} onClose={close} /> : null}
      {what === "folder" ? <NameSheet title="新增資料夾" label="資料夾名稱" max={FOLDER_NAME} onSave={async (name) => !!(await addFolder(owner, name, folder))} onClose={close} /> : null}
      {what === "link" ? <LinkSheet onClose={close} onSave={(url, name) => choose({ title: "這個連結誰看得到？", run: (to) => void addLink(owner, url, name, folder, to) })} /> : null}
      {ask ? <LevelSheet title={ask.title} now={{ level: null }} onPick={ask.run} onClose={() => setAsk(null)} /> : null}
    </>
  );
  return { open: () => setWhat("menu"), drop, node };
}

function Menu({ next, onPicked, onClose }: { next: (w: What) => void; onPicked: (files: Picked[]) => void; onClose: () => void }) {
  return (
    <BottomSheet title="放東西進來" subtitle="傳檔案的時候可以繼續逛別的頁面" onClose={onClose}>
      <Rows next={next} onPicked={onPicked} />
    </BottomSheet>
  );
}
function Rows({ next, onPicked }: { next: (w: What) => void; onPicked: (files: Picked[]) => void }) {
  const close = useSheetDismiss();
  // 選檔案的畫面要在按下去的當下打開，所以先叫它、再收面板。
  const pick = (o: Parameters<typeof pickFiles>[0]) => () => {
    const wait = pickFiles(o);
    close();
    void wait.then(onPicked);
  };
  return (
    <>
      <SheetRow icon="images-outline" title="照片和影片" subtitle="可以一次選很多張，存原本的檔案" onPress={pick({ many: true, accept: "image/*,video/*" })} />
      <SheetRow icon="camera-outline" title="拍照" onPress={pick({ accept: "image/*", camera: true })} />
      <SheetRow icon="document-outline" title="檔案" subtitle="PDF、簡報、Word、Excel、聲音…" onPress={pick({ many: true })} />
      <SheetRow icon="link-outline" title="連結" subtitle="網頁、YouTube、乾淨世界、視頻號、臉書、IG" onPress={() => next("link")} />
      <SheetRow icon="folder-outline" title="資料夾" onPress={() => next("folder")} />
    </>
  );
}
function LinkSheet({ onSave, onClose }: { onSave: (url: string, name: string) => void; onClose: () => void }) {
  const { sp } = useTheme();
  const [url, setUrl] = useState("");
  const [name, setName] = useState("");
  const ok = !!httpsUrl(url.trim());
  const paste = async () => {
    const text = await pasteText();
    if (text) setUrl(/https?:\/\/\S+/.exec(text)?.[0] ?? text.trim());
    else flashText("讀不到剪貼簿，請長按網址欄選「貼上」");
  };
  return (
    <EditSheet title="存一個連結" dirty={!!url.trim()} why={ok || !url.trim() ? undefined : "網址格式不正確，請複製完整的網址"} saveLabel="存起來" onClose={onClose} onSave={() => onSave(url.trim(), name.trim())}>
      <Field label="網址" kind="url" value={url} onChange={setUrl} placeholder="https://" autoFocus clearable />
      <Button variant="secondary" icon="clipboard-outline" label="貼上剛才複製的網址" onPress={() => void paste()} />
      <Field label="名稱（可以不填）" value={name} onChange={setName} max={120} hint="不填就用網頁原本的標題" />
      <Fold title="影片很大，傳不上來怎麼辦？" icon="help-circle-outline">
        <Text style={{ paddingBottom: sp(6) }}>很大的影片先上傳到你自己的 YouTube 或乾淨世界，再把連結貼進來，看起來和直接上傳一樣。</Text>
        <Text>1. 上傳影片時，瀏覽權限選「不公開」（有連結的人才看得到）。</Text>
        <Text>2. 傳完按「分享」、「複製連結」，回到這裡貼上；系統會自己認出是哪個網站。</Text>
        <Text>3. 也可以按「分享」選 LINE，直接傳給官方帳號。</Text>
      </Fold>
    </EditSheet>
  );
}
