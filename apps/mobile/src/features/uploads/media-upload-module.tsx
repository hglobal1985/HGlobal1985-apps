import * as Clipboard from "expo-clipboard";
import { router } from "expo-router";
import { useEffect, useState, type ReactNode } from "react";
import { Pressable, StyleSheet, TextInput, View } from "react-native";
import { api, autoFrameSecond, type Lesson, type MediaType } from "@/api/client";
import { confirmSheet } from "@/features/confirm";
import { LessonTranscript } from "@/features/admin/lesson-transcript";
import { audioDuration, pickAudio, uploadPickedAudio, type PickedAudio } from "@/features/admin/audio-upload";
import { detectYoutubeSeconds } from "@/features/admin/youtube-duration";
import { useTheme } from "@/theme/theme";
import { minTouch, radius, space, type } from "@/theme/tokens";
import { AppText, Button, Icon, NoticeBox } from "@/ui";
import { formatDuration, fromHms, toHms, type Hms } from "@/features/uploads/hms";
import { TimeRangePicker } from "./time-range-picker";
import { flashText } from "@/ui/flash-notice";
import { NO_AUTOFILL } from "@/lib/no-autofill";
import { isOdyseeStream, resolveOdysee, useOdysee } from "./odysee";

/**
 * 【影音上傳模組】全站「設定影音來源＋時間軸區間」的唯一畫面與邏輯（章節編輯、其他教材新增／編輯都用它）。
 * 要新增匯入管道（例如 Vimeo、雲端硬碟…）：在下方 MEDIA_CHANNELS 加一項，所有用到的地方會同步出現，不要在別處另做。
 *
 * 兩種用法：
 * - 已有教材／章節（傳 lessonId）：音檔選完立刻上傳；其他欄位由呼叫端按「儲存」時用 mediaDraftBody 送出。
 * - 新增中（沒有 lessonId）：音檔先暫存在 draft.audio，建立後呼叫 commitMediaDraft 才上傳；Mux 需要已建立的教材，所以新增時不提供。
 */
/** toEnd＝「到影片結尾」勾選（只是畫面用的旗標，不會存檔；勾選後結束欄位自動填入影片最後一秒）。 */
export type MediaDraft = { kind: MediaType; ref: string; start: Hms; end: Hms; audio: PickedAudio | null; toEnd?: boolean };

export const emptyMediaDraft = (): MediaDraft => ({ kind: "demo", ref: "", start: toHms(null), end: toHms(null), audio: null });

export const mediaDraftOf = (lesson: Lesson): MediaDraft => ({
  kind: lesson.media?.type ?? "demo",
  ref: lesson.media?.type === "youtube" || lesson.media?.type === "odysee" ? lesson.media.ref ?? "" : "",
  start: toHms(lesson.start),
  end: toHms(lesson.end),
  audio: null,
});

/** 時間軸格式或先後不對時的錯誤文字（沒有錯誤回 null）。 */
export function mediaDraftError(d: MediaDraft): string | null {
  const s = fromHms(d.start);
  const e = fromHms(d.end);
  if (s === "invalid" || e === "invalid") return "時間格式不正確（分、秒需在 0～59）";
  if (e != null && (s ?? 0) >= e) return "結束時間必須晚於開始時間";
  return null;
}

/** 跟原本的內容比，有沒有改動（lesson 沒給＝新增中，有填任何東西就算改動）。 */
export function mediaDraftDirty(d: MediaDraft, lesson?: Lesson): boolean {
  const base = lesson ? mediaDraftOf(lesson) : emptyMediaDraft();
  return (
    d.kind !== base.kind ||
    ((d.kind === "youtube" || d.kind === "odysee") && d.ref !== base.ref) ||
    !!d.audio ||
    JSON.stringify(d.start) !== JSON.stringify(base.start) ||
    JSON.stringify(d.end) !== JSON.stringify(base.end)
  );
}

