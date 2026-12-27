/** 新增內容的上半部：貼網址、選檔案、照片、錄音，和下面認出來的每一個。編輯畫面和管理中心的「＋」共用。 */
import { useEffect, useState } from "react";
import { View } from "react-native";
import { errorText, useApi } from "@kit/data";
import { useTheme } from "@kit/theme";
import { useViewer } from "@kit/session";
import { Field, flashText, Icon, IconButton, type IconName, Img, lazyPart, pickFiles, pickImages, Press, SwitchRow, Text, undoBar } from "@kit/ui";
import { canLeave } from "@shared/imports.ts";
import { fileKind } from "@shared/links.ts";
import { isSuper } from "@shared/member.ts";
import { sizeText } from "@shared/text.ts";
import { clock, dayText } from "@shared/time.ts";
import { ListRow } from "./imports/list-row.tsx";
import { canDrive, pickDrive, warmDrive } from "../files/google-drive";
import type { PickerKeys } from "../files/google-drive-types.ts";
import type { IntakeBox, Item } from "./intake-box.ts";
import { Hint } from "./parts.tsx";
import { canRecord } from "./record";
import { Recorder } from "./recorder.tsx";
import { Thumb } from "./thumb.tsx";

const MuxSheet = lazyPart(() => import("./mux-sheet"));
const DepotSheet = lazyPart(() => import("./depot-sheet"));

