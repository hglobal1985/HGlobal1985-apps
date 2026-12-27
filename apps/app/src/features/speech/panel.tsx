/**
 * 逐字稿：讀、點一句跳過去、找一句話、複製、下載、改錯字。課程頁、檔案頁用 lazyPart 放：
 *   const SpeechPanel = lazyPart(() => import("@/features/speech/panel"));
 *   <SpeechPanel kind="lesson" id={教材} on={課程編號} title={標題} path={這一筆的網址} />
 *   <SpeechPanel kind="file" id={檔案} title={檔名} path={`/f/${檔案}`} track={播放器裡的 key} onSeek={(秒) => 從這裡播} />
 */
import { useState } from "react";
import { View } from "react-native";
import { useApi } from "@kit/data";
import { useTheme } from "@kit/theme";
import { Button, Card, confirmAsk, copyText, EmptyState, ErrorView, Field, lazyPart, Menu, Press, ProgressBar, saveFile, shareLink, SkeletonRows, Text } from "@kit/ui";
import { type Speech, type SpeechLine, SPEECH_STATE, speechBusy, speechParagraphs, speechText } from "@shared/speech.ts";
import { player, playing } from "@/features/play/player/store";
import { SpeechHits, SpeechLines } from "./lines.tsx";
import { resize, SIZES, textSize } from "./size.ts";
import { act, type SpeechOf, speechPath } from "./part.ts";

const FixSheet = lazyPart(() => import("./fix-sheet"));
export type SpeechPanelProps = SpeechOf & {
  title: string;
  /** 分享出去的網址。 */
  path: string;
  /** 教材在哪一門課打開的。 */
  on?: string;
  /** 播放器裡是哪一個（playing.track.key）；教材不用給。 */
  track?: string;
  /** 從這一秒開始播；教材不用給。 */
  onSeek?: (sec: number) => void;
};
export default function SpeechPanel({ kind, id, title, path, on, track = `${kind}:${id}`, onSeek }: SpeechPanelProps) {
  const at: SpeechOf = { kind, id };
  const { data: s, fail, loading, reload } = useApi<Speech>(speechPath(at));
  // 正在轉的時候每 15 秒看一次；轉好就停。
  useApi<Speech>(speechBusy(s?.state) ? speechPath(at) : null, { poll: 15 });
  const live = playing.use((x) => x.on && x.track?.key === track);
  const say = (sec: number): void => {
    if (onSeek) onSeek(sec);
    else if (kind === "lesson") void player.openLesson(id, { on, sec, say: "跳到這一句" });
    else if (live) player.seek(sec);
  };
  if (loading && !s) return <SkeletonRows count={4} />;
  if (!s) return <ErrorView compact fail={fail!} onRetry={reload} />;
  return (
    <View style={{ gap: 14 }}>
      <Making at={at} s={s} />
      {s.lines.length ? <Reader at={at} s={s} live={live} say={say} title={title} path={path} /> : null}
    </View>
  );
}

/** 還沒做、正在做、停下來了：做到哪裡、可以按什麼。做好了就不顯示。 */
function Making({ at, s }: { at: SpeechOf; s: Speech }) {
  const { sp } = useTheme();
  const [busy, setBusy] = useState(false);
  if (s.state === "done") return s.lines.length ? null : <EmptyState compact icon="ph-closed-captioning" title="這裡面沒有講話" body="AI 從頭聽完了，沒有聽到人在講話。" />;
  const start = async () => {
    setBusy(true);
    await act(at, "POST", "/start", {}, at.kind === "file" ? "開始轉了，可以先去做別的事" : "排到最前面了");
    setBusy(false);
  };
  const used = s.minutes ? (s.minutes.left > 0 ? `今天還可以轉 ${Math.floor(s.minutes.left)} 分鐘，不夠的明天自動接著轉。` : `今天的 ${s.minutes.limit} 分鐘用完了，按了會從明天開始轉。`) : "";
  if (s.state === "none" && !s.lines.length)
    return (
      <EmptyState
        compact
        icon="ph-closed-captioning"
        title="還沒有逐字稿"
        body={s.can.run ? `AI 可以把裡面講的話變成文字，之後就能找一句話、點一句跳過去。${used}` : s.note || "做好以後，講過的話都會在這裡，點一句就能跳過去。"}
        action={s.can.run ? <Button icon="ph-closed-captioning" label="轉成逐字稿" loading={busy} onPress={() => void start()} /> : undefined}
      />
    );
  const going = speechBusy(s.state);
  return (
    <Card gap={8}>
      <Text bold>{s.state === "sound" ? "先拿影片的聲音，拿到就開始轉" : going ? (s.total ? `正在轉成文字：${s.ready}／${s.total} 分鐘` : SPEECH_STATE[s.state]) : s.lines.length ? "還有一部分沒轉好" : "這次沒有轉成"}</Text>
      {s.total ? <ProgressBar value={s.ready / s.total} label="轉好幾成" /> : null}
      <Text variant="callout" tone="muted">
        {[s.note, going ? "可以先離開這一頁，轉好會留在這裡。" : ""].filter(Boolean).join("；")}
      </Text>
      {!going && s.can.run ? (
        <View style={{ marginTop: sp(4) }}>
          <Button fullWidth variant="secondary" icon="refresh" label={s.state === "failed" ? "再試一次" : "接著轉"} loading={busy} onPress={() => void start()} />
        </View>
      ) : null}
    </Card>
  );
}