/** 要送給 PATCH /admin/lessons/:id 的影音欄位（示範／YouTube 才送來源；Mux 與音檔各有自己的流程）。 */
export function mediaDraftBody(d: MediaDraft): Record<string, unknown> {
  const body: Record<string, unknown> = { startSeconds: fromHms(d.start) === "invalid" ? null : fromHms(d.start), endSeconds: fromHms(d.end) === "invalid" ? null : fromHms(d.end) };
  if (d.kind === "demo" || d.kind === "youtube" || d.kind === "odysee") body.mediaType = d.kind;
  if (d.kind === "youtube" || d.kind === "odysee") body.mediaRef = d.ref; // Odysee：貼的網址查好後換成固定播放網址（伺服器也會再查一次）
  return body;
}

/** 新增流程：教材建立後，把暫存的音檔上傳（沒有暫存就什麼都不做）。 */
export async function commitMediaDraft(lessonId: string, d: MediaDraft, onProgress?: (p: number) => void): Promise<void> {
  if (d.kind === "audio" && d.audio) await uploadPickedAudio(lessonId, d.audio, onProgress ?? (() => undefined));
}

type ChannelCtx = {
  draft: MediaDraft;
  set: (patch: Partial<MediaDraft>) => void;
  lesson?: Lesson;
  lessonId?: string;
  busy: boolean;
  progress: number | null;
  upload: () => void;
};

/** 匯入管道清單：新增管道＝加一項（label 是按鈕文字；staged＝新增中（還沒有教材）也能用；superAdminOnly＝只有超級管理員看得到；
 * action＝放在來源按鈕同一列右邊的動作鈕（杜杜龍 2026-12-04：「更換影片」跟來源按鈕放同一列）。 */
const MEDIA_CHANNELS: { key: MediaType; label: string; staged: boolean; superAdminOnly?: boolean; render: (ctx: ChannelCtx) => ReactNode; action?: (ctx: ChannelCtx) => ReactNode }[] = [
  { key: "youtube", label: "YouTube", staged: true, render: (ctx) => <YoutubeInput {...ctx} /> },
  { key: "odysee", label: "Odysee", staged: true, render: (ctx) => <OdyseeInput {...ctx} /> }, // 杜杜龍 2026-12-15
  { key: "mux", label: "Mux", staged: false, superAdminOnly: true, render: (ctx) => <MuxInput {...ctx} />, action: (ctx) => <MuxPickButton {...ctx} /> },
  { key: "audio", label: "音檔", staged: true, render: (ctx) => <AudioInput {...ctx} /> },
];

/** 從使用者貼的 YouTube 網址或 11 碼編號取出影片編號（取不到回 null）。 */
function youtubeIdOf(ref: string): string | null {
  const s = ref.trim();
  if (/^[A-Za-z0-9_-]{11}$/.test(s)) return s;
  return /(?:youtu\.be\/|[?&]v=|\/embed\/|\/shorts\/|\/live\/)([A-Za-z0-9_-]{11})/.exec(s)?.[1] ?? null;
}

/** 偵測這個來源的影音長度（秒）：YouTube（網頁版）、剛選好的音檔、已上傳的音檔／Mux（用章節長度估算，approx＝true）。 */
async function detectLength(draft: MediaDraft, lesson?: Lesson, known?: number | null): Promise<{ sec: number | null; approx: boolean }> {
  let sec: number | null = null;
  if ((draft.kind === "mux" || draft.kind === "odysee") && known && known > 0) return { sec: known, approx: false };
  if (draft.kind === "odysee" && isOdyseeStream(draft.ref)) return { sec: (await resolveOdysee(draft.ref).catch(() => null))?.durationSec ?? null, approx: false }; // Odysee 查詢就有整支長度 // 預覽讀到的整支影片真正長度（不是這一段的長度）
  if (draft.kind === "youtube" && youtubeIdOf(draft.ref)) sec = await detectYoutubeSeconds(youtubeIdOf(draft.ref)!);
  else if (draft.kind === "audio" && draft.audio) sec = await audioDuration(draft.audio.file, draft.audio.uri);
  if (sec == null && lesson && lesson.media?.type === draft.kind && lesson.minutes > 0 && draft.kind !== "youtube") return { sec: lesson.minutes * 60, approx: true };
  return { sec, approx: false };
}


