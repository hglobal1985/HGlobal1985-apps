import { DriveFolderOptions, isDriveFolderUrl } from "./drive-import";
import { isDownloadUrl } from "@/lib/download-material";
import { isSuperAdmin } from "@/lib/roles";
import * as Clipboard from "expo-clipboard";
import { useEffect, useRef, useState } from "react";
import { router } from "expo-router";
import { afterSheetClose } from "@/lib/sheet-back";
import { Pressable, TextInput, View } from "react-native";
import { api, classifyLink, GJ_NO_TR, gjWatchUrl, isVideoLink, parseHttpsUrl, type CourseDetail, type Lesson } from "@/api/client";
import { TYPE_INFO } from "@/features/link-types";
import { fromHms, toHms, type Hms } from "@/features/uploads/hms";
import { commitMediaDraft, MediaUploadModule, TimeRangeFields, mediaDraftBody, mediaDraftDirty, mediaDraftError, mediaDraftOf, type MediaDraft } from "@/features/uploads";
import { useApi, useSession } from "@/state/session";
import { useTheme } from "@/theme/theme";
import { minTouch, radius, space, type } from "@/theme/tokens";
import { AppText, Button, Check, FormBlock, Icon, LoadingView } from "@/ui";
import { BottomSheet } from "@/ui/bottom-sheet";
import { flashText } from "@/ui/flash-notice";
import { FileUploadModule } from "@/features/uploads/file-upload-module";
import { useGanjing } from "@/features/uploads/ganjing";
import { BrandIcon } from "@/ui/brand-icon";
import { PasteButton } from "@/ui/paste-button";
import { FilePickerSheet } from "@/features/files/file-picker";
import { LessonArt } from "@/features/admin/lesson-art";
import { EditSheet } from "./edit-sheet";
import { AppPlayerCheck, YoutubeImportSheet } from "./youtube-import";
import { infoDate, infoTitle, LessonInfoFields, SharerFields, sharerOnlyBody, lessonInfoBody, lessonInfoDirty, lessonInfoOf, peersOf, type LessonInfo } from "./lesson-info";
import { BrandLine, commitExtras, extrasDirty, extrasError, extrasOf, type ExtraDraft } from "./lesson-extras";
import { NO_AUTOFILL } from "@/lib/no-autofill";

/**
 * 「其他教材」的新增與編輯面板（杜杜龍 2026-11-16 改版）：只有三個東西——
 * ① 外部連結（旁邊有「貼上」鈕）② 教材名稱（貼上連結後自動抓取網頁標題填入，可自行修改）③ 檔案類型（依連結自動判斷，顯示官方 Logo）。
 * 不再有影音上傳、音檔、附件等舊功能。「完整版影片」那一列另有影音設定（FullVersionSheet），不受影響。
 */
export function NewMaterialSheet({ course, onClose, afterBlock }: { course: CourseDetail; onClose: () => void; /** 新增到某個區塊的最後面（區塊的編號）；沒傳＝加在整份清單最後。 */ afterBlock?: string }) {
  // 連結區塊（品牌資訊卡的「新品特惠培訓直播」，杜杜龍 2026-11-18）：內容存在來源清單，新增教材直接加到來源清單的那個區塊，兩邊同步。
  const sec = afterBlock ? course.lessons.find((l) => l.id === afterBlock) : undefined;
  const src = useApi<CourseDetail>(sec?.linkedCourseId ? `/courses/${sec.linkedCourseId}` : null);
  if (sec?.linkedCourseId) return src.data ? <LinkMaterialSheet course={src.data} onClose={onClose} afterBlock={sec.linkedBlockId} /> : <BottomSheet onClose={onClose}><LoadingView /></BottomSheet>;
  return <LinkMaterialSheet course={course} onClose={onClose} afterBlock={afterBlock} />;
}

export function EditMaterialSheet({ course, lesson, onClose }: { course: CourseDetail; lesson: Lesson; onClose: () => void }) {
  // Mux 影片教材、上傳的音檔教材（杜杜龍 2026-12-04，音檔一樣可單獨編輯分享者背景資訊）：和「完整版影片」同一個影音模組（更換 Mux 影片、裁切開始／結束時間），另可改名稱。
  if (lesson.full || lesson.media?.type === "mux" || (lesson.media?.type === "audio" && !lesson.linkUrl)) return <FullVersionSheet course={course} lesson={lesson} onClose={onClose} />;
  if (isDownloadUrl(lesson.linkUrl)) return <FileMaterialSheet course={course} lesson={lesson} onClose={onClose} />;
  return <LinkMaterialSheet course={course} lesson={lesson} onClose={onClose} />;
}

