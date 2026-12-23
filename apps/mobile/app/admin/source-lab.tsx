import { useLocalSearchParams } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { Platform, Pressable, StyleSheet, View } from "react-native";
import { api, OUTSIDE_NAME, type OutsideVideo, type Playback } from "@/api/client";
import { EmbedFrame } from "@/features/locker/embed-frame";
import { canUseSuperPage } from "@/features/perm/access";
import { engine } from "@/features/player/engine";
import { formatClock, playbackFingerprint, trackMode, type Track } from "@/features/player/engine.types";
import { LessonStage } from "@/features/player/lesson-stage";
import { usePlayer } from "@/features/player/use-player";
import { runChecks, segmentTrack, type CheckRow } from "@/features/source-lab/auto-check";
import { useSession } from "@/state/session";
import { useTheme } from "@/theme/theme";
import { space } from "@/theme/tokens";
import { AppText, Button, Card, EmptyState, Field, Icon, LoadingView, NoticeBox, Screen } from "@/ui";
import { flashText } from "@/ui/flash-notice";
import { SafeImage } from "@/ui/safe-image";
import { SegmentTabs } from "@/ui/segment-tabs";
import { StageFrame } from "@/ui/stage-frame";

const PAGE = "/admin/source-lab";
/** 公開的樣本影片，杜杜龍還沒貼自己的網址也能先試。 */
const SAMPLES = [
  // YouTube 和乾淨世界這兩個是同一則新聞影片，方便直接比對。
  { label: "YouTube", url: "https://www.youtube.com/watch?v=mG9_6GIWchY" },
  { label: "乾淨世界", url: "https://www.ganjingworld.com/video/1j37ukefsce1wC8BtDPJYWSWO1uh1c" },
  { label: "Google 雲端硬碟", url: "https://drive.google.com/file/d/1QZr02aKxEH2pHIOS_qub0CKXLKtLevfF/view" },
  { label: "Odysee 已轉檔", url: "https://odysee.com/@amybient:e/dawnyoga:6" },
  { label: "Odysee 沒轉檔", url: "https://odysee.com/@sushianddesserts:f/salmon-sushi-roll-recipe-how-to-make-2:e" },
];
/** 「1:30」「1:02:03」「90」→ 秒；看不懂回 null。 */
const toSec = (s: string): number | null => {
  const p = s.trim().split(/[:：]/);
  return s.trim() && p.length <= 3 && p.every((x) => /^\d+$/.test(x)) ? p.reduce((a, x) => a * 60 + Number(x), 0) : null;
};

/** 站外影片 → 全站播放器的播放軌（和課程教材同一個播放器）。 */
function trackOf(v: OutsideVideo, url: string): Track | null {
  const cut = { start: null, end: null };
  const playback: Playback | null = v.source === "youtube" ? { kind: "youtube", videoId: v.id, ...cut } : v.hls ? { kind: "hls", url: v.hls, ...cut } : v.file ? { kind: "video", url: v.file, ...cut } : null;
  if (!playback) return null;
  return {
    key: `lab:${v.id}`,
    fp: playbackFingerprint(playback),
    courseId: "lab",
    lessonId: v.id,
    title: v.title,
    subtitle: `影片來源測試．${OUTSIDE_NAME[v.source]}`,
    mode: trackMode(playback),
    playback,
    artwork: v.poster,
    cover: v.poster,
    ownArt: !!v.poster,
    frame: v.poster ?? undefined,
    origin: { href: `${PAGE}?u=${encodeURIComponent(url)}`, captions: v.captions?.url ?? null },
  };
}

/**
 * 設定 › 匯入同步 › 影片來源測試（杜杜龍 2026-12-23，短期測試用，只有超級管理員）：
 * 貼乾淨世界、Odysee 影片網址（YouTube、Google 雲端硬碟是拿來比對的），直接用「行動大學播放器」（和課程頁同一個 LessonStage）試播，並可切換官方播放器比較。
 * 只試播，不存任何資料；杜杜龍決定全面使用後，才把這兩種來源接到新增教材與匯入。
 */