export function MediaUploadModule({
  draft,
  onChange,
  allowMux,
  lesson,
  lessonId,
  courseId,
  onUploaded,
  onBusyChange,
  lengthLabel = "本段長度",
  showHint = true,
}: {
  draft: MediaDraft;
  onChange: (d: MediaDraft) => void;
  allowMux: boolean;
  /** 已存在的章節／教材（有的話才能顯示目前內容、選 Mux、顯示逐字稿）。 */
  lesson?: Lesson;
  lessonId?: string;
  /** 所屬課程（Mux 預覽向伺服器要播放網址用）。 */
  courseId?: string;
  /** 音檔上傳完成（已有教材時）。 */
  onUploaded?: () => void;
  onBusyChange?: (busy: boolean) => void;
  lengthLabel?: string;
  /** 顯示欄位的說明文字（例如「選填；空白＝從頭播到結束」）；教材頁不要說明就傳 false。 */
  showHint?: boolean;
}) {
  const { c } = useTheme();
  const id = lessonId ?? lesson?.id;
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [msg, setMsg] = useState<{ tone: "success" | "danger"; text: string } | null>(null);
  const set = (patch: Partial<MediaDraft>) => onChange({ ...draft, ...patch });

  const upload = async () => {
    setMsg(null);
    setBusy(true);
    onBusyChange?.(true);
    try {
      const picked = await pickAudio();
      if (!picked) return;
      if (!id) return set({ kind: "audio", audio: picked });
      await uploadPickedAudio(id, picked, setProgress);
      setMsg({ tone: "success", text: "音檔已上傳" });
      onUploaded?.();
    } catch (err) {
      setMsg({ tone: "danger", text: (err as Error).message });
    } finally {
      setBusy(false);
      setProgress(null);
      onBusyChange?.(false);
    }
  };

  const ctx: ChannelCtx = { draft, set, lesson, lessonId: id, busy, progress, upload };
  const channels = MEDIA_CHANNELS.filter((ch) => (id ? true : ch.staged) && (!ch.superAdminOnly || allowMux || draft.kind === ch.key));
  const active = MEDIA_CHANNELS.find((ch) => ch.key === draft.kind);
  return (
    <View style={{ gap: space.md }}>
      <View style={styles.row}>
        {channels.map((ch) => {
          const on = ch.key === draft.kind;
          return (
            <Pressable key={ch.key} onPress={() => set({ kind: ch.key })} accessibilityRole="button" accessibilityState={{ selected: on }} style={[styles.chip, { backgroundColor: on ? c.accent : c.surface, borderColor: on ? c.accent : c.border }]}>
              <AppText variant="callout" style={{ color: on ? c.textOnAccent : c.text, fontWeight: "600" }}>
                {ch.label}
              </AppText>
            </Pressable>
          );
        })}
        {active?.action ? <View style={{ marginLeft: "auto" }}>{active.action(ctx)}</View> : null}
      </View>
      {active?.render(ctx)}
      <TimeRangeFields draft={draft} set={set} lesson={lesson} courseId={courseId} lengthLabel={lengthLabel} showHint={showHint} />
      {msg ? <NoticeBox tone={msg.tone} text={msg.text} /> : null}
    </View>
  );
}

/** 縮圖時間顯示到小數（例如 1:05.37）。 */
const preciseTime = (sec: number) => `${formatDuration(Math.floor(sec))}${sec % 1 ? `.${String(Math.round((sec % 1) * 100)).padStart(2, "0")}` : ""}`;