/** 上傳的檔案教材：教材基本資料模組（主題／總結、分享者、標題、獎銜、職稱、活動日期）；要換檔案就刪掉重新上傳。 */
function FileMaterialSheet({ course, lesson, onClose }: { course: CourseDetail; lesson: Lesson; onClose: () => void }) {
  const { invalidate } = useSession();
  const [info, setInfo] = useState<LessonInfo>(() => lessonInfoOf(course, lesson));
  const [extras, setExtras] = useState<ExtraDraft[]>(() => extrasOf(lesson));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async () => {
    if (!infoTitle(info)) return setError("請輸入標題");
    const bad = extrasError(extras);
    if (bad) return setError(bad);
    const body = lessonInfoBody(info, course, lesson, [], true);
    if (!Object.keys(body).length && !extrasDirty(extras, lesson)) return onClose();
    setBusy(true);
    setError(null);
    try {
      if (Object.keys(body).length) await api("PATCH", `/admin/lessons/${lesson.id}`, body);
      await commitExtras(lesson.id, extras, lesson);
      invalidate();
      onClose();
    } catch (e) {
      invalidate();
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const info2 = lesson.linkType ? TYPE_INFO[lesson.linkType] : null;
  return (
    <EditSheet title="" onClose={onClose} onSave={submit} dirty={lessonInfoDirty(info, course, lesson) || extrasDirty(extras, lesson)} busy={busy} error={error}>
      {/* 標籤（品牌＋分類，杜杜龍 2026-12-20）放最上面；只有能管理檔案下載的人看得到。 */}
      <BrandLine id={lesson.linkUrl!.slice("dl://".length)} of="attachment" />
      <LessonInfoFields course={course} lesson={lesson} value={info} onChange={setInfo} showOpenNew extras={{ value: extras, onChange: setExtras }} />
      <FormBlock collapsible title="檔案" hint="要換檔案，請刪除這個教材後重新上傳">
        <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm }}>
          {lesson.linkType ? <BrandIcon type={lesson.linkType} fallback={info2!.icon as never} size={32} /> : null}
          <AppText variant="body">{info2?.label ?? "檔案"}</AppText>
        </View>
      </FormBlock>
    </EditSheet>
  );
}

type Fetch = "idle" | "loading" | "done" | "none";

/** 從 YouTube 網址取出影片編號（watch?v=、youtu.be/、shorts/、embed/）。 */
function ytIdOfUrl(u: URL | null): string | null {
  if (!u) return null;
  if (u.hostname.replace(/^www\./, "") === "youtu.be") return u.pathname.split("/")[1] || null;
  const v = u.searchParams.get("v");
  if (v) return v;
  const m = /\/(?:shorts|embed|live)\/([\w-]{6,})/.exec(u.pathname);
  return m ? m[1]! : null;
}