function Reader({ at, s, live, say, title, path }: { at: SpeechOf; s: Speech; live: boolean; say: (sec: number) => void; title: string; path: string }) {
  const { sp } = useTheme();
  const [q, setQ] = useState("");
  const [fixing, setFixing] = useState(false);
  const [follow, setFollow] = useState(false);
  const [open, setOpen] = useState<SpeechLine[] | null>(null);
  const may = s.can.edit || s.can.suggest;
  const redo = async () => {
    const cost = s.minutes ? "會用到今天的分鐘。" : "";
    if (await confirmAsk("從頭再轉一次？", `現在的字會被新轉出來的蓋掉，改過的錯字也會不見。${cost}`, "從頭再轉")) void act(at, "POST", "/start", { again: true }, "重新開始轉了");
  };
  return (
    <View style={{ gap: sp(12) }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: sp(4) }}>
        <View style={{ flex: 1 }}>
          <Field kind="search" value={q} onChange={setQ} placeholder="找一句話" />
        </View>
        <Menu
          label="逐字稿的更多動作"
          items={[
            { label: "複製全部的字", icon: "copy-outline", onPress: () => void copyText(speechParagraphs(s.lines).map(speechText).join("\n\n"), "已複製逐字稿") },
            { label: "下載文字檔", sub: "每一段前面有時間", icon: "download-outline", onPress: () => void saveFile(`${speechPath(at)}/text.txt`, `${title}－逐字稿.txt`) },
            { label: "分享", icon: "share-outline", onPress: () => void shareLink({ title: `${title}（有逐字稿）`, url: path }) },
            at.kind === "file" && s.can.run && (s.hidden ? { label: "給看得到檔案的人看", icon: "eye-outline", onPress: () => void act(at, "PUT", "", { on: true }, "大家看得到逐字稿了") } : { label: "逐字稿只給自己看", icon: "eye-off-outline", onPress: () => void act(at, "PUT", "", { on: false }, "只有你看得到逐字稿了") }),
            s.can.run && s.can.edit && { label: "從頭再轉一次", icon: "refresh-outline", why: speechBusy(s.state) ? "正在轉，轉好才能重做" : undefined, onPress: () => void redo() },
          ]}
        />
      </View>
      {q.trim() ? (
        <SpeechHits lines={s.lines} start={s.start} q={q.trim()} onSay={say} />
      ) : (
        <>
          <View style={{ flexDirection: "row", alignItems: "center", gap: sp(8) }}>
            <Text variant="callout" tone="muted" style={{ flex: 1 }}>
              {fixing ? "點有錯字的那一段" : s.hidden ? "只有你看得到。點一句，從那裡開始播" : "點一句，從那裡開始播"}
            </Text>
            {fixing ? null : <Sizes />}
            {live && !fixing ? <Button size="small" variant={follow ? "primary" : "secondary"} label={follow ? "跟著捲動中" : "跟著捲動"} onPress={() => setFollow(!follow)} /> : null}
            {may ? <Button size="small" variant={fixing ? "primary" : "secondary"} icon={fixing ? "checkmark" : "ph-pencil-line"} label={fixing ? "改好了" : s.can.edit ? "改字" : "幫忙改錯字"} onPress={() => setFixing(!fixing)} /> : null}
          </View>
          <SpeechLines lines={s.lines} start={s.start} live={live} follow={follow && !fixing} onSay={say} onFix={fixing ? setOpen : null} />
        </>
      )}
      {open ? <FixSheet at={at} s={s} p={open} onSay={say} onClose={() => setOpen(null)} /> : null}
    </View>
  );
}
/** 字小一點、大一點。 */
function Sizes() {
  const { sz } = useTheme();
  const px = textSize.use();
  return (
    <View style={{ flexDirection: "row" }}>
      {([-1, 1] as const).map((step) => {
        const end = px === (step < 0 ? SIZES[0] : SIZES.at(-1));
        return (
          <Press key={step} label={step < 0 ? "字小一點" : "字大一點"} disabled={end} onPress={() => resize(step)} style={{ width: sz(44), minHeight: sz(44), alignItems: "center", justifyContent: "center", opacity: end ? 0.35 : 1 }}>
            <Text bold tone="accent" style={{ fontSize: step < 0 ? 15 : 20 }}>
              {step < 0 ? "A−" : "A＋"}
            </Text>
          </Press>
        );
      })}
    </View>
  );
}