/**
 * 時間軸區間欄位（杜杜龍 2026-11-18 模組化）：拖曳時間軸（TimeRangePicker）＋手動輸入開始／結束時間＋「到影片結尾」勾選＋長度提示。
 * 章節、完整版影片（透過 MediaUploadModule）與「清單卡」的 YouTube 教材都用這一個元件，不可在別處另做。
 */
export function TimeRangeFields({ draft, set, lesson, courseId, lengthLabel = "本段長度" }: { courseId?: string; draft: MediaDraft; set: (patch: Partial<MediaDraft>) => void; lesson?: Lesson; lengthLabel?: string; showHint?: boolean }) {
  const { c } = useTheme();
  const s = fromHms(draft.start);
  const e = fromHms(draft.end);
  const error = mediaDraftError(draft);
  const length = !error && e != null ? (e as number) - ((s as number | null) ?? 0) : null;
  // 「到影片結尾」：勾選後自動偵測影片長度並填入結束欄位；來源或選好的檔案換了就重新偵測。
  const [videoLen, setVideoLen] = useState<number | null>(null); // Mux 預覽讀到的整支影片長度（秒）
  const [endNote, setEndNote] = useState<{ tone: "info" | "danger"; text: string } | null>(null);
  useEffect(() => {
    if (!draft.toEnd) return setEndNote(null);
    let alive = true;
    setEndNote({ tone: "info", text: "正在偵測影片長度…" });
    (async () => {
      const { sec, approx } = await detectLength(draft, lesson, videoLen);
      if (!alive) return;
      if (sec == null || sec <= 0) {
        set({ toEnd: false });
        return setEndNote({ tone: "danger", text: draft.kind === "youtube" ? "抓不到影片長度（手機 App 不支援偵測，請在網頁版操作，或自行輸入結束時間）" : "抓不到影片長度，請自行輸入結束時間" });
      }
      set({ end: toHms(Math.floor(sec)) });
      setEndNote({ tone: "info", text: approx ? `已填入影片結尾（依章節長度 ${lesson!.minutes} 分鐘估算，不一定精確到秒）` : "已填入影片最後一秒" });
    })();
    return () => {
      alive = false;
    };
  }, [draft.toEnd, draft.kind, draft.ref, draft.audio, videoLen]); // eslint-disable-line react-hooks/exhaustive-deps
  // 拖曳設定時間軸（開啟時才偵測長度）。
  const pickOpen = true; // 拖曳設定直接全部展開（杜杜龍 2026-11-17：取消「用拖曳設定開始與結束」按鈕）
  const [duration, setDuration] = useState<number | null>(null);
  // Mux 預覽（杜杜龍 2026-12-04：和 YouTube 一樣要有預覽視窗）：向伺服器要這支影片的播放網址（管理者看得到）。
  const [hlsUrl, setHlsUrl] = useState<string | null>(null);
  const muxRef = lesson?.media?.type === "mux" ? lesson.media.ref : null;
  useEffect(() => {
    if (draft.kind !== "mux" || !lesson || !muxRef || !(courseId ?? lesson.courseId)) return setHlsUrl(null);
    let alive = true;
    api<{ kind: string; url?: string }>("GET", `/courses/${courseId ?? lesson.courseId}/lessons/${lesson.id}/playback?preview=1`)
      .then((r) => alive && setHlsUrl(r.kind === "hls" ? (r.url ?? null) : null))
      .catch(() => alive && setHlsUrl(null));
    return () => {
      alive = false;
    };
  }, [draft.kind, lesson?.id, muxRef]); // eslint-disable-line react-hooks/exhaustive-deps
  // Odysee 預覽（杜杜龍 2026-12-15）：要用有簽章的網址才能跳到影片中段。
  const [odyPlay, setOdyPlay] = useState<string | null>(null);
  useEffect(() => {
    if (draft.kind !== "odysee" || !isOdyseeStream(draft.ref)) return setOdyPlay(null);
    let alive = true;
    resolveOdysee(draft.ref)
      .then((i) => alive && setOdyPlay(i.playUrl ?? i.streamUrl))
      .catch(() => alive && setOdyPlay(draft.ref));
    return () => {
      alive = false;
    };
  }, [draft.kind, draft.ref]);
  useEffect(() => {
    if (!pickOpen) return;
    let alive = true;
    setDuration(null);
    detectLength(draft, lesson).then((r) => alive && setDuration(r.sec));
    return () => {
      alive = false;
    };
  }, [pickOpen, draft.kind, draft.ref, draft.audio]); // eslint-disable-line react-hooks/exhaustive-deps
  // 封面圖（杜杜龍 2026-12-10 三個順位，設定頁「影片封面規則」可以檢視）：
  // 1. 紅線停在喜歡的畫面按「設為封面圖」＝記住這一秒（縮圖秒數），伺服器在背景擷取那一格存成固定封面（YouTube、Mux 都可以）；
  // 2. 沒指定＝系統自動抓「開始時間＋20 秒」那一格；3. 還沒抓好或抓不到＝影片連結自己的預設縮圖。
  const [thumbSec, setThumbSec] = useState<number | null>(lesson?.thumbSecond ?? null);
  const ownCover = !!lesson?.coverUrl && !lesson.coverAuto; // 這一堂有手動上傳的封面圖（會優先顯示）
  const [dropOwn, setDropOwn] = useState(false);
  const saveThumb = async (sec: number | null) => {
    if (!lesson) return;
    // 有上傳的封面圖時，影片畫面不會顯示出來：先問要不要移除上傳的、改用這一格（杜杜龍 2026-12-10「第一優先＝我指定的那一格」）。
    const drop = sec !== null && ownCover && !dropOwn;
    if (drop && !(await confirmSheet({ title: "改用這一格當封面？", message: "這一堂目前有上傳的封面圖，會優先顯示上傳的那一張。要移除上傳的封面圖、改用影片這一格嗎？", confirmLabel: "改用這一格", cancelLabel: "先不要" }))) return;
    try {
      if (drop) await api("DELETE", `/admin/lessons/${lesson.id}/art?part=cover`);
      await api("PUT", `/admin/lessons/${lesson.id}/thumb-second`, { seconds: sec });
      if (drop) setDropOwn(true);
      setThumbSec(sec);
      flashText(sec === null ? "已恢復自動抓圖（開始時間＋20 秒）" : `已把 ${preciseTime(sec)} 設為封面圖，約 1 分鐘內更新`);
    } catch (e) {
      flashText((e as Error).message);
    }
  };
  // 「封面」秒數欄位（杜杜龍 2026-12-10）：可以直接打時間指定封面那一格，按「套用封面」才存；時間軸按「設為封面圖」也會同步過來。
  const [coverDraft, setCoverDraft] = useState<Hms>(toHms(thumbSec != null ? Math.floor(thumbSec) : null));
  useEffect(() => setCoverDraft(toHms(thumbSec != null ? Math.floor(thumbSec) : null)), [thumbSec]);
  const coverVal = fromHms(coverDraft);
  const coverDirty = typeof coverVal === "number" && (thumbSec == null || Math.floor(thumbSec) !== coverVal);
  const secOf = (v: number | null | "invalid") => (typeof v === "number" ? v : null); // 時間還沒填好＝當作沒填
  const autoSec = autoFrameSecond(secOf(fromHms(draft.start)), draft.toEnd ? null : secOf(fromHms(draft.end)));
  const coverOk = (draft.kind === "mux" || draft.kind === "youtube") && !!lesson;
  const canPick = (draft.kind === "youtube" && !!youtubeIdOf(draft.ref)) || draft.kind === "audio" || draft.kind === "mux" || (draft.kind === "odysee" && isOdyseeStream(draft.ref));
  return (
    <View style={{ gap: space.md }}>
      {/* 原本最上面的「時間軸區間（選填；空白＝從頭播到結束）」說明文字已刪除（杜杜龍 2026-12-10）。 */}
      {canPick && pickOpen ? (
        <TimeRangePicker
          kind={draft.kind}
          ytId={draft.kind === "youtube" ? youtubeIdOf(draft.ref) : null}
          audioFile={draft.kind === "audio" ? (draft.audio?.file ?? null) : null}
          hlsUrl={draft.kind === "odysee" ? odyPlay : hlsUrl}
          duration={videoLen ?? duration}
          onDuration={setVideoLen}
          start={draft.start}
          end={draft.end}
          onChange={(patch) => set(patch)}
          onUseCover={coverOk ? (sec) => void saveThumb(sec) : undefined}
          coverAt={coverOk ? thumbSec : null}
          coverNote={`封面圖：${ownCover && !dropOwn ? "目前顯示上傳的封面圖（最優先）；" : ""}${thumbSec != null ? `第 ${preciseTime(thumbSec)}（你指定的那一格）` : `自動抓第 ${preciseTime(autoSec)}（開始時間＋20 秒）`}。把紅線停在喜歡的畫面，按「設為封面圖」就改用那一格。`}
        />
      ) : null}
      {/* 新增教材還沒存檔：沒有教材編號，存檔後再打開編輯才能「設為封面圖」。 */}
      {(draft.kind === "mux" || draft.kind === "youtube") && !lesson && canPick ? (
        <AppText variant="caption" tone="muted">
          封面圖：存檔後系統會自動抓「開始時間＋20 秒」那一格；想指定別的畫面，存檔後再打開編輯，在時間軸按「設為封面圖」。
        </AppText>
      ) : null}
      <TimeInput label="開始" value={draft.start} onChange={(v) => set({ start: v })} />
      <TimeInput label="結束" value={draft.end} onChange={(v) => set({ end: v })} disabled={!!draft.toEnd} />
      <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: !!draft.toEnd }} accessibilityLabel="到影片結尾" onPress={() => set({ toEnd: !draft.toEnd })} style={styles.endCheck}>
        <Icon name={draft.toEnd ? "checkbox" : "square-outline"} size={28} color={draft.toEnd ? c.accent : c.textMuted} />
        <AppText variant="body">到影片結尾（自動填入影片最後一秒）</AppText>
      </Pressable>
      {coverOk ? (
        <View style={{ gap: space.sm }}>
          <TimeInput label="封面" value={coverDraft} onChange={setCoverDraft} />
          {coverVal === "invalid" ? (
            <AppText variant="caption" tone="danger">封面時間格式不對（分、秒最多 59）</AppText>
          ) : (
            <AppText variant="caption" tone="muted">
              {thumbSec != null ? `目前封面：第 ${preciseTime(thumbSec)}（你指定的那一格）` : `目前封面：自動抓第 ${preciseTime(autoSec)}（開始時間＋20 秒）`}
            </AppText>
          )}
          {coverDirty || thumbSec != null ? (
            <View style={{ flexDirection: "row", gap: space.sm }}>
              {coverDirty ? (
                <View style={{ flex: 1 }}>
                  <Button label="套用封面" icon="image-outline" fullWidth onPress={() => void saveThumb(coverVal as number)} />
                </View>
              ) : null}
              {thumbSec != null ? (
                <View style={{ flex: 1 }}>
                  <Button variant="secondary" label="恢復自動" icon="refresh" fullWidth onPress={() => void saveThumb(null)} />
                </View>
              ) : null}
            </View>
          ) : null}
        </View>
      ) : null}
      {draft.start.h || draft.start.m || draft.start.s || draft.end.h || draft.end.m || draft.end.s || draft.toEnd ? (
        <Pressable accessibilityRole="button" accessibilityLabel="清除開始與結束時間，回到整支影片" onPress={() => set({ start: toHms(null), end: toHms(null), toEnd: false })} style={{ minHeight: 44, alignSelf: "flex-start", justifyContent: "center" }}>
          <AppText variant="callout" style={{ color: c.accentText, fontWeight: "700" }}>↺ 清除開始／結束（回到整支影片）</AppText>
        </Pressable>
      ) : null}
      {endNote ? (
        <AppText variant="callout" tone={endNote.tone === "danger" ? "danger" : "muted"}>
          {endNote.text}
        </AppText>
      ) : null}
      {error ? (
        <AppText variant="callout" tone="danger">
          {error}
        </AppText>
      ) : length != null ? (
        <AppText variant="callout" tone="accent">
          {lengthLabel}：{formatDuration(length)}
        </AppText>
      ) : null}
    </View>
  );
}

