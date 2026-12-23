import { useIsFocused } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { Platform } from "react-native";
import { api, type CourseDetail, type Playback } from "@/api/client";
import { saveLastLesson } from "@/lib/last-lesson";
import { flashText } from "@/ui/flash-notice";
import { useSession } from "@/state/session";
import { useUiConfig } from "@/state/ui-config";
import { engine } from "./engine";
import { buildTrack } from "./engine.types";
import { bubbleFaces } from "./bubble";
import { usePlayer } from "./use-player";
import { perfMark, perfStart } from "./perf";

/**
 * 課程頁「原地播放」的全部邏輯（原本在上課頁，杜杜龍 2026-11-16 改成不跳頁、原地播放，整段搬到這裡，行為不變）：
 * - 向伺服器要播放授權、組成播放軌、交給全站單一播放器（同一堂直接接上；別堂正在播放就詢問是否中斷）。
 * - 手機 App 的 YouTube 仍用內嵌播放器（legacyYoutube）。
 * - 學習進度：記住最後學習的章節、播放 1% 回報「開始學習」、每前進 1% 且超過 10 秒回報進度、離開時補送、播到 95%／結尾自動標記完成。
 * from＝留言的時間點（杜杜龍 2026-12-23）：這一堂從第幾秒（從這一堂開頭算）開始播，優先於上次的進度。
 * lessonId 為 null＝沒有在播放，全部閒置。onSwitch＝被別堂佔用、使用者選「繼續原本的」時，要切到正在播的那一堂。
 */