/** here＝這張卡現在有的影片和檔案（還沒發布的也算）；不知道要加進哪一張卡時不給。 */
export function IntakeList({ box, autoFocus, here = null }: { box: IntakeBox; autoFocus?: boolean; here?: ReadonlyMap<string, string> | null }) {
  const { c, sp } = useTheme();
  const [text, setText] = useState("");
  const [rec, setRec] = useState(false);
  const [mux, setMux] = useState(false);
  const [depot, setDepot] = useState(false);
  const inApp = box.inApp.use();
  const viewer = useViewer();
  const items = box.items.use();
  const drive = useApi<{ picker: PickerKeys | null }>(canDrive() ? "/imports/picker" : null, { fresh: 3600 }).data?.picker ?? null;
  useEffect(() => {
    if (drive) void warmDrive().catch(() => undefined);
  }, [drive]);
  const ok = items.filter((x) => x.state === "ok").length;
  const busy = items.filter((x) => x.state === "wait" || x.state === "busy").length;
  return (
    <View style={{ gap: sp(12) }}>
      <View style={{ borderWidth: 2, borderStyle: "dashed", borderColor: c.accent, borderRadius: 20, padding: sp(12), gap: sp(10), backgroundColor: c.accentSoft }}>
        <Field label="貼上網址" kind="url" taken={{ on: items.some((x) => x.link), clear: () => undoBar("已清除貼上的網址", box.unpaste()) }} multiline rows={2} value={text} autoFocus={autoFocus} placeholder="一次貼很多個也可以，會自動認出是什麼" onChange={(v) => setText(box.paste(v))} />
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: sp(8) }}>
          <Way icon="ph-file-text-fill" label="選檔案" onPress={async () => box.files(await pickFiles({ many: true }))} />
          <Way icon="ph-image-bold" label="照片" onPress={async () => box.files(await pickImages({ many: true, max: 2560 }))} />
          <Way icon="ph-folder-open-fill" label="檔案庫" onPress={() => setDepot(true)} />
          {drive ? <Way icon="ph-google-logo-bold" label="雲端硬碟" onPress={() => void pickDrive(drive).then((l) => box.cloud(l), (e) => flashText(errorText(e), "bad"))} /> : null}
          {canRecord() ? <Way icon="ph-microphone-fill" label="錄音" onPress={() => setRec(true)} /> : null}
          {viewer && isSuper(viewer) ? <Way icon="ph-film-strip-fill" label="Mux" onPress={() => setMux(true)} /> : null}
        </View>
      </View>
      {items.length ? (
        <>
          <Text bold>{busy ? `正在讀取，還有 ${busy} 個…` : `認出 ${ok} 個${items.length > ok ? `，${items.length - ok} 個讀不到` : ""}`}</Text>
          {items.map((x) => (x.plan ? <ListRow key={x.key} x={x} plan={x.plan} box={box} here={here} /> : <Row key={x.key} x={x} box={box} />))}
          {items.some((x) => canLeave(x.got?.probe.media)) ? <SwitchRow label="影片直接在網站上播" sub="關掉的話，點了會開原本的網站" value={inApp} onChange={(v) => box.inApp.set(v)} /> : null}
        </>
      ) : (
        <Hint>YouTube、乾淨世界、Google 雲端、一般網頁都可以；貼播放清單就一次加整份，之後有新的也會自動加。影片會自動帶出標題、長度、封面、日期和分享人；檔案用檔名當標題。加進去之後都還可以改。</Hint>
      )}
      {mux ? <MuxSheet onPick={(ref) => box.paste(ref)} onClose={() => setMux(false)} /> : null}
      {depot ? <DepotSheet onPick={(f) => box.depot(f)} onClose={() => setDepot(false)} /> : null}
      {rec ? <Recorder onDone={(p) => box.files([p])} onClose={() => setRec(false)} /> : null}
    </View>
  );
}
function Way({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  const { c, sz } = useTheme();
  return (
    <Press onPress={onPress} style={{ flexGrow: 1, flexBasis: "30%", minHeight: sz(64), borderRadius: 16, backgroundColor: c.surface, alignItems: "center", justifyContent: "center", gap: 3 }}>
      <Icon name={icon} size={24} color={c.accentText} />
      <Text variant="callout" bold>
        {label}
      </Text>
    </Press>
  );
}
function Row({ x, box }: { x: Item; box: IntakeBox }) {
  const { c, sz, sp } = useTheme();
  const l = x.got?.lesson;
  const m = x.got?.probe.media ?? undefined;
  const kind = m ? { youtube: "YouTube 影片", mux: "影片", gj: "乾淨世界影片", audio: "聲音", clip: "影片" }[m.type] : fileKind(x.got?.probe.file?.type ?? "file").label;
  const same = x.got?.probe.same.filter((s, i, all) => all.findIndex((o) => o.path === s.path) === i) ?? [];
  const facts = l ? [kind, sizeText(x.got?.probe.file?.size ?? 0), m?.seconds ? clock(m.seconds) : "", l.people.map((p) => p.name).join("、"), l.on ? dayText(l.on) : ""].filter(Boolean).join("・") : "";
  const row = (
    <View style={{ flexDirection: "row", alignItems: "center", gap: sp(10), padding: sp(8), borderRadius: 16, backgroundColor: c.surface, borderWidth: 1, borderColor: x.state === "bad" ? c.danger : c.border, opacity: x.on ? 1 : 0.5 }}>
      <Press squeeze="row" disabled={x.state !== "ok"} role="checkbox" aria-checked={x.on} onPress={() => box.flip(x.key)} label={l?.title || x.name} style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: sp(10) }}>
        {l && !x.pic ? <Thumb lesson={l} media={m} w={76} /> : x.pic ? <View style={{ width: sz(76) }}><Img src={x.pic} w={160} radius={11} ratio={16 / 9} /></View> : <View style={{ width: sz(76), height: sz(43), borderRadius: 11, backgroundColor: c.surfaceMuted }} />}
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text bold lines={2} style={{ lineHeight: 20 }}>
            {l?.title || x.name}
          </Text>
          <Text variant="caption" lines={x.state === "bad" ? 4 : 2} tone={x.state === "bad" ? "danger" : "muted"}>
            {x.state === "bad" ? x.why : x.state === "ok" ? facts : x.state === "busy" && x.ratio > 0 ? `上傳中 ${Math.round(x.ratio * 100)}%` : "讀取中…"}
          </Text>
          {same.length ? (
            <Text variant="caption" tone="warning" lines={2}>
              已經放在{same.slice(0, 2).map((s) => `《${s.title}》`).join("、")}
              {same.length > 2 ? `等 ${same.length} 張卡` : ""}，照樣可以加
            </Text>
          ) : null}
          {x.state === "busy" && x.ratio > 0 ? (
            <View style={{ height: 4, borderRadius: 2, backgroundColor: c.track, marginTop: 4 }}>
              <View style={{ height: 4, borderRadius: 2, backgroundColor: c.accent, width: `${Math.round(x.ratio * 100)}%` }} />
            </View>
          ) : null}
        </View>
        {x.state === "ok" ? <Icon name={x.on ? "ph-check-circle-fill" : "ph-circle"} size={26} color={x.on ? c.accent : c.textMuted} /> : null}
      </Press>
      {x.state === "bad" ? <IconButton icon="ph-arrow-clockwise-bold" size={20} label="再試一次" onPress={() => box.retry(x.key)} /> : null}
      {x.state === "ok" ? null : <IconButton icon="ph-x-bold" size={18} label={`拿掉${x.name}`} onPress={() => box.remove(x.key)} />}
    </View>
  );
  if (!x.folder || x.state !== "ok") return row;
  return (
    <View style={{ gap: sp(6) }}>
      {row}
      <Press squeeze="row" onPress={() => box.unfold(x.key)} style={{ flexDirection: "row", alignItems: "center", gap: sp(8), minHeight: sz(48), borderRadius: 12, backgroundColor: c.accentSoft, paddingHorizontal: sp(12) }}>
        <Icon name="ph-folder-open-fill" size={20} color={c.accentText} />
        <Text variant="callout" bold tone="accent" style={{ flex: 1 }}>
          改成把裡面的檔案一個一個加進來
        </Text>
        <Icon name="chevron-forward" size={18} color={c.accentText} />
      </Press>
    </View>
  );
}