function YoutubeInput({ draft, set, lesson }: ChannelCtx) {
  const { c } = useTheme();
  const id = youtubeIdOf(draft.ref);
  return (
    <View style={styles.row}>
      <TextInput {...NO_AUTOFILL}
        value={draft.ref}
        onChangeText={(t) => set({ ref: t })}
        placeholder="貼上 YouTube 影片網址（建議設為「不公開」）"
        placeholderTextColor={c.textMuted}
        autoCapitalize="none"
        autoCorrect={false}
        accessibilityLabel={`${lesson?.title ?? "教材"} YouTube 網址`}
        style={[styles.input, type.body, { color: c.text, borderColor: c.border, backgroundColor: c.surface, flexGrow: 1, flexBasis: 200 }]}
      />
      {/* 目前的影片連結可以一鍵複製（杜杜龍 2026-12-04） */}
      {id ? <Button variant="secondary" label="複製連結" icon="copy-outline" onPress={() => void Clipboard.setStringAsync(`https://www.youtube.com/watch?v=${id}`).then(() => flashText("已複製影片連結"))} /> : null}
    </View>
  );
}

/** Odysee 網址欄（杜杜龍 2026-12-15）：貼網址自動查影片，查到就換成固定播放網址並顯示標題、長度；下方時間軸可以預覽、裁切。 */
function OdyseeInput({ draft, set, lesson }: ChannelCtx) {
  const { c } = useTheme();
  const [text, setText] = useState(draft.ref);
  const pasted = text.trim() && text.trim() !== draft.ref ? text : isOdyseeStream(draft.ref) ? draft.ref : null;
  const { info, loading, error } = useOdysee(pasted);
  useEffect(() => {
    if (info && info.streamUrl !== draft.ref) set({ ref: info.streamUrl });
  }, [info?.streamUrl]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <View style={{ gap: space.xs }}>
      <TextInput {...NO_AUTOFILL}
        value={text}
        onChangeText={(t) => {
          setText(t);
          if (!t.trim()) set({ ref: "" });
        }}
        placeholder="貼上 Odysee 影片網址"
        placeholderTextColor={c.textMuted}
        autoCapitalize="none"
        autoCorrect={false}
        accessibilityLabel={`${lesson?.title ?? "教材"} Odysee 網址`}
        style={[styles.input, type.body, { color: c.text, borderColor: c.border, backgroundColor: c.surface }]}
      />
      {loading ? (
        <AppText variant="caption" tone="muted">正在查詢 Odysee 影片…</AppText>
      ) : error ? (
        <AppText variant="caption" tone="danger">{error}</AppText>
      ) : info ? (
        <AppText variant="caption" tone="accent">✓ {info.title || "Odysee 影片"}{info.durationSec ? `（${formatDuration(Math.round(info.durationSec))}）` : ""}</AppText>
      ) : null}
    </View>
  );
}

