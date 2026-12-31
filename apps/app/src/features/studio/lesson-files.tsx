/** 這一堂的內容：影片、聲音、檔案或連結是哪一個（可以換）；另外附的檔案和連結（改名、排順序、拿掉）。 */
import { useRef, useState } from "react";
import { View } from "react-native";

import { useTheme } from "@kit/theme";
import { useViewer } from "@kit/session";
import { BottomSheet, Button, Field, flashFail, flashText, Icon, lazyPart, Menu, pickFiles, Press, Select, SheetRow, SwitchRow, Text, useSheetDismiss } from "@kit/ui";
import { downloadPicks, type DownloadWho, lookPicks } from "@shared/gate-download.ts";
import { canLeave, outside } from "@shared/imports.ts";
import { fileKind, googleFile, httpsUrl, linksIn } from "@shared/links.ts";
import { isSuper } from "@shared/member.ts";
import type { Probe } from "@shared/studio-api.ts";
import { type FileDoc, LIMITS, studioId, type LessonDoc } from "@shared/studio.ts";
import { clock } from "@shared/time.ts";
import { sendFile, sizeText } from "../files/send.ts";
import { useDesk, useDoc } from "./desk.ts";
import { badExtra, depotDoc, depotProbe, fileDoc, readFile, readLink } from "./intake.ts";
import { Group, Hint, useOptions } from "./parts.tsx";
import { fileIcon } from "./pics.ts";
import { swapInto, swapSay } from "./swap.ts";
import { Thumb } from "./thumb.tsx";

const MuxSheet = lazyPart(() => import("./mux-sheet"));
const DepotSheet = lazyPart(() => import("./depot-sheet"));
const TYPE: Record<string, string> = { youtube: "YouTube 影片", mux: "Mux 影片", gj: "乾淨世界影片", audio: "聲音檔", clip: "短片" };

