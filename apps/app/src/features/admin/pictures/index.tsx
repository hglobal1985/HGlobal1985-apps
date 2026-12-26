/** 圖片畫質：傳上來的圖片、短影片要壓到多小。三種現成的選擇，要自己調數字的再打開。只影響之後傳的。 */
import { useMemo, useState, type ReactNode } from "react";
import { View } from "react-native";
import { api, useApi } from "@kit/data";
import { useTheme } from "@kit/theme";
import { ErrorView, Fold, FormBlock, lazyPart, SegmentTabs, SkeletonRows, Stepper, Text, type UndoInfo } from "@kit/ui";
import { CLOUD_LEVELS, type CloudPhoto, FORMATS, type Level, LEVEL_LABEL, levelOf, photoSay, PIC_PARTS, type PicPart, picturesText, type PictureRules, type PicturesPage, type UploadRules, VIDEO_LEVELS, videoLevel, videoSay } from "@shared/pictures.ts";
import { AdminScreen } from "../screen.tsx";
import { Cols } from "../setting/cols.tsx";
import { useDraft } from "../setting/draft.ts";
import { SaveBar } from "../setting/save-bar.tsx";

const Shrink = lazyPart(() => import("./shrink"));
const PATH = "/admin/pictures";
export default function Pictures() {
  const { data, fail, loading, reload } = useApi<PicturesPage>(PATH, { fresh: 0 });
  const from = useMemo(() => data && { value: data.value, ver: data.ver }, [data]);
  const d = useDraft<PictureRules, string>({ path: PATH, from, send: (value, ver) => api<PicturesPage & { undo: UndoInfo }>("PUT", PATH, { value, ver }) });
  const { value: v, live } = d;
  const course = (patch: Partial<UploadRules>) => d.set((old) => ({ ...old, course: { ...old.course, ...patch } }));
  const cloud = (patch: Partial<CloudPhoto>) => d.set((old) => ({ ...old, cloud: { ...old.cloud, ...patch } }));
  return (
    <AdminScreen code="pictures" onRefresh={reload} footer={d.dirty && v && live ? <SaveBar dirty saving={d.saving} error={d.error} save={d.save} drop={d.drop} note={picturesText(live, v)} /> : undefined}>
      {v ? (
        <>
          <Text tone="muted">圖片傳上來時會先壓小再存，網頁打開才快、也比較不佔空間。這裡決定壓到多小；已經存好的不會變。</Text>
          <Cols
            left={
              <FormBlock title="課程用的圖" hint="和寰宇繳作業共用同一份：這裡改，那邊也一起變。">
                {PIC_PARTS.map((p) => (
                  <Part key={p.key} p={p} v={v.course} set={course} />
                ))}
              </FormBlock>
            }
            right={
              <>
                <Cloud v={v.cloud} set={cloud} />
                <Video v={v.course} set={course} />
                <Shrink />
              </>
            }
          />
        </>
      ) : loading ? (
        <SkeletonRows />
      ) : (
        <ErrorView fail={fail!} onRetry={reload} />
      )}
    </AdminScreen>
  );
}
type Pick = Level | "own";
/** 三選一；數字和三種都不一樣時，多一格「自己調的」。 */
function Levels({ title, hint, now, say, onPick, children }: { title?: string; hint?: string; now: Level | null; say: string; onPick: (l: Level) => void; children: ReactNode }) {
  const { sp } = useTheme();
  const [open, setOpen] = useState(false);
  const options: { key: Pick; label: string }[] = (["small", "good", "best"] as const).map((key) => ({ key, label: LEVEL_LABEL[key] }));
  return (
    <View style={{ gap: sp(8) }}>
      {title ? <Text bold>{title}</Text> : null}
      <SegmentTabs<Pick> perRow={4} options={now ? options : [...options, { key: "own", label: "自己調的" }]} value={now ?? "own"} onChange={(l) => l !== "own" && onPick(l)} />
      <Text variant="callout">{say}</Text>
      {hint ? (
        <Text variant="caption" tone="muted">
          {hint}
        </Text>
      ) : null}
      <Fold title="自己調數字" open={open} onOpen={setOpen}>
        {children}
      </Fold>
    </View>
  );
}
function Part({ p, v, set }: { p: PicPart; v: UploadRules; set: (patch: Partial<UploadRules>) => void }) {
  const side = v[p.side];
  const quality = v[p.quality];
  return (
    <Levels title={p.title} hint={p.hint} now={levelOf(p.levels, [side, quality])} say={photoSay("jpeg", side, quality)} onPick={(l) => set({ [p.side]: p.levels[l][0], [p.quality]: p.levels[l][1] })}>
      <Stepper label="長邊最多幾點" value={side} min={p.min} max={4096} step={128} onChange={(n) => set({ [p.side]: n })} hint="越大越清楚，檔案也越大" />
      <Stepper label="畫質" value={quality} min={30} max={100} step={5} unit="%" onChange={(n) => set({ [p.quality]: n })} hint="85 以上肉眼幾乎看不出差別" />
    </Levels>
  );
}
function Cloud({ v, set }: { v: CloudPhoto; set: (patch: Partial<CloudPhoto>) => void }) {
  const { sp } = useTheme();
  const f = FORMATS[v.format];
  return (
    <FormBlock title="雲端檔案的照片" hint="會員從 LINE 或 App 放進來的照片。">
      <Levels now={levelOf(CLOUD_LEVELS, [v.maxSide, v.quality])} say={photoSay(v.format, v.maxSide, v.quality)} onPick={(l) => set({ maxSide: CLOUD_LEVELS[l][0], quality: CLOUD_LEVELS[l][1] })}>
        <Stepper label="長邊最多幾點" value={v.maxSide} min={1280} max={8192} step={256} onChange={(maxSide) => set({ maxSide })} />
        <Stepper label="畫質" value={v.quality} min={30} max={95} step={5} unit="%" onChange={(quality) => set({ quality })} />
      </Levels>
      <View style={{ gap: sp(8) }}>
        <Text bold>存成哪一種檔案</Text>
        <SegmentTabs options={(["avif", "webp", "jpeg"] as const).map((key) => ({ key, label: FORMATS[key].label }))} value={v.format} onChange={(format) => set({ format })} />
        <Text variant="callout">好處：{f.good}。</Text>
        <Text variant="callout" tone="muted">
          缺點：{f.bad}。
        </Text>
      </View>
    </FormBlock>
  );
}
function Video({ v, set }: { v: UploadRules; set: (patch: Partial<UploadRules>) => void }) {
  return (
    <FormBlock title="短影片" hint="寰宇繳作業的短影片，傳出去之前先在手機裡壓小。">
      <Levels now={videoLevel(v)} say={videoSay(v)} onPick={(l) => set(VIDEO_LEVELS[l])}>
        <SegmentTabs options={([480, 720, 1080] as const).map((n) => ({ key: String(n), label: `高 ${n}` }))} value={String(v.videoMaxHeight)} onChange={(n) => set({ videoMaxHeight: Number(n) as 720 })} />
        <Stepper label="每秒多少資料" value={v.videoKbps} min={500} max={8000} step={500} unit="kbps" onChange={(videoKbps) => set({ videoKbps })} hint="越多越清楚，傳也越久" />
        <Stepper label="每秒幾格" value={v.videoFps} min={15} max={60} step={5} unit="格" onChange={(videoFps) => set({ videoFps })} />
      </Levels>
    </FormBlock>
  );
}