function MuxInput({ lesson }: ChannelCtx) {
  const current = lesson?.media?.type === "mux" ? lesson.media.ref : null;
  return current ? (
    <AppText variant="callout" tone="muted">
      目前影片：{current.slice(0, 8)}…
    </AppText>
  ) : null;
}

/** 「更換 Mux 影片」：放在來源按鈕（YouTube／Mux／音檔）同一列。 */
function MuxPickButton({ lesson, lessonId }: ChannelCtx) {
  const current = lesson?.media?.type === "mux" ? lesson.media.ref : null;
  return (
    <Button
      variant="secondary"
      label={current ? "更換影片" : "選擇影片"}
      icon="cloud-download-outline"
      onPress={() => router.push({ pathname: "/admin/mux-picker", params: { lessonId: lessonId ?? "", lessonTitle: lesson?.title ?? "" } })}
    />
  );
}

function AudioInput({ draft, lesson, lessonId, busy, progress, upload }: ChannelCtx) {
  const has = lesson?.media?.type === "audio";
  return (
    <View style={{ gap: space.sm }}>
      {has ? (
        <AppText variant="callout" tone="muted">
          目前已有音檔（{lesson?.minutes} 分鐘）
        </AppText>
      ) : null}
      {draft.audio ? (
        <AppText variant="callout" tone="muted">
          已選擇：{draft.audio.name}（按「新增」後上傳）
        </AppText>
      ) : null}
      <Button
        variant="secondary"
        label={progress != null ? `上傳中 ${Math.round(progress * 100)}%` : has || draft.audio ? "更換音檔" : "上傳音檔"}
        icon="musical-notes-outline"
        loading={busy && progress == null}
        disabled={busy}
        onPress={upload}
      />
      {has && lessonId ? <LessonTranscript lessonId={lessonId} /> : null}
    </View>
  );
}