export function LessonFiles({ id }: { id: string }) {
  const desk = useDesk();
  const { c, sp } = useTheme();
  const l = useDoc((d) => d.lessons[id]);
  const m = desk.media.use((x) => (l?.media ? x[l.media] : undefined));
  /** 連到 Google 雲端的檔案，大小另外記著（連結本身沒有）。 */
  const sizes = desk.course.use((x) => x.sizes);
  const [swap, setSwap] = useState(false);
  const [add, setAdd] = useState(false);
  /** 剛剛才改成「開原本的網站」的那一堂，原本的樣子。 */
  const was = useRef<LessonDoc | null>(null);
  if (!l) return null;
  const main = l.files.find((f) => f.main);
  const bytes = (f: FileDoc) => f.size || (sizes[(f.kind === "link" && googleFile(f.url)?.id) || ""] ?? 0);
  const extras = l.files.filter((f) => !f.main);
  const whyMain = desk.whyLesson(id, "media");
  const why = desk.whyLesson(id, "files");
  const away = main?.kind === "link" && (main.type === "youtube" || main.type === "ganjing") ? main.url : null;
  /** 在網站上播 ⇄ 點了開原本的網站。剛剛才關掉的，換回來要跟原本一樣（切好的起訖也在）；以前就關著的重新讀一次。 */
  const inApp = async (on: boolean) => {
    if (!on) {
      was.current = l;
      return void (m && desk.lesson(id, outside(l, m), ""));
    }
    if (was.current?.id === id) {
      const { media, start, end, minutes, thumbSec } = was.current;
      return desk.lesson(id, { media, start, end, minutes, thumbSec, files: extras }, "");
    }
    try {
      const x = await readLink(away!);
      desk.know(x.media);
      desk.lesson(id, swapInto(l, x), "");
    } catch (e) {
      flashFail(e);
    }
  };
  const swapped = (x: Probe) => {
    const next = swapInto(l, x);
    const say = swapSay(l, next);
    desk.know(x.media);
    desk.lesson(id, next, "");
    if (say) flashText(say, "plain");
  };
  const put = (files: FileDoc[], key = "") => desk.lesson(id, { files: [...(main ? [main] : []), ...files] }, key);
  const move = (i: number, by: number) => {
    const next = [...extras];
    [next[i], next[i + by]] = [next[i + by]!, next[i]!];
    put(next);
  };
  return (
    <View style={{ gap: sp(20) }}>
      <Group title="這一堂的內容" hint={whyMain}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: sp(12), padding: sp(10), borderRadius: 18, backgroundColor: c.background }}>
          <Thumb lesson={l} media={m} w={104} />
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <Text bold lines={2}>
              {m ? TYPE[m.type] : main ? fileKind(main.type).label : "還沒有內容"}
            </Text>
            <Text variant="caption" tone="muted" lines={2}>
              {m ? [m.title && m.title !== l.title ? m.title : "", m.seconds ? clock(m.seconds) : ""].filter(Boolean).join("・") : main ? [main.name, sizeText(bytes(main)), main.url ?? ""].filter(Boolean).join("・") : "貼上網址或選檔案"}
            </Text>
            {m?.dead ? (
              <Text variant="caption" bold tone="danger">
                影片失效了：{m.dead}
              </Text>
            ) : null}
          </View>
        </View>
        {whyMain ? null : <Button size="small" variant="secondary" icon="ph-swap-bold" label={m || main ? "換成別的影片或檔案" : "放進影片或檔案"} onPress={() => setSwap(true)} />}
        {main && !m ? <RightsRow file={main} off={!!why} onChange={(x) => desk.lesson(id, { files: [x, ...extras] }, "")} /> : null}
        {whyMain || !(away || canLeave(m)) ? null : <SwitchRow label="直接在網站上播" sub="關掉的話，點了會開原本的網站" value={!away} onChange={(v) => void inApp(v)} />}
      </Group>
      <Group title="附件" hint={why ?? (extras.length ? `${extras.length} 個` : "講義、簡報、連結；影片和聲音請另外新增一筆")}>
        {extras.map((f, i) => (
          <Extra key={f.id} file={f} bytes={bytes(f)} first={i === 0} last={i === extras.length - 1} off={!!why} onName={(name) => put(extras.map((x) => (x.id === f.id ? { ...x, name } : x)), `l:${id}.files.${f.id}`)} onRights={(x) => put(extras.map((y) => (y.id === x.id ? x : y)))} onMove={(by) => move(i, by)} onDrop={() => put(extras.filter((x) => x.id !== f.id))} />
        ))}
        {why ? null : <Button size="small" variant="secondary" icon="ph-plus-bold" label="加檔案或連結" why={extras.length >= LIMITS.extras ? `最多附 ${LIMITS.extras} 個` : undefined} onPress={() => setAdd(true)} />}
      </Group>
      {swap ? <Source title="換成哪一個" onClose={() => setSwap(false)} onGot={swapped} /> : null}
      {add ? <ExtraSource left={LIMITS.extras - extras.length} onClose={() => setAdd(false)} onGot={(list) => put([...extras, ...list])} /> : null}
    </View>
  );
}

function Extra({ file, bytes, first, last, off, onName, onRights, onMove, onDrop }: { onRights: (f: FileDoc) => void; file: FileDoc; bytes: number; first: boolean; last: boolean; off: boolean; onName: (name: string) => void; onMove: (by: number) => void; onDrop: () => void }) {
  const { c, sp, tint } = useTheme();
  const [icon, color] = fileIcon(file.type);
  const [edit, setEdit] = useState(false);
  const [rights, setRights] = useState(false);
  return (
    <View style={{ borderRadius: 16, backgroundColor: c.background, paddingLeft: sp(12), paddingRight: sp(2), gap: sp(6) }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: sp(10) }}>
        <Icon name={icon} size={26} color={tint(color)} />
        <Press squeeze="row" disabled={off} label={`改「${file.name}」的名稱`} onPress={() => setEdit(true)} style={{ flex: 1, minWidth: 0, minHeight: 56, justifyContent: "center" }}>
          <Text lines={2}>{file.name}</Text>
          <Text variant="caption" tone="muted" lines={1}>
            {[fileKind(file.type).label, sizeText(bytes), file.look || file.save ? "資格另外設" : ""].filter(Boolean).join("・")}
          </Text>
        </Press>
        {off ? null : (
          <Menu
            label={`「${file.name}」的更多動作`}
            items={[
              { label: "改名稱", icon: "ph-pencil-simple-bold", onPress: () => setEdit(true) },
              { label: "誰可以預覽、下載", icon: "lock-closed-outline", onPress: () => setRights(true) },
              !first && { label: "往上移", icon: "ph-arrow-up-bold", onPress: () => onMove(-1) },
              !last && { label: "往下移", icon: "ph-arrow-down-bold", onPress: () => onMove(1) },
              { label: "拿掉", icon: "ph-trash-bold", danger: true, onPress: onDrop },
            ]}
          />
        )}
      </View>
      {edit ? (
        <View style={{ paddingRight: sp(10), paddingBottom: sp(12) }}>
          <Field label="名稱" value={file.name} onChange={onName} autoFocus max={LIMITS.title} onEnter={() => setEdit(false)} onBlur={() => setEdit(false)} />
        </View>
      ) : null}
      {rights ? <RightsSheet file={file} onChange={onRights} onClose={() => setRights(false)} /> : null}
    </View>
  );
}

