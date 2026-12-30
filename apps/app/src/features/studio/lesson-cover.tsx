/** 教材的封面：影片裡的某一格、自己選圖（一律 16:9）；沒有指定就用 AI 挑的。AI 挑的每一張都在後台「AI 挑封面」看，這裡不放（杜杜龍 2026-12-30）。 */
import { useEffect, useState } from "react";
import { View } from "react-native";
import { useApi } from "@kit/data";
import { useTheme } from "@kit/theme";
import { Button, CropSheet, flashFail, Icon, pickImages, Text } from "@kit/ui";
import type { LessonStill } from "@shared/still.ts";
import type { LessonDoc, MediaInfo } from "@shared/studio.ts";
import { clock } from "@shared/time.ts";
import { sendImage } from "./art.tsx";
import { CoverFrom } from "./cover-from.tsx";
import { Center, Tile } from "./cover-tile.tsx";
import { useDesk, useDoc } from "./desk.ts";
import { FramePicker } from "./frame-picker.tsx";
import { Group, Hint } from "./parts.tsx";
import { stale } from "./publish.ts";
import { lessonIcon, lessonPic, picOf } from "./pics.ts";

/** YouTube 自己就有四分之一、一半、四分之三的三張畫面：不用等，馬上看得到。 */
const QUARTERS = [1, 2, 3] as const;

export function LessonCover({ id }: { id: string }) {
  const l = useDoc((d) => d.lessons[id]);
  return l ? <Body id={id} l={l} /> : null;
}
function Body({ id, l }: { id: string; l: LessonDoc }) {
  const desk = useDesk();
  const { tint } = useTheme();
  const m = desk.media.use((x) => (l.media ? x[l.media] : undefined));
  const [frame, setFrame] = useState(false);
  const [uri, setUri] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const why = desk.whyLesson(id, "cover");
  const [icon, color] = lessonIcon(l, m);
  const put = (patch: Partial<LessonDoc>) => desk.lesson(id, patch, "");
  const from = l.start ?? 0;
  const long = (l.end ?? m?.seconds ?? 0) - from;
  const canFrame = m?.type === "youtube" || m?.type === "mux";
  const quarter = m?.type === "youtube" && m.seconds > 8 && !l.start && !l.end ? QUARTERS.map((n) => ({ sec: Math.floor((m.seconds * n) / 4), src: `https://i.ytimg.com/vi/${m.ref}/hq${n}.jpg` })) : [];
  const chosen = l.thumbSec !== null && !quarter.some((q) => q.sec === l.thumbSec);
  /** 選好的那一秒已經發布了：看伺服器抓好了沒。 */
  const sent = desk.steps.use((s) => s.base.lessons[id]?.thumbSec === l.thumbSec && s.base.lessons[id]?.media === l.media);
  const waits = canFrame && chosen && !l.cover && !lessonPic(l, m);
  const { data: still } = useApi<LessonStill>(waits && sent ? `/studio/lessons/${id}/still` : null, { fresh: 0, poll: 15 });
  const ready = still?.state === "done";
  useEffect(() => {
    if (ready) void desk.reload().then(() => stale(desk.id));
  }, [ready, desk]);
  const auto = !l.cover && l.thumbSec === null;
  const own = async () => {
    const [p] = await pickImages({ max: 2400 });
    if (p) setUri(p.uri);
  };
  const save = async (file: Blob) => {
    setBusy(true);
    try {
      put({ cover: (await sendImage("lesson", desk.id, file)).key });
    } catch (e) {
      flashFail(e);
    } finally {
      setBusy(false);
    }
  };
  const blank = (
    <Center>
      <Icon name={icon} size={30} color={tint(color)} />
    </Center>
  );
  return (
    <Group title="封面" hint={why}>
      {canFrame ? <Hint>如果你沒有在下方手動指定封面，AI 系統會自動挑選。</Hint> : null}
      <View style={{ flexDirection: "row", flexWrap: "wrap", margin: -4 }}>
        <Tile on={auto} label="自動" src={autoPic(l, m)} blank={blank} off={!!why} onPress={() => put({ cover: null, thumbSec: null })} />
        {quarter.map((q) => (
          <Tile key={q.sec} on={!l.cover && l.thumbSec === q.sec} label={clock(q.sec)} src={q.src} off={!!why} onPress={() => put({ cover: null, thumbSec: q.sec })} />
        ))}
        {canFrame ? <Tile on={!l.cover && chosen} label={chosen ? clock(l.thumbSec!) : "選某一秒"} busy={waits && sent && still?.state !== "fail"} src={chosen && !l.cover ? lessonPic(l, m) : null} icon="ph-film-strip-fill" off={!!why} onPress={() => setFrame(true)} /> : null}
        <Tile on={!!l.cover} label={l.cover ? "換別張圖" : "自己選圖"} src={l.cover ? picOf(l.cover) : null} icon="ph-image-bold" busy={busy} off={!!why} onPress={() => void own()} />
      </View>
      {chosen && !l.cover ? (
        <Text variant="caption" tone="muted">
          {!waits ? "課程頁和清單都是用這一格。" : !sent ? "發布之後，系統大約一分鐘內會把這一格換上去。" : still?.state === "fail" ? "這一格抓不到，請換前後幾秒再發布，或按「自己選圖」。" : still?.tries ? "這一格還沒抓到，系統會自動再試，最多大約一小時；不用等在這裡。" : "正在抓這一格，大約一分鐘，好了會自動換上去。"}
        </Text>
      ) : null}
      <CoverFrom look="button" start={m?.type === "audio" ? "person" : "lesson"} why={why} disabled={busy} onPick={(x) => setUri(x.whole ?? x.pic)} />
      {m?.type === "audio" && l.people.length ? <Button fullWidth size="small" variant="secondary" icon="ph-user-bold" label="改用分享人的照片" onPress={() => desk.open.set({ on: "lesson", id, tab: "people" })} /> : null}
      {frame && m ? <FramePicker media={m} at={l.thumbSec ?? from + Math.min(20, Math.floor(long / 2))} from={from} to={l.end ?? m.seconds} onPick={(sec) => put({ cover: null, thumbSec: sec })} onClose={() => setFrame(false)} /> : null}
      {uri ? <CropSheet title="框出封面" uri={uri} onDone={({ file }) => void save(file)} onClose={() => setUri(null)} /> : null}
    </Group>
  );
}
/** 不自己選的時候會是哪一張。 */
const autoPic = (l: LessonDoc, m: MediaInfo | undefined) => lessonPic({ ...l, cover: null, thumbSec: null }, m);