function TimeInput({ label, value, onChange, disabled }: { label: string; value: Hms; onChange: (v: Hms) => void; disabled?: boolean }) {
  const { c } = useTheme();
  const box = (k: keyof Hms, unit: string) => (
    <View style={styles.timeCell}>
      <TextInput {...NO_AUTOFILL}
        value={value[k]}
        onChangeText={(t) => onChange({ ...value, [k]: t.replace(/\D/g, "").slice(0, 2) })}
        keyboardType="number-pad"
        editable={!disabled}
        placeholder="0"
        placeholderTextColor={c.textMuted}
        accessibilityLabel={`${label}${unit}`}
        style={[styles.timeInput, type.body, { color: disabled ? c.textMuted : c.text, borderColor: c.border, backgroundColor: disabled ? c.surfaceMuted : c.surface }]}
      />
      <AppText variant="callout" tone="muted">
        {unit}
      </AppText>
    </View>
  );
  return (
    <View style={styles.timeRow}>
      <AppText variant="callout" style={{ width: 36 }}>
        {label}
      </AppText>
      {box("h", "時")}
      {box("m", "分")}
      {box("s", "秒")}
    </View>
  );
}

const styles = StyleSheet.create({
  pickBtn: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: space.sm, minHeight: minTouch, borderWidth: 1.5, borderRadius: radius.md },
  row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: space.sm },
  chip: { minHeight: minTouch - 8, paddingHorizontal: space.md, borderRadius: radius.pill, borderWidth: 1, justifyContent: "center" },
  input: { minHeight: minTouch, borderWidth: 1, borderRadius: radius.md, paddingHorizontal: space.md },
  endCheck: { flexDirection: "row", alignItems: "center", gap: space.sm, minHeight: minTouch },
  // 時／分／秒排成一列不折行（杜杜龍 2026-12-10：手機 390px 上「秒」掉到第二行很難看）：三格平分剩下的寬度。
  timeRow: { flexDirection: "row", alignItems: "center", gap: space.sm },
  timeCell: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 4 },
  timeInput: { flex: 1, minWidth: 0, minHeight: minTouch, borderWidth: 1, borderRadius: radius.md, textAlign: "center", paddingHorizontal: 2 },
});