const COURSE = "course";
/** 這個檔案自己的資格（杜杜龍 2026-12-31）：沒有另外設就照這門課的「誰能看」。連結沒有下載，只有預覽。 */
function RightsRow({ file, off, onChange }: { file: FileDoc; off: boolean; onChange: (f: FileDoc) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <SheetRow icon="lock-closed-outline" title="誰可以預覽、下載" subtitle={file.look || file.save ? "這個檔案另外設" : "照這門課的設定"} disabled={off} onPress={() => setOpen(true)} />
      {open ? <RightsSheet file={file} onChange={onChange} onClose={() => setOpen(false)} /> : null}
    </>
  );
}
function RightsSheet({ file, onChange, onClose }: { file: FileDoc; onChange: (f: FileDoc) => void; onClose: () => void }) {
  const { sp } = useTheme();
  const o = useOptions();
  const set = (k: "look" | "save", v: DownloadWho | typeof COURSE) => {
    const { [k]: _, ...rest } = file;
    onChange(v === COURSE || !v ? rest : { ...rest, [k]: v });
  };
  const same = { key: COURSE, label: "照這門課的設定" } as const;
  return (
    <BottomSheet title={file.name || "這個檔案"} subtitle="只改這一個檔案；按「發布」才生效" onClose={onClose}>
      <View style={{ gap: sp(14) }}>
        <Select label={file.kind === "link" ? "誰可以打開" : "誰可以預覽"} hint="直接在網站上打開來看" value={file.look ?? COURSE} options={[same, ...lookPicks(o?.ranks ?? [])]} onChange={(v) => set("look", v)} />
        {file.kind === "link" ? null : <Select label="誰可以下載" hint="拿走原始檔；能下載的人一定能預覽" value={file.save ?? COURSE} options={[same, ...downloadPicks(o?.ranks ?? [])]} onChange={(v) => set("save", v)} />}
      </View>
    </BottomSheet>
  );
}