export function useLessonSession(c: CourseDetail | null | undefined, lessonId: string | null, reload: () => void, from?: { lessonId: string; sec: number } | null) {
  const { invalidate, ready, member } = useSession();
  // 學習紀錄的三個數字由超級管理員在「設定 > APP 數值設定」調整。
  const { learnStartPct, learnDonePct, watchReportSec } = useUiConfig().config.app;
  const startAt = learnStartPct / 100;
  const doneAt = learnDonePct / 100;
  // 播放授權連同「它屬於哪一堂」一起存：換章節時，上一堂的授權絕對不能拿來組這一堂的播放軌（會變成「高亮 2、內容是 3」）。
  const [pb, setPb] = useState<{ courseId: string; lessonId: string; data: Playback } | null>(null);
  const got = pb && pb.courseId === c?.id && pb.lessonId === lessonId ? pb.data : null;
  const fromSec = from && from.lessonId === lessonId ? from.sec : null;
  const playback = useMemo<Playback | null>(() => (got && fromSec != null ? { ...got, resumeAt: (got.start ?? 0) + fromSec } : got), [got, fromSec]);
  const [playError, setPlayError] = useState<string | null>(null);
  const player = usePlayer();
  // 只有「正在看的這一頁」可以開始播放（杜杜龍 2026-11-24 回報：切換至尊模式時迷你播放器自己跳出來、自動播放）。
  // 切換模式／改字體大小會重建所有頁面，連歷史裡（背景）的課程頁也重建；它網址上帶著某一堂，就會重新要求播放，播放器正空著就直接開播。
  // 背景的課程頁只能「接上」播放器裡已經是同一堂的內容（離開課程頁後迷你播放器照常播、照常記錄進度），不能自己開始新的播放。
  const focused = useIsFocused();
  // 手機 App 的 YouTube 仍在課程頁內嵌播放（WebView 無法跨頁保留）；其餘一律交給全站單一播放器。
  const legacyYoutube = !!lessonId && Platform.OS !== "web" && playback?.kind === "youtube";
  const [legacyDone, setLegacyDone] = useState(false);
  const [claimed, setClaimed] = useState<string | null>(null);
  const courseId = c?.id;

  // 等登入狀態載入完成再要播放授權（直接開啟連結或重新整理時）。
  useEffect(() => {
    setPb(null);
    setClaimed(null);
    setLegacyDone(false);
    setPlayError(null);
    if (!ready || !courseId || !lessonId) return;
    let alive = true;
    perfStart();
    api<Playback>("GET", `/courses/${courseId}/lessons/${lessonId}/playback`)
      .then((p) => (perfMark("授權"), p))
      .then((p) => alive && setPb({ courseId, lessonId, data: p }))
      .catch((e: Error) => alive && setPlayError(e.message));
    return () => {
      alive = false;
    };
  }, [courseId, lessonId, ready, member?.sub]);

  const lessonRow = lessonId ? c?.lessons.find((l) => l.id === lessonId) : undefined;
  const track = useMemo(
    () => (playback && c && lessonRow && !legacyYoutube ? buildTrack(playback, { courseId: c.id, lessonId: lessonRow.id, title: lessonRow.title, subtitle: c.title, artwork: lessonRow.posterUrl || lessonRow.coverUrl || c.edmUrl, thumbSecond: lessonRow.thumbSecond, frame: lessonRow.frameUrl, faces: bubbleFaces(lessonRow), cover: lessonRow.posterUrl || (lessonRow.coverUrl && !lessonRow.coverAuto ? lessonRow.coverUrl : null), ownArt: !!(lessonRow.posterUrl || (lessonRow.coverUrl && (!lessonRow.coverAuto || lessonRow.sharerCover))) }) : null),
    [playback, c?.id, c?.title, lessonRow?.id, lessonRow?.title, lessonRow?.coverUrl, lessonRow?.posterUrl, lessonRow?.thumbSecond, lessonRow?.frameUrl, lessonRow?.sharerFace, lessonRow?.sharerFaceUrls?.join(), lessonRow?.sharerAllFaces?.join(), lessonRow?.coverAuto, legacyYoutube], // eslint-disable-line react-hooks/exhaustive-deps
  );
  useEffect(() => {
    if (member && c && lessonRow) saveLastLesson(member.sub, { courseId: c.id, lessonId: lessonRow.id, lessonTitle: lessonRow.title, courseTitle: c.title });
  }, [member?.sub, c?.id, lessonRow?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  // 要播這一堂：同一堂直接接上；另一堂正在播放就詢問是否中斷，選「繼續原本的」就回到原本那一堂。
  useEffect(() => {
    if (legacyYoutube) engine.close();
    if (!track) return;
    const already = engine.getSnapshot().track?.key === track.key;
    if (!focused && !already) return;
    let alive = true;
    engine.request(track).then((ok) => {
      if (!alive) return;
      if (ok) {
        setClaimed(track.key);
        // 續播記憶：告訴學員是從上次的位置接著播（杜杜龍 2026-11-17）。
        const r = track.playback.resumeAt;
        if (r != null && !already) flashText(`${fromSec != null ? "跳到留言的時間點" : "接續上次進度"}，從 ${clock(r - (track.playback.start ?? 0))} 繼續播放`);
        return;
      }
    });
    return () => {
      alive = false;
    };
  }, [track, legacyYoutube, focused]); // eslint-disable-line react-hooks/exhaustive-deps

  // 沒有「完成」按鈕了：這一堂播放到結尾，自動記錄完成。
  const autoDone = useRef<string | null>(null);
  const curLesson = lessonRow;
  // 播放超過 learnDonePct（預設 95%）就算完成（有設定起訖時間的章節，以那一段為準）；播到結尾也算。
  const here = !!track && player.track?.key === track.key;
  // 起訖秒數只用「目前播放軌自己的授權內容」（播放器實際播的那一段），不再另外讀課程資料，避免兩份來源不一致。
  const segStart = track?.playback.start ?? 0;
  const segEnd = track?.playback.end ?? player.duration;
  const segLen = segEnd - segStart;
  const watched = here && segLen > 0 && (player.position - segStart) / segLen >= doneAt;
  const finished = legacyYoutube ? legacyDone : here && (player.segmentEnded || watched);
  // 播放超過 learnStartPct（預設 1%）：通知後端把這門課納入「學習中」（不論免費或付費、有沒有報名紀錄；每一堂每次進入頁面只回報一次）。
  const started = here && segLen > 0 && (player.position - segStart) / segLen >= startAt;
  const startedSent = useRef<string | null>(null);
  useEffect(() => {
    if (!c || !curLesson || !member || !started || startedSent.current === curLesson.id) return;
    startedSent.current = curLesson.id;
    api("POST", `/courses/${c.id}/lessons/${curLesson.id}/started`)
      .then(() => invalidate())
      .catch(() => {
        startedSent.current = null; // 失敗下次再試
      });
  }, [started, member?.sub, curLesson?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  // 教材觀看次數（杜杜龍 2026-12-22）：播放超過同一個門檻就算一次，訪客也算；同一支每次進頁面只送一次。短影音頭像右邊的「觀看」顯示這個數字。
  const viewSent = useRef<string | null>(null);
  useEffect(() => {
    if (!curLesson || !started || viewSent.current === curLesson.id) return;
    viewSent.current = curLesson.id;
    api("POST", `/lesson-views/${encodeURIComponent(curLesson.id)}`).catch(() => undefined);
  }, [started, curLesson?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  // 播放進度（0～1）：每前進 1% 且距離上次回報超過 10 秒就回報一次，離開這一堂時再補送最後的位置，讓「學習中」的進度條跟著走。
  const ratio = here && segLen > 0 ? Math.min(1, Math.max(0, (player.position - segStart) / segLen)) : 0;
  const ratioByLesson = useRef<Record<string, number>>({}); // 每一堂目前播放到哪（離開時補送用；換堂時不會被新的一堂蓋掉）
  if (curLesson && ratio > (ratioByLesson.current[curLesson.id] ?? 0)) ratioByLesson.current[curLesson.id] = ratio;
  // 續播記憶：每一堂「最後播放到第幾秒」（倒轉重看也照實記錄；離開時補送）。
  const posByLesson = useRef<Record<string, number>>({});
  if (curLesson && here && player.position > 0) posByLesson.current[curLesson.id] = player.position;
  const watchSent = useRef({ lesson: "", ratio: 0, pos: 0, at: 0 });
  useEffect(() => {
    if (!c || !curLesson || !member || ratio < 0.01) return;
    const w = watchSent.current;
    if (w.lesson !== curLesson.id) Object.assign(w, { lesson: curLesson.id, ratio: 0, pos: 0, at: 0 });
    const pos = player.position;
    const moved = ratio - w.ratio >= 0.01 || Math.abs(pos - w.pos) >= 15;
    if (!moved || Date.now() - w.at < watchReportSec * 1000) return;
    Object.assign(w, { ratio: Math.max(w.ratio, ratio), pos, at: Date.now() });
    api("POST", `/courses/${c.id}/lessons/${curLesson.id}/watch`, { ratio, position: pos }).catch(() => undefined);
  }, [ratio, Math.floor(player.position / 5), member?.sub, curLesson?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const cid = c?.id;
    const lessonKey = curLesson?.id;
    return () => {
      const w = watchSent.current;
      const last = lessonKey ? (ratioByLesson.current[lessonKey] ?? 0) : 0;
      const pos = lessonKey ? posByLesson.current[lessonKey] : undefined;
      if (!cid || !lessonKey || !member || last < 0.01 || (w.lesson === lessonKey && last - w.ratio < 0.005 && (pos == null || Math.abs(pos - w.pos) < 3))) return;
      w.lesson = lessonKey;
      w.ratio = last;
      if (pos != null) w.pos = pos;
      api("POST", `/courses/${cid}/lessons/${lessonKey}/watch`, { ratio: last, ...(pos != null ? { position: pos } : {}) })
        .then(() => invalidate())
        .catch(() => undefined);
    };
  }, [c?.id, curLesson?.id, member?.sub]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!c || !curLesson || !member || !finished || curLesson.completed || autoDone.current === curLesson.id) return;
    autoDone.current = curLesson.id;
    api("POST", `/courses/${c.id}/lessons/${curLesson.id}/complete`)
      .then(() => {
        invalidate();
        reload();
      })
      .catch((e: Error) => setPlayError(e.message));
  }, [finished, member?.sub, curLesson?.id, curLesson?.completed]); // eslint-disable-line react-hooks/exhaustive-deps

  const engineError = track && player.track?.key === track.key ? player.error : null;
  const pinned = !!track && claimed === track.key;
  return { playback, track, pinned, playError, engineError, legacyYoutube, onLegacyEnd: () => setLegacyDone(true) };
}

/** 秒數 → 12:34 或 1:02:03。 */
function clock(sec: number): string {
  const t = Math.max(0, Math.floor(sec));
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const ss = String(t % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}