export default function SourceLabScreen() {
  const { member } = useSession();
  const { c } = useTheme();
  const params = useLocalSearchParams<{ u?: string }>();
  const allowed = canUseSuperPage(member, "admin/source-lab");
  const s = usePlayer();
  const [url, setUrl] = useState(typeof params.u === "string" ? params.u : "");
  const [loaded, setLoaded] = useState<{ url: string; v: OutsideVideo } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<"own" | "official">("own");
  const [officialOn, setOfficialOn] = useState(false);
  const [rows, setRows] = useState<CheckRow[]>([]);
  const [testing, setTesting] = useState(false);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const track = useMemo(() => (loaded ? trackOf(loaded.v, loaded.url) : null), [loaded]);

  const load = async (u: string) => {
    if (!u.trim()) return setError("請先貼上影片網址");
    setBusy(true);
    setError(null);
    try {
      const v = await api<OutsideVideo>("GET", `/admin/source-lab?url=${encodeURIComponent(u.trim())}`);
      if (engine.getSnapshot().track?.courseId === "lab" && engine.getSnapshot().track?.lessonId !== v.id) engine.close();
      setLoaded({ url: u.trim(), v });
      setMode(trackOf(v, u) ? "own" : "official");
      setOfficialOn(false);
      setRows([]);
      setFrom("");
      setTo("");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  // 從小視窗按「放大」回來：網址帶著原本的影片，自動載入。
  useEffect(() => {
    if (allowed && typeof params.u === "string" && params.u) void load(params.u);
  }, [allowed, params.u]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!allowed)
    return (
      <Screen header={false}>
        <EmptyState icon="lock-closed-outline" title="只有超級管理員可以使用影片來源測試" />
      </Screen>
    );

  const v = loaded?.v ?? null;
  const playing = mode === "own" && !!track && s.track?.key === track.key;
  const pick = (m: "own" | "official") => {
    if (m === "official" && s.track?.courseId === "lab") engine.close(); // 兩個播放器不可以同時出聲
    setMode(m);
    setOfficialOn(false);
  };
  const start = () => (mode === "own" && track ? void engine.request(track) : setOfficialOn(true));
  const check = async () => {
    if (!track || testing) return;
    setRows([]);
    setTesting(true);
    try {
      await runChecks(track, v?.seconds ?? null, (r) => setRows((old) => [...old.filter((x) => x.key !== r.key), r]));
    } finally {
      setTesting(false);
    }
  };
  const cut = () => {
    const a = toSec(from);
    const b = toSec(to);
    if (!track || a === null || b === null || b <= a) return flashText("請填開始和結束時間，例如 1:30 和 2:00");
    void engine.request(segmentTrack(track, a, b));
  };

  const idle = (
    <StageFrame>
      {v?.poster ? <SafeImage source={{ uri: v.poster }} resizeMode="contain" style={StyleSheet.absoluteFill} accessibilityLabel={v.title} /> : null}
      <Pressable accessibilityRole="button" accessibilityLabel="播放" onPress={start} style={styles.play}>
        <Icon name="play-circle" size={64} color="#fff" />
      </Pressable>
    </StageFrame>
  );
  const stage = !v ? undefined : mode === "official" && officialOn ? (
    <StageFrame>
      <EmbedFrame url={`${v.embed}?${v.source === "odysee" ? "autoplay=true" : "autoplay=1"}`} title={v.title} />
    </StageFrame>
  ) : (
    <LessonStage stage={playing && track ? { key: track.key, audio: false } : null} idle={idle} />
  );

  return (
    <Screen header={false} stage={stage}>
      <AppText variant="callout" tone="muted">
        短期測試用，只有超級管理員看得到。貼上乾淨世界、Odysee、YouTube 或 Google 雲端硬碟的影片網址就能試播，不會存進任何課程。
      </AppText>
      <Field label="影片網址" value={url} onChange={setUrl} placeholder="https://…" />
      {error ? <NoticeBox tone="danger" text={error} /> : null}
      <Button label="載入影片" icon="download-outline" loading={busy} onPress={() => void load(url)} fullWidth />
      <View style={{ gap: space.sm }}>
        <AppText variant="caption" tone="muted">或按樣本直接比對（YouTube 和乾淨世界是同一支影片）：</AppText>
        <View style={styles.samples}>
          {SAMPLES.map((x) => (
            <View key={x.url} style={styles.sample}>
              <Button variant={loaded?.url === x.url ? "primary" : "secondary"} label={x.label} onPress={() => (setUrl(x.url), void load(x.url))} disabled={busy} fullWidth />
            </View>
          ))}
        </View>
      </View>
      {busy && !v ? <LoadingView /> : null}
      {v ? (
        <>
          <Card style={{ gap: space.sm }}>
            <AppText variant="headline">{v.title}</AppText>
            <AppText variant="callout" tone="muted">
              {[OUTSIDE_NAME[v.source], v.seconds ? `長度 ${formatClock(v.seconds)}` : "", v.width && v.height ? `${v.height > v.width ? "直式" : "橫式"} ${v.width}×${v.height}` : ""].filter(Boolean).join("．")}
            </AppText>
            <SegmentTabs options={[{ key: "own", label: "行動大學播放器", off: track ? undefined : (v.note ?? "這支影片不能用行動大學播放器") }, { key: "official", label: "官方播放器" }]} value={mode} onChange={pick} />
            {v.note ? <NoticeBox tone="warning" text={v.note} /> : null}
            {v.source === "ganjing" && mode === "own" ? <AppText variant="caption" tone="muted">{v.captions ? `字幕：乾淨世界的「${v.captions.label}」，播放時套用你在「設定 › 字幕設定」選的字體、大小、顏色。` : "字幕：乾淨世界還沒有這支影片的字幕。"}</AppText> : null}
            {mode === "official" ? <AppText variant="caption" tone="muted">官方播放器的按鈕、時間軸是對方網站的；裁切、倍速記憶、縮成小視窗、鎖螢幕繼續播都不能用。</AppText> : null}
          </Card>
          <Card style={{ gap: space.sm }}>
            <AppText variant="headline">自動檢測</AppText>
            <AppText variant="caption" tone="muted">按一下，自動把播放、跳轉、倍速、裁切測一輪，約 30 秒，會有聲音。</AppText>
            <Button label={testing ? "檢測中…" : "開始檢測"} icon="speedometer-outline" onPress={() => void check()} disabled={!track || testing || Platform.OS !== "web"} fullWidth />
            {rows.map((r) => (
              <View key={r.key} style={styles.row}>
                <Icon name={r.ok === null ? "ellipsis-horizontal-circle-outline" : r.ok ? "checkmark-circle" : "close-circle"} size={22} color={r.ok === null ? c.textMuted : r.ok ? c.accent : c.danger} />
                <View style={{ flex: 1 }}>
                  <AppText variant="callout" style={{ fontWeight: "700" }}>{r.label}</AppText>
                  <AppText variant="caption" tone="muted">{r.detail}</AppText>
                </View>
              </View>
            ))}
          </Card>
          <Card style={{ gap: space.sm }}>
            <AppText variant="headline">試播其中一段</AppText>
            <View style={styles.row}>
              <View style={{ flex: 1 }}><Field label="開始" value={from} onChange={setFrom} placeholder="1:30" /></View>
              <View style={{ flex: 1 }}><Field label="結束" value={to} onChange={setTo} placeholder="2:00" /></View>
            </View>
            <Button variant="secondary" label="播放這一段" icon="cut-outline" onPress={cut} disabled={!track || testing} fullWidth />
          </Card>
          <Card style={{ gap: space.sm }}>
            <AppText variant="headline">請在手機上親自試</AppText>
            {["把手機橫放，或按全螢幕", "播放中按下方「課程」，看有沒有縮成小視窗繼續播", "播放中鎖上螢幕，聽聲音有沒有繼續", "直式影片會不會被裁掉"].map((x, i) => (
              <AppText key={x} variant="callout">{`${i + 1}. ${x}`}</AppText>
            ))}
          </Card>
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  samples: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
  sample: { flexGrow: 1, flexBasis: "45%" },
  row: { flexDirection: "row", gap: space.sm, alignItems: "center" },
  play: { position: "absolute", inset: 0, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(0,0,0,.25)" },
});