/** 換影片或檔案：貼一個網址，或選一個檔案。 */
function Source({ title, onGot, onClose }: { title: string; onGot: (x: Probe) => void; onClose: () => void }) {
  return (
    <BottomSheet title={title} onClose={onClose}>
      <SourceBody onGot={onGot} />
    </BottomSheet>
  );
}
function SourceBody({ onGot }: { onGot: (x: Probe) => void }) {
  const { sp } = useTheme();
  const close = useSheetDismiss();
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const run = async (what: string, get: () => Promise<Probe>) => {
    setBusy(what);
    try {
      const x = await get();
      if (x.list) throw new Error("這是整份播放清單，請到「匯入」");
      close(() => onGot(x));
    } catch (e) {
      flashFail(e);
      setBusy(null);
    }
  };
  const [mux, setMux] = useState(false);
  const [depot, setDepot] = useState(false);
  const viewer = useViewer();
  const link = linksIn(url)[0];
  const read = (from: string) => void run("正在讀網址…", () => readLink(from));
  const pick = async () => {
    const [p] = await pickFiles();
    if (p) await run("正在上傳…", () => readFile(p, { onProgress: (r) => setBusy(`正在上傳 ${Math.round(r * 100)}%`) })).finally(p.forget);
  };
  return (
    <View style={{ gap: sp(12) }}>
      <Field kind="url" value={url} onChange={setUrl} placeholder="貼上 YouTube、乾淨世界或任何網址" autoFocus onEnter={() => link && read(link)} />
      <Button fullWidth label={busy ?? "用這個網址"} loading={!!busy} disabled={!link} onPress={() => link && read(link)} />
      <SheetRow icon="ph-upload-simple-bold" title="選檔案上傳" subtitle="聲音檔、PDF、簡報、圖片…" disabled={!!busy} onPress={() => void pick()} />
      {viewer && isSuper(viewer) ? <SheetRow icon="ph-film-strip-bold" title="從 Mux 影片庫挑" disabled={!!busy} onPress={() => setMux(true)} /> : null}
      <SheetRow icon="ph-folder-open-bold" title="從檔案庫挑" disabled={!!busy} onPress={() => setDepot(true)} />
      {depot ? <DepotSheet onPick={(f) => close(() => onGot(depotProbe(f)))} onClose={() => setDepot(false)} /> : null}
      {mux ? <MuxSheet onPick={read} onClose={() => setMux(false)} /> : null}
      <Hint>標題、日期、分享人、開始和結束的時間都會留著。換了影片，讚和留言會跟著影片走。</Hint>
    </View>
  );
}
/** 加附件：一次選很多個檔案，或貼很多個網址。 */
function ExtraSource(p: { left: number; onGot: (list: FileDoc[]) => void; onClose: () => void }) {
  return (
    <BottomSheet title="加檔案或連結" onClose={p.onClose}>
      <ExtraBody {...p} />
    </BottomSheet>
  );
}
function ExtraBody({ left, onGot }: { left: number; onGot: (list: FileDoc[]) => void }) {
  const { sp } = useTheme();
  const close = useSheetDismiss();
  const [text, setText] = useState("");
  const [depot, setDepot] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const run = async (get: () => Promise<FileDoc[]>) => {
    try {
      const list = (await get()).slice(0, left);
      if (list.length) close(() => onGot(list));
    } catch (e) {
      flashFail(e);
    } finally {
      setBusy(null);
    }
  };
  const links = linksIn(text).filter((u) => httpsUrl(u));
  const byLink = () =>
    run(async () => {
      setBusy("正在讀網址…");
      const got = await Promise.all(links.slice(0, left).map(readLink));
      // 影片當附件：留它原本的網址，點了開那支影片。
      return got.flatMap((x, i): FileDoc[] => (x.file ? [{ ...x.file, main: false }] : x.media ? [{ ...linkDoc(links[i]!, x.title), type: x.media.type === "gj" ? "ganjing" : "youtube" }] : []));
    });
  const pick = async () => {
    const got = await pickFiles({ many: true });
    const bad = got.map((p) => badExtra(p.name, p.type)).find(Boolean);
    const ok = got.filter((p) => !badExtra(p.name, p.type)).slice(0, left);
    if (bad) flashText(bad, "bad");
    if (!ok.length) return;
    await run(async () => {
      const out: FileDoc[] = [];
      for (const [i, p] of ok.entries()) out.push(fileDoc(await sendFile(p, { onProgress: (r) => setBusy(`正在上傳 ${ok.length > 1 ? `第 ${i + 1} 個 ` : ""}${Math.round(r * 100)}%`) }), false));
      return out;
    });
    for (const p of got) p.forget();
  };
  return (
    <View style={{ gap: sp(12) }}>
      <SheetRow icon="ph-upload-simple-bold" title="選檔案上傳" subtitle="可以一次選很多個" disabled={!!busy} onPress={() => void pick()} />
      <SheetRow icon="ph-folder-open-bold" title="從檔案庫挑" disabled={!!busy} onPress={() => setDepot(true)} />
      {depot ? <DepotSheet onPick={(f) => close(() => onGot([depotDoc(f, false)]))} onClose={() => setDepot(false)} /> : null}
      <Field kind="url" multiline rows={2} value={text} onChange={setText} placeholder="或貼上網址，一次貼很多個也可以" />
      <Button fullWidth label={busy ?? (links.length > 1 ? `加入 ${links.length} 個連結` : "加入連結")} loading={!!busy} disabled={!links.length} onPress={() => void byLink()} />
    </View>
  );
}
const linkDoc = (url: string, name: string): FileDoc => ({ id: studioId("f"), main: false, name: name || "連結", kind: "link", type: "web", key: null, hash: null, url: httpsUrl(url)!.toString(), size: 0, mime: "" });
