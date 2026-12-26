/** 教材的封面：自動、影片裡的某一格、自己選圖（一律 16:9）。 */
import { type ReactNode, useState } from "react";
import { View } from "react-native";
import { errorText } from "@kit/data";
import { useTheme } from "@kit/theme";
import { CropSheet, flashText, Icon, Img, Loading, pickImages, Press, Text, type IconName } from "@kit/ui";
import type { LessonDoc, MediaInfo } from "@shared/studio.ts";
import { clock } from "@shared/time.ts";
import { sendImage } from "./art.tsx";
import { CoverFrom } from "./cover-from.tsx";
import { useDesk, useDoc } from "./desk.ts";
import { FramePicker } from "./frame-picker.tsx";
import { Group } from "./parts.tsx";
import { FacePhotos } from "./people.tsx";
import { lessonIcon, lessonPic, picOf } from "./pics.ts";

/** YouTube 自己就有四分之一、一半、四分之三的三張畫面：不用等，馬上看得到。 */
const QUARTERS = [1, 2, 3] as const;

export function LessonCover({ id }: { id: string }) {
  const desk = useDesk();
  const { tint } = useTheme();
  const l = useDoc((d) => d.lessons[id]);
  const m = desk.media.use((x) => (l?.media ? x[l.media] : undefined));
  const [frame, setFrame] = useState(false);
  const [uri, setUri] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (!l) return null;
  const why = desk.whyLesson(id, "cover");
  const [icon, color] = lessonIcon(l, m);
  const put = (patch: Partial<LessonDoc>) => desk.lesson(id, patch, "");
  const from = l.start ?? 0;
  const long = (l.end ?? m?.seconds ?? 0) - from;
  const canFrame = m?.type === "youtube" || m?.type === "mux";
  const quarter = m?.type === "youtube" && m.seconds > 8 && !l.start && !l.end ? QUARTERS.map((n) => ({ sec: Math.floor((m.seconds * n) / 4), src: `https://i.ytimg.com/vi/${m.ref}/hq${n}.jpg` })) : [];
  const chosen = l.thumbSec !== null && !quarter.some((q) => q.sec === l.thumbSec);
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
      flashText(errorText(e), "bad");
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
    <Group title="封面" hint={why ?? (canFrame ? "點一張就換" : undefined)}>
      <View style={{ flexDirection: "row", flexWrap: "wrap", margin: -4 }}>
        <Tile on={auto} label="自動" src={autoPic(l, m)} blank={blank} off={!!why} onPress={() => put({ cover: null, thumbSec: null })} />
        {quarter.map((q) => (
          <Tile key={q.sec} on={!l.cover && l.thumbSec === q.sec} label={clock(q.sec)} src={q.src} off={!!why} onPress={() => put({ cover: null, thumbSec: q.sec })} />
        ))}
        {canFrame ? <Tile on={!l.cover && chosen} label={chosen ? clock(l.thumbSec!) : "選某一秒"} src={chosen && !l.cover ? lessonPic(l, m) : null} icon="ph-film-strip-fill" off={!!why} onPress={() => setFrame(true)} /> : null}
        <Tile on={!!l.cover} label={l.cover ? "換別張圖" : "自己選圖"} src={l.cover ? picOf(l.cover) : null} icon="ph-image-bold" busy={busy} off={!!why} onPress={() => void own()} />
      </View>
      {chosen && !l.cover ? (
        <Text variant="caption" tone="muted">
          發布之後，系統大約一分鐘內會把這一格換上去。
        </Text>
      ) : null}
      <CoverFrom look="button" start={m?.type === "audio" ? "person" : "lesson"} why={why} disabled={busy} onPick={(x) => setUri(x.whole ?? x.pic)} />
      {m?.type === "audio" ? l.people.map((p) => <FacePhotos key={p.id || p.member || p.name} p={p} />) : null}
      {frame && m ? <FramePicker media={m} at={l.thumbSec ?? from + Math.min(20, Math.floor(long / 2))} from={from} to={l.end ?? m.seconds} onPick={(sec) => put({ cover: null, thumbSec: sec })} onClose={() => setFrame(false)} /> : null}
      {uri ? <CropSheet title="框出封面" uri={uri} onDone={({ file }) => void save(file)} onClose={() => setUri(null)} /> : null}
    </Group>
  );
}
type TileProps = { on: boolean; label: string; src: string | null; /** 沒有圖的時候放的圖示。 */ icon?: IconName; blank?: ReactNode; busy?: boolean; off: boolean; onPress: () => void };
function Tile({ on, label, src, icon, blank, busy, off, onPress }: TileProps) {
  const { c } = useTheme();
  return (
    <View style={{ width: "33.333%", padding: 4 }}>
      <Press role="radio" aria-checked={on} label={`封面：${label}`} disabled={off} onPress={onPress} style={{ borderRadius: 15, padding: 3, borderWidth: 2.5, borderColor: on ? c.accent : c.surface }}>
        <Img src={src} w={130} ratio={16 / 9} radius={10} fallback={blank ?? <Center>{icon ? <Icon name={icon} size={24} color={c.textMuted} /> : null}</Center>}>
          {busy ? (
            <Center>
              <Loading />
            </Center>
          ) : null}
        </Img>
        <Text variant="caption" bold={on} center lines={1} tone={on ? "accent" : "muted"} style={{ paddingTop: 3 }}>
          {label}
        </Text>
      </Press>
    </View>
  );
}
/** 不自己選的時候會是哪一張。 */
const autoPic = (l: LessonDoc, m: MediaInfo | undefined) => lessonPic({ ...l, cover: null, thumbSec: null }, m);
const Center = ({ children }: { children: ReactNode }) => <View style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0, alignItems: "center", justifyContent: "center" }}>{children}</View>;