function LinkMaterialSheet({ course, lesson, onClose, afterBlock }: { course: CourseDetail; lesson?: Lesson; onClose: () => void; afterBlock?: string }) {
  const { c } = useTheme();
  const { member, invalidate } = useSession();
  const [ytOpen, setYtOpen] = useState(false);
  const [driveSync, setDriveSync] = useState(false); // 貼的是雲端資料夾：勾選＝一列列匯入並自動同步（杜杜龍 2026-11-26）
  const [driveFmt, setDriveFmt] = useState("{標題}");
  // 清單卡的影片教材存的是影片來源（不是外部連結）：編輯時把它還原成 YouTube（乾淨世界）網址顯示。
  const baseLink = lesson?.linkUrl ?? (lesson?.media?.type === "youtube" && lesson.media.ref ? `https://www.youtube.com/watch?v=${lesson.media.ref}` : lesson?.media?.type === "ganjing" && lesson.media.ref ? gjWatchUrl(lesson.media.ref) : "");
  const [url, setUrl] = useState(baseLink);
  const [library, setLibrary] = useState(false); // 從檔案總管挑選（杜杜龍 2026-12-19）
  // 使用行動大學播放器（杜杜龍 2026-11-24，預設勾選）：新增一律先勾；編輯時，存成影片來源的＝勾、存成外部連結的＝不勾。
  const baseApp = lesson ? lesson.media?.type === "youtube" || lesson.media?.type === "ganjing" || !lesson.linkUrl : true;
  const [appPlayer, setAppPlayer] = useState(baseApp);
  // 教材基本資料（主題／總結、分享者、標題、獎銜、職稱、活動日期＋同課程）：全站共用模組 lesson-info.tsx（杜杜龍 2026-12-04）。
  const [info, setInfoState] = useState<LessonInfo>(() => lessonInfoOf(course, lesson));
  const [extras, setExtras] = useState<ExtraDraft[]>(() => extrasOf(lesson)); // 附件（杜杜龍 2026-12-10）
  const infoRef = useRef(info);
  infoRef.current = info;
  const dateTouched = useRef(false); // 自己動過日期（勾／取消「同課程」或選日期）：之後貼連結不再自動帶入連結的日期
  const openTouched = useRef(false); // 自己選過「顯示在 列表／附件」：之後換連結不再自動改，上傳的檔案也照選的放（杜杜龍 2026-12-19）
  const setInfo = (v: LessonInfo) => {
    const cur = infoRef.current;
    if (v.follow !== cur.follow || v.eventDate !== cur.eventDate) dateTouched.current = true;
    if (v.openNew !== cur.openNew) openTouched.current = true;
    infoRef.current = v;
    setInfoState(v);
  };
  const nameByDateRef = useRef(false);
  const lastAuto = useRef<string>(lesson?.title ?? ""); // 最近一次自動填入的名稱：名稱還是這個（或空白）時，換連結才會自動換名稱；自己改過的不會被蓋掉
  const [fetching, setFetching] = useState<Fetch>("idle");
  // 名稱用「檔案上傳日期」（杜杜龍 2026-12-06）：依連結類型（YouTube、網頁…）由伺服器讀到上傳／發布日期，勾了就拿它當教材名稱，例如「2026年11月16日」。
  // 從檔案總管挑了檔案：名稱還沒填就帶入檔名。
  const pickedTitle = (name: string) => {
    if (!infoRef.current.title.trim()) setInfo({ ...infoRef.current, title: name.replace(/\.[A-Za-z0-9]{2,5}$/, "").slice(0, 80) });
  };
  const [nameByDate, setNameByDate] = useState(false);
  const fetched = useRef<{ title: string; date: string | null }>({ title: "", date: null });
  const dateName = (d: string) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(d);
    return m ? `${m[1]}年${Number(m[2])}月${Number(m[3])}日` : "";
  };
  const applyNameMode = (on: boolean) => {
    setNameByDate(on);
    nameByDateRef.current = on;
    const name = on ? dateName(fetched.current.date ?? "") : fetched.current.title;
    if (!name) return;
    lastAuto.current = name;
    const next = { ...infoRef.current, title: name };
    infoRef.current = next;
    setInfoState(next);
  };
  // 影片時間軸區間（只有 YouTube、乾淨世界影片；杜杜龍 2026-11-17）。
  const [trim, setTrim] = useState<{ start: Hms; end: Hms }>({ start: toHms(lesson?.start ?? null), end: toHms(lesson?.end ?? null) });
  const [toEnd, setToEnd] = useState(false);
  const secOf = (h: Hms) => (fromHms(h) === "invalid" ? null : (fromHms(h) as number | null));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const parsed = parseHttpsUrl(url);
  const driveFolder = !lesson && isDriveFolderUrl(parsed);
  const driveMode = driveFolder && driveSync;
  const fileType = parsed ? classifyLink(parsed) : null;
  const ytId = fileType === "youtube" ? ytIdOfUrl(parsed) : null;
  const gj = useGanjing(fileType === "ganjing" ? parsed!.toString() : null); // 乾淨世界（杜杜龍 2026-12-23）：貼上網址自動判斷，和 YouTube 同一個欄位
  const inApp = !!ytId || !!gj.video?.hls; // 可以用行動大學播放器播的影片
  const showOpenNew = true; // 「顯示在 列表／附件」二選一：YouTube 也可以選（杜杜龍 2026-12-19）
  // 新增連結：沒自己選過時，YouTube／Vimeo／乾淨世界預設放列表，其他連結預設放附件。
  useEffect(() => {
    if (lesson || openTouched.current || !fileType) return;
    const want = !isVideoLink(fileType);
    if (infoRef.current.openNew !== want) {
      infoRef.current = { ...infoRef.current, openNew: want };
      setInfoState(infoRef.current);
    }
  }, [fileType, lesson]);
  const dirty = extrasDirty(extras, lesson) || (lesson ? appPlayer !== baseApp || url !== baseLink || lessonInfoDirty(info, course, lesson) || secOf(trim.start) !== (lesson.start ?? null) || secOf(trim.end) !== (lesson.end ?? null) : !!url.trim() || lessonInfoDirty(info, course));

  // 連結一變（貼上或手動輸入，停下來 0.6 秒後），請伺服器代為讀取網頁標題。
  useEffect(() => {
    if (!parsed || parsed.toString() === baseLink) return setFetching("idle");
    let alive = true;
    setFetching("loading");
    const t = setTimeout(() => {
      api<{ title: string | null; date?: string | null; defaultTitle: string }>("GET", `/admin/link-title?url=${encodeURIComponent(parsed.toString())}`)
        .then((r) => {
          if (!alive) return;
          fetched.current = { title: r.title ?? r.defaultTitle, date: r.date ?? null };
          const name = (nameByDateRef.current && r.date && dateName(r.date)) || (r.title ?? r.defaultTitle);
          const cur = infoRef.current;
          const patch: Partial<LessonInfo> = {};
          // 已經自己改過名稱（或勾了總結）：不蓋掉。
          if (!cur.isSummary && !cur.isFull && (!cur.title.trim() || cur.title === lastAuto.current)) {
            lastAuto.current = name;
            patch.title = name;
          }
          // 教材日期直接讀連結的發布日期（杜杜龍 2026-11-18）：自動取消「同課程」並填入；自己動過日期的不蓋掉。
          if (r.date && !dateTouched.current) Object.assign(patch, { follow: false, eventDate: r.date });
          if (Object.keys(patch).length) {
            const next = { ...cur, ...patch };
            infoRef.current = next;
            setInfoState(next);
          }
          setFetching(r.title ? "done" : "none");
        })
        .catch(() => alive && setFetching("none"));
    }, 600);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [url]); // eslint-disable-line react-hooks/exhaustive-deps


  // 「完整版影片」勾選（杜杜龍 2026-12-06，只有新增）：網址自動帶入同區塊（沒有區塊就整份）任一個影片教材的相同來源；名稱固定「完整版影片」，不裁切（整支播放）。
  const toggleFull = (on: boolean) => {
    if (!on) return setInfo({ ...infoRef.current, isFull: false, fullMark: false });
    const src = peersOf(course, undefined, afterBlock)
      .map((l) => (l.media?.type === "youtube" && l.media.ref ? `https://www.youtube.com/watch?v=${l.media.ref}` : l.media?.type === "ganjing" && l.media.ref ? gjWatchUrl(l.media.ref) : l.linkType === "youtube" || l.linkType === "ganjing" ? (l.linkUrl ?? "") : ""))
      .find((u) => !!u);
    if (!src) return flashText("這個區塊還沒有影片教材可以帶入來源，請先新增一個影片教材");
    setUrl(src);
    setAppPlayer(true);
    setTrim({ start: toHms(null), end: toHms(null) });
    setToEnd(false);
    setInfo({ ...infoRef.current, isFull: true, fullMark: true, isSpeaker: false, isSummary: false, title: "" });
  };
  const copyLink = async () => {
    if (!parsed) return;
    const link = ytId ? `https://www.youtube.com/watch?v=${ytId}` : (gj.video?.url ?? parsed.toString());
    try {
      await Clipboard.setStringAsync(link);
      flashText(ytId || gj.video ? "已複製影片連結" : "已複製連結");
    } catch {
      flashText("無法複製，請長按輸入框手動複製");
    }
  };

  const before = useRef(new Set(course.lessons.map((l) => l.id)));
  // 上傳檔案完成：新建的教材（可能多個）搬到指定區塊的最上面，然後關閉。
  const onFiles = async (d: CourseDetail, hadErrors: boolean) => {
    const fresh = d.lessons.filter((l) => l.material && !l.full && !before.current.has(l.id));
    // 上傳的檔案也套用上面填的基本資料（分享者、獎銜、職稱、日期；主題／總結只在一次上傳一個檔案時套用）；名稱用檔名。
    const extra = lessonInfoBody(info, course, undefined, ["title"], true);
    if (!openTouched.current) delete extra.openNew; // 沒選「顯示在」：影片／音檔自動放列表、其他檔案放附件（伺服器判斷）
    if (fresh.length !== 1) {
      delete extra.isSpeaker;
      delete extra.isSummary;
    }
    if (afterBlock && fresh.length) {
      const all = d.lessons.filter((l) => l.material && !l.full);
      const rest = all.filter((l) => !fresh.some((f) => f.id === l.id));
      const at = rest.findIndex((l) => l.id === afterBlock);
      if (at >= 0) {
        // 最新的在最上面（杜杜龍 2026-11-20）：放在區塊標題的正下方。
        await api("POST", `/admin/courses/${course.id}/lessons/order?lite=1`, { ids: [...rest.slice(0, at + 1), ...fresh, ...rest.slice(at + 1)].map((l) => l.id) }).catch(() => undefined);
      }
    }
    if (Object.keys(extra).length) await Promise.all(fresh.map((l) => api("PATCH", `/admin/lessons/${l.id}`, extra).catch(() => undefined)));
    // 附件：一次只上傳一個檔案時，綁到那個新教材。
    if (fresh.length === 1) await commitExtras(fresh[0]!.id, extras).catch((e: Error) => flashText(`附件沒有全部存好：${e.message}`));
    invalidate();
    if (!hadErrors) onClose(); // 有檔案被擋時留在面板，讓使用者看到原因
  };
  // 從 Mux 選影片（超級管理員；杜杜龍 2026-12-04）：Mux 需要已建立的教材，所以先用名稱（沒填就叫「新教材」）建立一個教材，
  // 若是從區塊按的就放進該區塊最上面（區塊標題正下方），再前往 Mux 影片挑選頁。
  const pickMux = async () => {
    setBusy(true);
    setError(null);
    try {
      const had = new Set(course.lessons.map((l) => l.id));
      const name = infoTitle(info) || "新教材";
      const d = await api<CourseDetail>("POST", `/admin/courses/${course.id}/lessons`, { title: name, kind: "material" });
      const id = d.lessons.find((l) => !had.has(l.id))?.id;
      if (!id) throw Error("建立失敗，請重新整理後再試");
      if (afterBlock) {
        const all = d.lessons.filter((l) => l.material && !l.full);
        const rest = all.filter((l) => l.id !== id);
        const at = rest.findIndex((l) => l.id === afterBlock);
        if (at >= 0) await api("POST", `/admin/courses/${course.id}/lessons/order?lite=1`, { ids: [...rest.slice(0, at + 1), all.find((l) => l.id === id)!, ...rest.slice(at + 1)].map((l) => l.id) });
      }
      const extra = lessonInfoBody(info, course, undefined, ["title"]);
      if (Object.keys(extra).length) await api("PATCH", `/admin/lessons/${id}`, extra);
      await commitExtras(id, extras);
      invalidate();
      onClose();
      afterSheetClose(() => router.push({ pathname: "/admin/mux-picker", params: { lessonId: id, lessonTitle: name } }));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const submit = async () => {
    if (!parsed) return setError("請貼上 https 開頭的外部連結");
    const badExtra = driveMode ? null : extrasError(extras);
    if (badExtra) return setError(badExtra);
    setBusy(true);
    setError(null);
    try {
      if (!lesson && driveSync && isDriveFolderUrl(parsed)) {
        // 雲端資料夾：建立同步設定並立刻同步一次（放進指定區塊的話，afterBlock 就是區塊編號）。
        const r = await api<{ imported?: number; total?: number; note?: string }>("POST", "/admin/drive-syncs", { url: parsed.toString(), courseId: course.id, blockId: afterBlock ?? "", titleFormat: driveFmt.trim() || "{標題}", syncNow: true });
        flashText(r.imported ? `已匯入 ${r.imported} 個檔案，並加入自動同步` : r.note || "已加入自動同步");
        invalidate();
        onClose();
        return;
      }
      const dateBody = { eventDate: infoDate(info) };
      const name = infoTitle(info);
      let lessonId = lesson?.id;
      if (lesson) await api("PUT", `/admin/lessons/${lesson.id}/material`, { url: parsed.toString(), title: name, appPlayer, ...dateBody });
      else {
        const before = new Set(course.lessons.map((l) => l.id));
        const d = await api<CourseDetail>("POST", `/admin/courses/${course.id}/materials`, { url: parsed.toString(), title: name, appPlayer, ...dateBody });
        lessonId = d.lessons.find((l) => !before.has(l.id))?.id;
        // 指定區塊：把新教材移到該區塊的最上面（區塊標題的正下方）。
        if (afterBlock && lessonId) {
          const all = d.lessons.filter((l) => l.material && !l.full);
          const rest = all.filter((l) => l.id !== lessonId);
          const at = rest.findIndex((l) => l.id === afterBlock);
          if (at >= 0) {
            const next = [...rest.slice(0, at + 1), all.find((l) => l.id === lessonId)!, ...rest.slice(at + 1)]; // 區塊標題的正下方（最新的在最上面）
            await api("POST", `/admin/courses/${course.id}/lessons/order?lite=1`, { ids: next.map((l) => l.id) });
          }
        }
      }
      // 其餘基本資料（分享者、獎銜、職稱、主題／總結）：名稱與日期已跟連結一起存了。主題、總結每個區塊（沒有區塊就整份）各只能有一個，勾新的伺服器會取消原本那個。
      const extra = lessonInfoBody(info, course, lesson, ["title", "eventDate"], showOpenNew);
      if (lessonId && Object.keys(extra).length) await api("PATCH", `/admin/lessons/${lessonId}`, extra);
      // 影片時間軸區間：連結換成別支影片時伺服器會清空區間，所以一律在儲存連結之後再寫入。
      if (inApp && appPlayer && lessonId && (secOf(trim.start) !== null || secOf(trim.end) !== null || lesson?.start != null || lesson?.end != null)) await api("PATCH", `/admin/lessons/${lessonId}`, { startSeconds: secOf(trim.start), endSeconds: secOf(trim.end) });
      // 附件（杜杜龍 2026-12-10）：新增、改名、刪除都在這裡一起送出。
      if (lessonId) await commitExtras(lessonId, extras, lesson);
      invalidate();
      onClose();
    } catch (e) {
      invalidate();
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const input = [{ minHeight: minTouch, borderWidth: 1, borderRadius: radius.md, paddingHorizontal: space.md }, bodyFont, { color: c.text, borderColor: c.border, backgroundColor: c.surface }];
  const typeInfo = fileType ? TYPE_INFO[fileType] : null;
  return (
    <EditSheet title={lesson ? "" : "新增教材"} onClose={onClose} onSave={submit} saveLabel={lesson ? "儲存" : driveMode ? "匯入並同步" : "新增"} dirty={dirty} busy={busy} error={error}>
      {driveMode ? null : (
        <LessonInfoFields
          course={course}
          lesson={lesson}
          block={afterBlock}
          value={info}
          onChange={setInfo}
          onToggleFull={lesson ? undefined : toggleFull}
          showOpenNew={showOpenNew}
          titlePlaceholder={fetching === "loading" ? "正在抓取名稱…" : lesson ? "教材名稱" : "貼上連結後自動填入"}
          titleHint={fetching === "loading" ? "正在讀取連結的標題…" : fetching === "done" ? "已自動填入連結的標題，可以直接修改。" : fetching === "none" ? "抓不到這個連結的標題，已先填入類型名稱，請自行修改。" : lesson ? undefined : "標題空白時，儲存會自動用連結的標題。"}
          titleExtra={<Check label="名稱使用檔案上傳日期（依連結類型自動讀取）" value={nameByDate} onChange={applyNameMode} />}
          extras={{ value: extras, onChange: setExtras }}
        />
      )}
      {!lesson ? (
        <FormBlock collapsible title="影片播放清單" hint="貼 YouTube 或乾淨世界的播放清單網址，系統自動判斷來源，一次匯入所有影片當教材；之後可再同步新影片，也會出現在「設定 › 同步影片清單」。">
          <Pressable accessibilityRole="button" accessibilityLabel="匯入影片播放清單" onPress={() => setYtOpen(true)} style={({ pressed }) => [{ minHeight: minTouch, borderRadius: radius.md, borderWidth: 1.5, borderColor: c.accent, backgroundColor: pressed ? c.accentSoft : c.surface, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: space.sm }]}>
            <Icon name="albums-outline" size={22} color={c.accentText} />
            <AppText variant="callout" style={{ color: c.accentText, fontWeight: "800" }}>匯入影片播放清單</AppText>
          </Pressable>
        </FormBlock>
      ) : null}
      {!lesson ? (
        <FormBlock collapsible title="上傳檔案" hint="所有檔案類型都可以上傳（圖片、文件、壓縮檔、影片…）；上傳的影片、音檔預設放在「列表」直接播放，其他檔案放在「附件」（上面「顯示在」可以自己選）。可以從這支手機或電腦選檔案，也可以從你自己的 Google 雲端硬碟選擇（系統會幫你轉存到行動大學的儲存空間）。單檔大小有上限，選好就會直接上傳並建立教材；之後誰能下載，跟著這份課程或清單的規則。">
          <FileUploadModule courseId={course.id} onUploaded={onFiles} onBusyChange={setBusy} />
        </FormBlock>
      ) : null}
      {!lesson && isSuperAdmin(member) ? (
        <FormBlock collapsible title="Mux 影片" hint="只有超級管理員看得到。會先用上方的基本資料（標題沒填就叫「新教材」）建立教材，再讓你從 Mux 挑影片。">
          <Pressable accessibilityRole="button" accessibilityLabel="從 Mux 選擇影片" disabled={busy} onPress={() => void pickMux()} style={({ pressed }) => [{ minHeight: minTouch, borderRadius: radius.md, borderWidth: 1.5, borderColor: c.accent, backgroundColor: pressed ? c.accentSoft : c.surface, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: space.sm }]}>
            <Icon name="cloud-download-outline" size={22} color={c.accentText} />
            <AppText variant="callout" style={{ color: c.accentText, fontWeight: "800" }}>從 Mux 選擇影片</AppText>
          </Pressable>
        </FormBlock>
      ) : null}
      {ytOpen ? <YoutubeImportSheet course={course} afterBlock={afterBlock} onClose={() => setYtOpen(false)} onDone={onClose} /> : null}
      {/* 外部連結（含類型、App 播放器、時間軸）一欄；新增時一開始就展開，編輯時和其他欄一樣預設收起（杜杜龍 2026-12-10）。 */}
      <FormBlock collapsible defaultOpen={!lesson} title={lesson ? "外部連結" : "或貼上外部連結"}>
      <View style={{ gap: space.xs }}>
        <View style={{ flexDirection: "row", gap: space.sm, alignItems: "center" }}>
          <TextInput {...NO_AUTOFILL}
            value={url}
            onChangeText={setUrl}
            placeholder="https://…"
            placeholderTextColor={c.textMuted}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            accessibilityLabel="外部連結"
            style={[...input, { flex: 1, minWidth: 0 }]}
          />
          <PasteButton onPaste={(t) => (setError(null), setUrl(t))} />
        </View>
        {/* 從檔案總管挑（杜杜龍 2026-12-19）：教材＝那個檔案的連結，不再存一份。 */}
        <Button variant="secondary" icon="folder-open-outline" label="從「檔案下載」挑選" onPress={() => setLibrary(true)} fullWidth />
        {library ? <FilePickerSheet onClose={() => setLibrary(false)} onPick={(f) => (setError(null), setUrl(f.url), pickedTitle(f.name))} /> : null}
        {parsed ? (
          // 複製連結（杜杜龍 2026-12-04：新增／編輯教材一律有）：YouTube、乾淨世界複製標準影片網址，其他連結照原樣複製。
          <View style={{ alignSelf: "flex-start" }}>
            <Button variant="secondary" label="複製連結" icon="copy-outline" onPress={() => void copyLink()} />
          </View>
        ) : null}
        {url.trim() && !parsed ? (
          <AppText variant="caption" tone="danger">
            連結要以 https:// 開頭
          </AppText>
        ) : null}
      </View>
      {driveFolder ? <DriveFolderOptions on={driveSync} setOn={setDriveSync} format={driveFmt} setFormat={setDriveFmt} /> : null}
      {driveMode ? null : (
        <>
      <View style={{ gap: space.xs }}>
        <AppText variant="callout" tone="muted">
          檔案類型
        </AppText>
        <View style={{ flexDirection: "row", alignItems: "center", gap: space.md, minHeight: minTouch }}>
          {fileType ? <BrandIcon type={fileType} fallback={typeInfo!.icon as never} size={36} /> : <Icon name="link-outline" size={36} color={c.textMuted} />}
          <AppText variant="body">{typeInfo ? `${typeInfo.label}${fileType === "youtube" || gj.video?.hls ? "（在 App 內播放）" : gj.loading ? "（查詢中…）" : ""}` : "貼上連結後自動判斷"}</AppText>
        </View>
        <AppText variant="caption" tone="muted">
          貼 YouTube 或乾淨世界的影片網址，系統自動判斷來源，都在 App 內播放；其他連結（簡報、PDF、雲端檔案…）點了開啟外部網頁。
        </AppText>
        {gj.note ? <AppText variant="caption" tone="danger">{gj.video ? `${gj.note}。存檔後點教材會開新網頁到乾淨世界。` : gj.note}</AppText> : null}
        {gj.video ? <AppText variant="caption" tone="muted">{GJ_NO_TR}；影片本身有字幕時照樣顯示。</AppText> : null}
      </View>
      {fileType === "youtube" || gj.video?.hls ? <AppPlayerCheck value={appPlayer} onChange={setAppPlayer} /> : null}
      {inApp && appPlayer ? (
        <TimeRangeFields
          draft={{ kind: "youtube", ref: ytId ?? gj.video!.url, start: trim.start, end: trim.end, audio: null, toEnd: toEnd }}
          set={(patch) => {
            if (patch.start || patch.end) setTrim((x) => ({ start: patch.start ?? x.start, end: patch.end ?? x.end }));
            if ("toEnd" in patch) setToEnd(!!patch.toEnd);
          }}
          lesson={lesson}
          showHint
        />
      ) : null}
        </>
      )}
      </FormBlock>
      {/* 影片教材一律可自訂封面（杜杜龍 2026-12-08 統一）：上傳圖片，或從影片截取畫面（YouTube 由伺服器擷取，手機、電腦都可以）。新增時要先建立。 */}
      {!driveMode && ((ytId && lesson?.media?.type === "youtube") || (gj.on && lesson?.media?.type === "ganjing")) ? (
        <FormBlock collapsible title="封面">
          <LessonArt lesson={lesson} onChanged={invalidate} />
        </FormBlock>
      ) : null}
    </EditSheet>
  );
}

/**
 * 「完整版影片」那一列：只設定影音來源與開頭／結束秒數（維持原樣）。
 * Mux 影片教材（杜杜龍 2026-12-04）：上方是共用的教材基本資料模組（主題／總結、分享者、標題、獎銜、職稱、活動日期），下方同一個影音模組。
 */
function FullVersionSheet({ course, lesson, onClose }: { course: CourseDetail; lesson: Lesson; onClose: () => void }) {
  const { member, invalidate } = useSession();
  const [media, setMedia] = useState<MediaDraft>(() => mediaDraftOf(lesson));
  const [info, setInfo] = useState<LessonInfo>(() => lessonInfoOf(course, lesson));
  const [extras, setExtras] = useState<ExtraDraft[]>(() => extrasOf(lesson));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async () => {
    if (!lesson.full && !infoTitle(info)) return setError("請輸入標題");
    const bad = mediaDraftError(media) ?? (lesson.full ? null : extrasError(extras));
    if (bad) return setError(bad);
    setBusy(true);
    setError(null);
    try {
      await api("PATCH", `/admin/lessons/${lesson.id}`, { ...mediaDraftBody(media), ...(lesson.full ? sharerOnlyBody(info, course, lesson) : lessonInfoBody(info, course, lesson)) });
      await commitMediaDraft(lesson.id, media);
      if (!lesson.full) await commitExtras(lesson.id, extras, lesson);
      invalidate();
      onClose();
    } catch (e) {
      invalidate();
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <EditSheet title={lesson.full ? lesson.title : ""} onClose={onClose} onSave={submit} saveLabel="儲存" dirty={mediaDraftDirty(media, lesson) || (lesson.full ? Object.keys(sharerOnlyBody(info, course, lesson)).length > 0 : lessonInfoDirty(info, course, lesson) || extrasDirty(extras, lesson))} busy={busy} error={error}>
      {/* 完整版影片：只多一個上台者區塊；每位可以勾「這位是主持人」（杜杜龍 2026-12-21）。 */}
      {lesson.full ? <SharerFields value={info} onChange={setInfo} /> : <LessonInfoFields course={course} lesson={lesson} value={info} onChange={setInfo} extras={{ value: extras, onChange: setExtras }} />}
      {/* 音檔也叫「封面」（杜杜龍 2026-12-11，取代 12-07 的「人物照」欄）：可上傳這堂自己的封面，沒上傳就從分享者的人物照隨機挑一張。 */}
      {lesson.media?.type === "audio" && !lesson.full ? (
        <FormBlock collapsible title="封面">
          <LessonArt lesson={lesson} audio onChanged={invalidate} />
        </FormBlock>
      ) : null}
      {(lesson.media?.type === "mux" || lesson.media?.type === "youtube" || lesson.media?.type === "ganjing") && !lesson.full ? (
        <FormBlock collapsible title="封面">
          <LessonArt lesson={lesson} onChanged={invalidate} />
        </FormBlock>
      ) : null}
      {lesson.full ? (
        <MediaUploadModule draft={media} onChange={setMedia} allowMux={isSuperAdmin(member)} lesson={lesson} lessonId={lesson.id} courseId={course.id} onUploaded={invalidate} showHint={false} />
      ) : (
        <FormBlock collapsible title="影音來源">
          <MediaUploadModule draft={media} onChange={setMedia} allowMux={isSuperAdmin(member)} lesson={lesson} lessonId={lesson.id} courseId={course.id} onUploaded={invalidate} showHint={false} />
        </FormBlock>
      )}
    </EditSheet>
  );
}

const bodyFont = type.body;
