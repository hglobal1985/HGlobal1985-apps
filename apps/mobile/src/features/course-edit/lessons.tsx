import { isSuperAdmin } from "@/lib/roles";
import { useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, TextInput, View } from "react-native";
import { api, type CourseDetail, type Lesson } from "@/api/client";
import { LessonArt } from "@/features/admin/lesson-art";
import { commitMediaDraft, emptyMediaDraft, MediaUploadModule, mediaDraftBody, mediaDraftDirty, mediaDraftError, mediaDraftOf, type MediaDraft } from "@/features/uploads";
import { detectYoutubeSeconds } from "@/features/admin/youtube-duration";
import { useSession } from "@/state/session";
import { useTheme } from "@/theme/theme";
import { minTouch, radius, space, type } from "@/theme/tokens";
import { AppText, Button, Card, FormBlock, Icon, NoticeBox, SettingsBlocks, SheetRow, type IconName } from "@/ui";
import { BottomSheet, SheetScroll } from "@/ui/bottom-sheet";
import { Check } from "@/ui/check";
import { BrandField, CategoryField } from "./field-groups";
import { ListSection, RowButtons } from "@/features/courses/compact-row";
import { MaterialRow } from "@/features/courses/material-rows";
import { blockPhotoCount } from "@/features/courses/block-photos";
import { EditSheet } from "./edit-sheet";
import { EditMaterialSheet } from "./material-sheet";
import { infoDate, infoTitle, LessonInfoFields, lessonInfoBody, lessonInfoDirty, lessonInfoOf, type LessonInfo } from "./lesson-info";
import { commitExtras, extrasDirty, extrasError, extrasOf, type ExtraDraft } from "./lesson-extras";

/** YouTube 影片沒有長度時（章節顯示 0 分鐘），自動偵測並寫回（只有網頁版的管理者畫面做）。 */
/** 元件版（給「用到才下載」用，見 features/admin-parts.tsx）：放在畫面上就會執行 useYoutubeLengthFix，本身不顯示任何東西。 */
export function YoutubeLengthFix({ course, enabled }: { course: CourseDetail | null | undefined; enabled: boolean }) {
  useYoutubeLengthFix(course, enabled);
  return null;
}

export function useYoutubeLengthFix(course: CourseDetail | null | undefined, enabled: boolean) {
  const { invalidate } = useSession();
  const [detecting, setDetecting] = useState(false);
  const detected = useRef(new Set<string>());
  useEffect(() => {
    const lessons = course?.lessons ?? [];
    const todo = lessons.filter((l) => l.media?.type === "youtube" && l.media.ref && l.minutes === 0 && !detected.current.has(l.id));
    if (!todo.length || !enabled) return;
    let alive = true;
    setDetecting(true);
    (async () => {
      let changed = false;
      for (const l of todo) {
        detected.current.add(l.id);
        const secs = await detectYoutubeSeconds(l.media!.ref!);
        if (!alive || !secs) continue;
        const len = l.end != null ? l.end - (l.start ?? 0) : secs - (l.start ?? 0);
        if (len > 0) {
          await api("PATCH", `/admin/lessons/${l.id}`, { minutes: Math.max(1, Math.ceil(len / 60)) }).catch(() => undefined);
          changed = true;
        }
      }
      if (alive) setDetecting(false);
      if (changed && alive) invalidate();
    })();
    return () => {
      alive = false;
    };
  }, [course, enabled]); // eslint-disable-line react-hooks/exhaustive-deps
  return detecting;
}

/** 章節面板：新增與編輯同一個畫面（杜杜龍 2026-11-16）。教材（material）另有 material-sheet.tsx。 */
export function LessonSheet({ course, lesson, onClose }: { course: CourseDetail; lesson: Lesson; onClose: () => void }) {
  if (lesson.section) return <SectionTitleSheet course={course} lesson={lesson} onClose={onClose} />;
  if (lesson.material) return <EditMaterialSheet course={course} lesson={lesson} onClose={onClose} />;
  return <ChapterSheet course={course} lesson={lesson} onClose={onClose} />;
}

/**
 * 清單的「區塊」新增與編輯（杜杜龍 2026-11-18，由原本的「分類標題」升級）：區塊名稱、「顯示在上拉選單」勾選（預設勾選）；
 * 勾選後出現封面（上傳；沒上傳就用品牌 logo）、品牌（可複選，杜杜龍 2026-12-07）、分類（可複選）。區塊底下（到下一個區塊之前）的教材屬於這個區塊，學員點區塊標題可收合。
 * 沒傳 lesson＝新增（加在最後面，之後可用上下移動調整位置）；封面要區塊建立後才能上傳。
 */
export function SectionTitleSheet({ course, lesson, onClose }: { course: CourseDetail; lesson?: Lesson; onClose: () => void }) {
  const { c } = useTheme();
  const { invalidate } = useSession();
  const [title, setTitle] = useState(lesson?.coverTitle ?? lesson?.title ?? "");
  const [inSheet, setInSheet] = useState(lesson ? lesson.inSheet !== false : true);
  const [brandIds, setBrandIds] = useState<string[]>(lesson?.brandIds ?? (lesson?.brandId ? [lesson.brandId] : []));
  const [cats, setCats] = useState(lesson?.categories ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dirty = !lesson || title.trim() !== (lesson.coverTitle ?? lesson.title) || inSheet !== (lesson.inSheet !== false) || brandIds.join(",") !== (lesson.brandIds ?? (lesson.brandId ? [lesson.brandId] : [])).join(",") || cats !== (lesson.categories ?? "");
  const submit = async () => {
    const clean = title.replace(/\r/g, "").replace(/[ \t]*\n[ \t]*/g, "\n").replace(/\n{2,}/g, "\n").trim(); // 換行最多一行、去掉換行前後空白
    setBusy(true);
    setError(null);
    try {
      const body = { title: clean, inSheet, brandIds: inSheet ? brandIds : [], categories: inSheet ? cats : "" };
      if (lesson) await api("PATCH", `/admin/lessons/${lesson.id}`, body);
      else await api("POST", `/admin/courses/${course.id}/lessons`, { kind: "section", ...body });
      invalidate();
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <EditSheet title={lesson ? "編輯區塊" : "新增區塊"} onClose={onClose} onSave={submit} saveLabel={lesson ? "儲存" : "新增"} dirty={dirty} busy={busy} error={error}>
      <AppText variant="callout" tone="muted">
        區塊名稱
      </AppText>
      <TextInput value={title} onChangeText={setTitle} placeholder="例如：紐崔萊、雅姿" placeholderTextColor={c.textMuted} accessibilityLabel="區塊名稱" maxLength={60} multiline blurOnSubmit={false} textAlignVertical="top" style={[styles.input, { color: c.text, borderColor: c.border, backgroundColor: c.surface, minHeight: 72, paddingTop: space.sm }, type.body]} />
      <AppText variant="caption" tone="muted">
        區塊名稱可以留空白：留空白＝這個區塊不顯示標題列，教材直接接在上一個區塊後面顯示。{"\n"}想讓「封面文字」換行，直接按鍵盤的「換行」即可（例如「第一天」換行「下午」）；只有封面文字會照你換的行顯示，其他地方一律單行。
      </AppText>
      <Check label="顯示在上拉選單（學員從寰宇大學點進來時，選單會列出這個區塊）" value={inSheet} onChange={setInSheet} />
      {inSheet ? (
        <SettingsBlocks>
          {lesson ? (
            <View style={{ gap: space.xs }}>
              <AppText variant="callout" tone="muted">
                區塊封面（沒上傳時，用下面第一個品牌的 logo）
              </AppText>
              <LessonArt lesson={lesson} onChanged={invalidate} />
            </View>
          ) : (
            <AppText variant="caption" tone="muted">
              區塊封面要等區塊建立後，再按區塊旁的鉛筆上傳；沒上傳時，有選品牌就用品牌 logo。
            </AppText>
          )}
          {/* 教材卡已設定的品牌、分類：區塊固定帶著、不能取消，只能再加（杜杜龍 2026-12-08 上層鎖住、下層可再加）。 */}
          <BrandField value={brandIds} onChange={setBrandIds} locked={course.brandIds ?? []} lockedBy="教材卡" />
          <CategoryField value={cats} onChange={setCats} locked={(course.category ?? "").split(/[、,，]+/).map((x) => x.trim()).filter(Boolean)} lockedBy="教材卡" />
        </SettingsBlocks>
      ) : null}
      <AppText variant="caption" tone="muted">
        區塊底下（到下一個區塊之前）的教材屬於這個區塊；學員點區塊標題可以收合，預設都是收起。用上下移動可以調整區塊的順序。
      </AppText>
    </EditSheet>
  );
}

/**
 * 清單編輯模式（杜杜龍 2026-11-18）：每個區塊一張卡（區塊標題列＋底下的教材＋「新增教材到這個區塊」），「新增區塊」獨立放在最下面。
 * 區塊的上下移動＝整個區塊（連同底下的教材）一起移；教材的上下移動只在區塊內。
 */
export function BlockEditList({ course, only, extraMovable, items, onEdit, onMoveItem, onMoveBlock, onCopy, onDelete, onDeleteGroup, onAddMaterial, onAddBlock, onMoveTo, onPickMove, onAddPhotos, busy, initialOpen, onOpenChange }: { /** 教材列用瀏覽時的同一個元件，需要整門課的資料（杜杜龍 2026-12-11）。 */ course: CourseDetail; /** 只列出符合的教材（編輯模式「附件」分頁＝非影片教材，杜杜龍 2026-12-10）；區塊照樣全部列出、整塊移動仍以完整內容移動。 */ only?: (l: Lesson) => boolean; /** 一進編輯模式就展開的區塊（＝瀏覽時展開的那些）。 */ initialOpen?: string[]; /** 展開的區塊改變時通知（回到瀏覽時同一個區塊照樣展開）。 */ onOpenChange?: (ids: string[]) => void; /** 未歸區塊整組刪除。 */ onDeleteGroup?: (items: Lesson[]) => void; /** 區塊「新增照片」（杜杜龍 2026-11-24，只有開放的課程；區塊要有 photoKey 才出現）。 */ onAddPhotos?: (head: Lesson) => void; /** 區塊外還有可以拉進區塊的項目（套裝課程的課程章節）。 */ extraMovable?: boolean; onMoveTo: (l: Lesson) => void; onPickMove: (blockId: string) => void; items: Lesson[]; onEdit: (l: Lesson) => void; onMoveItem: (group: Lesson[], from: number, to: number) => void; onMoveBlock: (groups: Lesson[][], from: number, to: number) => void; onCopy: (l: Lesson) => void; onDelete: (l: Lesson) => void; onAddMaterial: (blockId?: string) => void; onAddBlock: () => void; busy: boolean }) {
  // 編輯模式不強制收起區塊（杜杜龍 2026-12-07，取代 2026-11-18 的「預設全部收起、只展開一個」）：
  // 一進編輯模式，瀏覽時展開著的區塊照樣展開；可以同時展開多個，各自按「展開／收起」。
  const [open, setOpen] = useState<Set<string>>(() => new Set(initialOpen ?? []));
  const isOpen = (id: string) => open.has(id);
  const toggle = (id: string) => {
    const next = new Set(open);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setOpen(next);
    onOpenChange?.([...next]);
  };
  const rows = items.filter((l) => !l.full);
  // 切成區塊：每組 = [區塊標題, 底下的教材…]；最前面還沒歸區塊的教材自成一組（沒有標題）。
  const groups: Lesson[][] = [];
  for (const l of rows) {
    if (l.section || !groups.length) groups.push([l]);
    else groups[groups.length - 1]!.push(l);
  }
  const full = only ? [] : items.filter((l) => l.full);
  return (
    <View style={{ gap: space.sm }}>
      {groups.map((g, gi) => {
        const head = g[0]!.section ? g[0]! : null;
        const body = (head ? g.slice(1) : g).filter((l) => !only || only(l));
        if (!head && !body.length) return null; // 「檔案」分頁：未歸區塊的教材裡沒有非影片教材就不顯示這一組
        const blockCount = groups.filter((x) => x[0]!.section).length;
        const realIdx = groups.filter((x) => x[0]!.section).indexOf(g); // 只算有標題的區塊，沒標題的那組不能移動
        return (
          <Card key={g[0]!.id} style={{ paddingVertical: 0, paddingHorizontal: 0, overflow: "hidden" }}>
            {/* 區塊標題列和瀏覽時一模一樣（杜杜龍 2026-12-10）：同一個綠色標題列 ListSection（數量圓圈、名稱、箭頭、高度、位置都相同）；
                瀏覽時右側的「加入清單、分享」在編輯模式換成上移、下移、鉛筆（編輯區塊）、刪除，直接放在標題列上（杜杜龍 2026-12-10 不要收進「⋯」）。 */}
            {head ? (
              <View nativeID={`blk-${head.id}`} style={{ paddingHorizontal: space.sm }}>
                <ListSection
                  title={head.title.trim() || "（無標題，前台不顯示）"}
                  count={body.length + (only ? 0 : blockPhotoCount(head))}
                  open={isOpen(head.id)}
                  onToggle={() => toggle(head.id)}
                  actions={
                    <RowButtons>
                      <HeadButton icon="arrow-up" label={`區塊上移 ${head.title}`} onPress={() => onMoveBlock(groups, gi, gi - 1)} disabled={busy || realIdx <= 0} />
                      <HeadButton icon="arrow-down" label={`區塊下移 ${head.title}`} onPress={() => onMoveBlock(groups, gi, gi + 1)} disabled={busy || realIdx >= blockCount - 1} />
                      <BlockMenu head={head} onEdit={onEdit} onDelete={onDelete} busy={busy} />
                    </RowButtons>
                  }
                />
              </View>
            ) : null /* 未歸區塊和檢視時一樣不顯示標題列、一直展開（杜杜龍 2026-12-11）；整組刪除鈕移到卡片下方 */}
            {head && !isOpen(head.id) ? null : body.length ? (
              <EditLessonRows course={course} group={body} word="教材" onEdit={onEdit} onMove={(i, j) => onMoveItem(body, i, j)} onCopy={onCopy} onDelete={onDelete} busy={busy} bare onMoveTo={blockCount > 1 || (!head && blockCount >= 1) ? onMoveTo : undefined} />
            ) : (
              <AppText variant="callout" tone="muted" style={{ padding: space.md }}>
                {only ? "這個區塊沒有附件類的教材" : "這個區塊還沒有教材"}
              </AppText>
            )}
            {head && !isOpen(head.id) ? null : <BlockFootButtons head={head} onAddMaterial={onAddMaterial} onAddPhotos={onAddPhotos} onPickMove={head && (extraMovable || rows.some((l) => !l.section)) ? onPickMove : undefined} onDeleteAll={!head && onDeleteGroup && body.length ? () => onDeleteGroup(body) : undefined} />}
          </Card>
        );
      })}
      {!groups.length ? <Button variant="secondary" label="新增教材" icon="add" onPress={() => onAddMaterial()} fullWidth /> : null}
      {full.length ? <EditLessonRows course={course} group={full} word="教材" onEdit={onEdit} onMove={() => undefined} onCopy={onCopy} onDelete={onDelete} busy={busy} /> : null}
      {/* 區塊是獨立的區域：新增區塊不跟教材清單混在一起（杜杜龍 2026-11-18）。 */}
      <Button variant="secondary" label="新增區塊" icon="folder-open-outline" onPress={onAddBlock} fullWidth />
    </View>
  );
}

/** 區塊標題列右側的小鈕：和瀏覽時的「加入清單、分享」同一個大小（30×28、圖示 22），標題列高度不變。縮圖分頁的編輯鈕也用它。 */
function HeadButton({ icon, label, onPress, disabled, danger }: { icon: IconName; label: string; onPress: () => void; disabled?: boolean; danger?: boolean }) {
  const { c } = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} disabled={disabled} hitSlop={{ top: 8, bottom: 8, left: 3, right: 6 }} style={({ pressed }) => [{ width: 30, height: 28, alignItems: "center", justifyContent: "center" }, disabled && { opacity: 0.4 }, pressed && { opacity: 0.6 }]}>
      <Icon name={icon} size={22} color={danger ? c.danger : c.accent} />
    </Pressable>
  );
}

/** 區塊標題列的「⋯」：編輯區塊、刪除區塊（杜杜龍 2026-12-11 同意精簡成上移、下移、⋯，和教材列一致；上下移不收進去）。 */
function BlockMenu({ head, onEdit, onDelete, busy }: { head: Lesson; onEdit: (l: Lesson) => void; onDelete: (l: Lesson) => void; busy: boolean }) {
  const { c } = useTheme();
  const [menu, setMenu] = useState(false);
  const name = head.title.trim() || "（沒有名稱的區塊）";
  const pick = (fn: (l: Lesson) => void) => () => (setMenu(false), fn(head));
  return (
    <>
      <HeadButton icon="ellipsis-horizontal" label={`區塊更多：${name}`} onPress={() => setMenu(true)} disabled={busy} />
      {menu ? (
        <BottomSheet onClose={() => setMenu(false)}>
          <AppText variant="headline" numberOfLines={2}>
            區塊：{name}
          </AppText>
          <SheetRow leading={<Icon name="create-outline" size={22} color={c.accent} />} title="編輯區塊" onPress={pick(onEdit)} />
          <SheetRow leading={<Icon name="trash-outline" size={22} color={c.danger} />} title="刪除區塊" chevron={false} onPress={pick(onDelete)} />
          <Button variant="cancel" label="關閉" onPress={() => setMenu(false)} fullWidth />
        </BottomSheet>
      ) : null}
    </>
  );
}

/** 區塊展開後最下面的「新增教材／新增照片／移動教材」（列表與縮圖的編輯狀態共用）。 */
export function BlockFootButtons({ head, onAddMaterial, onAddPhotos, onPickMove, onDeleteAll }: { head: Lesson | null; onAddMaterial: (blockId?: string) => void; onAddPhotos?: (head: Lesson) => void; onPickMove?: (blockId: string) => void; /** 未歸區塊：整組刪除（原本在標題列，標題列拿掉後移到這裡）。 */ onDeleteAll?: () => void }) {
  return (
    <View style={{ padding: space.sm }}>
      <View style={{ flexDirection: "row", gap: space.sm }}>
        <View style={{ flex: 1 }}>
          <Button variant="secondary" label="新增教材" icon="add" onPress={() => onAddMaterial(head?.id)} fullWidth />
        </View>
        {head?.photoKey && onAddPhotos ? (
          <View style={{ flex: 1 }}>
            <Button variant="secondary" label="新增照片" icon="images-outline" onPress={() => onAddPhotos(head)} fullWidth />
          </View>
        ) : null}
        {head && onPickMove ? (
          <View style={{ flex: 1 }}>
            <Button variant="secondary" label="移動教材" icon="swap-vertical" onPress={() => onPickMove(head.id)} fullWidth />
          </View>
        ) : null}
        {onDeleteAll ? (
          <View style={{ flex: 1 }}>
            <Button variant="cancel" label="全部刪除" icon="trash-outline" onPress={onDeleteAll} fullWidth />
          </View>
        ) : null}
      </View>
    </View>
  );
}

/**
 * 縮圖分頁編輯狀態（杜杜龍 2026-12-10「縮圖模式的編輯狀態也要保留原本展示的樣子」）：區塊格子名稱下方的一排編輯鈕。
 * 格子是左右排列，所以用「往前、往後」（＝列表的上移、下移）。
 */
export function ThumbBlockTools({ head, canBack, canForward, onBack, onForward, onEdit, onDelete, busy }: { head: Lesson; canBack: boolean; canForward: boolean; onBack: () => void; onForward: () => void; onEdit: (l: Lesson) => void; onDelete: (l: Lesson) => void; busy: boolean }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 2, marginTop: 2 }}>
      <HeadButton icon="arrow-back" label={`區塊往前移 ${head.title}`} onPress={onBack} disabled={busy || !canBack} />
      <HeadButton icon="arrow-forward" label={`區塊往後移 ${head.title}`} onPress={onForward} disabled={busy || !canForward} />
      <BlockMenu head={head} onEdit={onEdit} onDelete={onDelete} busy={busy} />
    </View>
  );
}

/**
 * 教材列的編輯鈕（杜杜龍 2026-12-11，列表與縮圖共用）：只留「上移、下移、⋯」三顆；
 * 「⋯」打開上拉選單＝編輯、複製、移到其他區塊、刪除（上移下移不收進去）。點整列＝打開編輯面板。
 */
export function ThumbRowTools({ lesson, index, count, onMove, onCopy, onEdit, onDelete, onMoveTo, busy, side }: { /** 放在列的右上角（列表）；不傳＝放在文字下方（縮圖）。 */ side?: boolean; lesson: Lesson; index: number; count: number; onMove: (from: number, to: number) => void; onCopy: (l: Lesson) => void; onEdit: (l: Lesson) => void; onDelete: (l: Lesson) => void; onMoveTo?: (l: Lesson) => void; busy: boolean }) {
  const { c } = useTheme();
  const [menu, setMenu] = useState(false);
  const movable = !lesson.full && index >= 0;
  const pick = (fn: (l: Lesson) => void) => () => (setMenu(false), fn(lesson));
  const lead = (name: IconName, danger?: boolean) => <Icon name={name} size={22} color={danger ? c.danger : c.accent} />;
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 2, marginTop: side ? 0 : 4 }}>
      {movable ? (
        <>
          <HeadButton icon="arrow-up" label={`上移：${lesson.title}`} onPress={() => onMove(index, index - 1)} disabled={busy || index <= 0} />
          <HeadButton icon="arrow-down" label={`下移：${lesson.title}`} onPress={() => onMove(index, index + 1)} disabled={busy || index >= count - 1} />
        </>
      ) : null}
      <HeadButton icon="ellipsis-horizontal" label={`更多：${lesson.title}`} onPress={() => setMenu(true)} disabled={busy} />
      {menu ? (
        <BottomSheet onClose={() => setMenu(false)}>
          <AppText variant="headline" numberOfLines={2}>
            {lesson.title}
          </AppText>
          <SheetRow leading={lead("create-outline")} title="編輯" onPress={pick(onEdit)} />
          {movable ? <SheetRow leading={lead("copy-outline")} title="複製一份" onPress={pick(onCopy)} /> : null}
          {movable && onMoveTo ? <SheetRow leading={lead("folder-open-outline")} title="移到其他區塊" onPress={pick(onMoveTo)} /> : null}
          <SheetRow leading={lead("trash-outline", true)} title="刪除" chevron={false} onPress={pick(onDelete)} />
          <Button variant="cancel" label="關閉" onPress={() => setMenu(false)} fullWidth />
        </BottomSheet>
      ) : null}
    </View>
  );
}

/** 新增章節：與編輯同一個面板，名稱、分享者、日期、影音、時間軸一次設定完，按「新增」後依序送出。 */
export function NewLessonSheet({ course, onClose }: { course: CourseDetail; onClose: () => void }) {
  return <ChapterSheet course={course} onClose={onClose} />;
}

/**
 * 影片教材（原「章節」）的完整設定：上方是全站共用的【教材基本資料模組】（主題／總結、分享者、標題、獎銜、職稱、活動日期＋同課程，
 * `lesson-info.tsx`），下方是影音上傳模組（YouTube／Mux／音檔、複製連結、時間軸）與封面、播放檢查；沒傳 lesson＝新增。
 * 杜杜龍 2026-12-04：不再有舊的章節格式（「第 N 堂」大標題、「章節名稱」），與其他教材同一種格式。
 */
function ChapterSheet({ course, lesson, onClose }: { course: CourseDetail; lesson?: Lesson; onClose: () => void }) {
  const { member, invalidate } = useSession();
  const isNew = !lesson;
  const allowMux = isSuperAdmin(member);

  const [info, setInfo] = useState<LessonInfo>(() => lessonInfoOf(course, lesson));
  const [media, setMedia] = useState<MediaDraft>(() => (lesson ? mediaDraftOf(lesson) : emptyMediaDraft()));
  const [extras, setExtras] = useState<ExtraDraft[]>(() => extrasOf(lesson)); // 附件（杜杜龍 2026-12-10）
  const [createdId, setCreatedId] = useState<string | null>(null);
  const mediaDone = useRef(false);
  const extrasDone = useRef(false);
  const id = lesson?.id ?? createdId ?? undefined;
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ tone: "success" | "danger" | "info"; text: string } | null>(null);

  // 影片來源／長度等在別處（上傳音檔、選 Mux）改變後，欄位跟著重設成最新內容。
  const sig = `${lesson?.media?.type}:${lesson?.media?.ref}:${lesson?.coverUrl}:${lesson?.posterUrl}:${lesson?.minutes}`;
  useEffect(() => {
    if (lesson) setMedia(mediaDraftOf(lesson));
  }, [sig]); // eslint-disable-line react-hooks/exhaustive-deps

  const rangeError = mediaDraftError(media) ?? extrasError(extras);
  const currentKind = lesson?.media?.type ?? "demo";
  const dirty = extrasDirty(extras, lesson) || (lesson ? lessonInfoDirty(info, course, lesson) || mediaDraftDirty(media, lesson) : !!createdId || lessonInfoDirty(info, course) || mediaDraftDirty(media));

  const save = async (): Promise<boolean> => {
    if (!lesson) return false;
    if (!infoTitle(info)) return setMsg({ tone: "danger", text: "請輸入標題" }), false;
    if (rangeError) return setMsg({ tone: "danger", text: rangeError }), false;
    setBusy("save");
    setMsg(null);
    try {
      const body: Record<string, unknown> = { ...lessonInfoBody(info, course, lesson), ...mediaDraftBody(media) };
      await api("PATCH", `/admin/lessons/${lesson.id}`, body);
      await commitExtras(lesson.id, extras, lesson);
      invalidate();
      return true;
    } catch (err) {
      invalidate();
      setMsg({ tone: "danger", text: (err as Error).message });
      return false;
    } finally {
      setBusy(null);
    }
  };

  // 新增：先建立教材，再依序送出影音設定與音檔。中途失敗時教材已建立，再按「新增」只補沒完成的部分（不會重複建立）。
  const create = async () => {
    if (!infoTitle(info)) return setMsg({ tone: "danger", text: "請輸入標題" });
    if (rangeError) return setMsg({ tone: "danger", text: rangeError });
    setBusy("create");
    setMsg(null);
    let made = !!createdId;
    try {
      let lessonId = createdId ?? undefined;
      if (!lessonId) {
        const before = new Set(course.lessons.map((l) => l.id));
        const date = infoDate(info);
        const detail = await api<CourseDetail>("POST", `/admin/courses/${course.id}/lessons`, { title: infoTitle(info), sharer: info.sharer, sharerRank: info.sharerRank, sharerTitle: info.sharerTitle, ...(date ? { eventDate: date } : {}), isSpeaker: info.isSpeaker, isSummary: info.isSummary });
        lessonId = detail.lessons.find((l) => !before.has(l.id))?.id;
        if (!lessonId) throw Error("新增失敗，請重新整理後再試");
        setCreatedId(lessonId);
        made = true;
        const extras = info.extras.filter((x) => x.name.trim());
        if (extras.length) await api("PATCH", `/admin/lessons/${lessonId}`, { extraSharers: extras.map((x) => ({ name: x.name.trim(), rank: x.rank, title: x.title.trim() })) });
      }
      if (!mediaDone.current) {
        if (mediaDraftDirty(media)) await api("PATCH", `/admin/lessons/${lessonId}`, mediaDraftBody(media));
        await commitMediaDraft(lessonId, media);
        mediaDone.current = true;
      }
      if (!extrasDone.current) {
        await commitExtras(lessonId, extras);
        extrasDone.current = true;
      }
      invalidate();
      onClose();
    } catch (e) {
      invalidate();
      setMsg({ tone: "danger", text: `${made ? "教材已建立，但後續設定沒有全部完成：" : ""}${(e as Error).message}${made ? "。可再按「新增」補完。" : ""}` });
    } finally {
      setBusy(null);
    }
  };
  const check = async () => {
    if (!lesson) return;
    setBusy("check");
    try {
      const r = await api<{ ok: boolean; message: string }>("GET", `/admin/lessons/${lesson.id}/check`);
      setMsg({ tone: r.ok ? "success" : "danger", text: r.message });
    } catch (err) {
      setMsg({ tone: "danger", text: (err as Error).message });
    } finally {
      setBusy(null);
    }
  };

  return (
    <EditSheet
      title={isNew ? "新增教材" : ""}
      onClose={onClose}
      onSave={isNew ? create : async () => void ((await save()) && onClose())}
      saveLabel={isNew ? "新增" : "儲存"}
      dirty={dirty}
      busy={busy === "create" || busy === "save"}
      error={msg?.tone === "danger" ? msg.text : null}
    >
      <LessonInfoFields course={course} lesson={lesson} value={info} onChange={setInfo} extras={{ value: extras, onChange: setExtras }} />
      {lesson && (course.chapterCovers || lesson.media?.type === "youtube" || lesson.media?.type === "mux") ? (
        <FormBlock collapsible title="封面">
          <LessonArt lesson={lesson} onChanged={invalidate} />
        </FormBlock>
      ) : null}
      {/* 影音來源一欄（杜杜龍 2026-12-10 分欄收起）：新增時一開始就展開，編輯時預設收起。 */}
      <FormBlock collapsible defaultOpen={isNew} title="影音來源">
        <MediaUploadModule draft={media} onChange={setMedia} allowMux={allowMux} lesson={lesson} lessonId={id} courseId={course.id} onUploaded={invalidate} onBusyChange={(b) => setBusy(b ? "upload" : null)} lengthLabel="影片長度" />
        {isNew && (allowMux || course.chapterCovers) ? (
          <AppText variant="caption" tone="muted">
            {[allowMux ? "Mux 影片" : "", course.chapterCovers ? "教材封面" : ""].filter(Boolean).join("、")}要在教材建立後，再點教材旁的鉛筆設定。
          </AppText>
        ) : null}
        {!isNew && (currentKind === "mux" || currentKind === "audio") ? (
          <View style={styles.row}>
            <Button variant="secondary" label="播放檢查" icon="pulse-outline" loading={busy === "check"} disabled={!!busy} onPress={check} />
          </View>
        ) : null}
      </FormBlock>
      {!isNew && msg?.tone === "success" ? <NoticeBox tone={msg.tone} text={msg.text} /> : null}
    </EditSheet>
  );
}

/**
 * 課程頁編輯模式的教材清單（杜杜龍 2026-12-11：長相和瀏覽時完全一樣）：每列＝瀏覽用的同一個 `MaterialRow`
 * （頭像／圖示、標題不加編號、上台者那一行、附件小圖示），只有右上角的「加入清單、分享」換成「上移、下移、⋯」（`ThumbRowTools side`）。
 */
export function EditLessonRows({ course, group, onEdit, onMove, onCopy, onDelete, busy, bare, onMoveTo }: { course: CourseDetail; /** 放在區塊卡片裡時不再自己畫外框。 */ bare?: boolean; /** 有傳＝「⋯」裡多一項「移到其他區塊」。 */ onMoveTo?: (l: Lesson) => void; group: Lesson[]; word?: string; onEdit: (l: Lesson) => void; onMove: (from: number, to: number) => void; onCopy: (l: Lesson) => void; onDelete: (l: Lesson) => void; busy: boolean }) {
  // 「完整版影片」永遠在最後一列：不能上下移、不能複製；其他列的上下移只在它們之間進行。
  const movable = group.filter((l) => !l.full).length;
  const Wrap = bare ? View : Card;
  return (
    <Wrap style={bare ? { paddingHorizontal: space.sm } : { paddingVertical: 0, paddingHorizontal: space.sm }}>
      {group.map((lesson, i) => (
        <MaterialRow key={lesson.id} course={course} lesson={lesson} edit={{ side: true, onPress: () => onEdit(lesson), tools: <ThumbRowTools side lesson={lesson} index={lesson.full ? -1 : i} count={movable} busy={busy} onMove={onMove} onCopy={onCopy} onEdit={onEdit} onDelete={onDelete} onMoveTo={onMoveTo} /> }} />
      ))}
    </Wrap>
  );
}


const styles = StyleSheet.create({
  twoCol: { flexDirection: "row", gap: space.sm },
  checkRow: { flexDirection: "row", alignItems: "center", gap: space.sm },
  dateHead: { flexDirection: "row", alignItems: "center" },
  sameCheck: { flexDirection: "row", alignItems: "center", gap: space.xs, minHeight: minTouch, paddingLeft: space.sm },
  row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: space.sm },
  input: { minHeight: minTouch, borderWidth: 1, borderRadius: radius.md, paddingHorizontal: space.md },
  moveBtn: { alignSelf: "flex-start", marginLeft: space.sm, marginBottom: 4, flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 10, minHeight: 28, borderRadius: 999, borderWidth: 1 },
  lessonRow: { flexDirection: "row", alignItems: "center", gap: 4, paddingVertical: space.xs, borderBottomWidth: StyleSheet.hairlineWidth },
  lessonMain: { flex: 1, minWidth: 0, minHeight: minTouch, justifyContent: "center", paddingLeft: space.sm },
});

/** 把教材移到另一個區塊（杜杜龍 2026-11-18）：列出所有區塊，點一個就搬到那個區塊的最後面。 */
export function MoveToBlockSheet({ items, lesson, onPick, onClose }: { items: Lesson[]; lesson: Lesson; onPick: (blockId: string) => void; onClose: () => void }) {
  const heads = items.filter((l) => l.section);
  const current = (() => {
    let cur: string | null = null;
    for (const l of items) {
      if (l.section) cur = l.id;
      if (l.id === lesson.id) return cur;
    }
    return null;
  })();
  return (
    <BottomSheet onClose={onClose}>
      <AppText variant="headline" numberOfLines={2}>
        移動「{lesson.title}」到哪個區塊？
      </AppText>
      <SheetScroll>
        {heads.map((h) => (
          <SheetRow key={h.id} title={`📂 ${h.title}`} disabled={h.id === current} onPress={() => onPick(h.id)} chevron={h.id !== current} right={h.id === current ? <AppText tone="muted">目前所在</AppText> : undefined} />
        ))}
      </SheetScroll>
      <Button variant="cancel" label="取消" onPress={onClose} fullWidth />
    </BottomSheet>
  );
}

/** 勾選本清單的教材，一次移到指定區塊的最後面（杜杜龍 2026-11-18）：列出清單內所有教材（依區塊分組），已在該區塊的灰掉不能勾。 */
export function PickMaterialsSheet({ items, blockId, onMove, onClose }: { items: Lesson[]; blockId: string; onMove: (ids: string[]) => void; onClose: () => void }) {
  const { c } = useTheme();
  const [sel, setSel] = useState<Set<string>>(new Set());
  const target = items.find((l) => l.id === blockId);
  // 每個教材目前所在的區塊
  let cur: string | null = null;
  const rows = items.map((l) => {
    if (l.section) cur = l.id;
    return { l, block: l.section ? l.id : cur };
  });
  const toggle = (id: string) =>
    setSel((x) => {
      const n = new Set(x);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  // 每個區塊可「一鍵全選」（杜杜龍 2026-11-23）：只算還不在目標區塊的教材；全部都選了就變成「取消全選」。
  const selectable = (blockKey: string | null) => (blockKey === blockId ? [] : rows.filter((r) => !r.l.section && r.block === blockKey).map((r) => r.l.id));
  const GroupHead = ({ title, ids }: { title: string; ids: string[] }) => {
    const all = ids.length > 0 && ids.every((id) => sel.has(id));
    return (
      <View style={{ flexDirection: "row", alignItems: "center", gap: space.sm, paddingTop: space.sm }}>
        <AppText variant="callout" numberOfLines={1} style={{ flex: 1, fontWeight: "800", color: c.accentText }}>
          {title}
        </AppText>
        {ids.length ? (
          <Pressable accessibilityRole="button" accessibilityLabel={`${all ? "取消全選" : "全選"} ${title}`} onPress={() => setSel((x) => { const n = new Set(x); for (const id of ids) all ? n.delete(id) : n.add(id); return n; })} style={{ minHeight: minTouch - 8, paddingHorizontal: space.md, borderRadius: radius.pill, borderWidth: 1.5, borderColor: c.accent, justifyContent: "center" }}>
            <AppText variant="callout" style={{ color: c.accentText, fontWeight: "800" }}>{all ? "取消全選" : `全選（${ids.length}）`}</AppText>
          </Pressable>
        ) : null}
      </View>
    );
  };
  return (
    <BottomSheet onClose={onClose}>
      <AppText variant="headline" numberOfLines={2}>
        勾選要移到「{target?.title}」的教材
      </AppText>
      <SheetScroll>
        {rows[0] && !rows[0].l.section && selectable(null).length ? <GroupHead title="未歸區塊的教材" ids={selectable(null)} /> : null}
        {rows.map(({ l, block }) =>
          l.section ? (
            <GroupHead key={l.id} title={`📂 ${l.title}`} ids={selectable(l.id)} />
          ) : (
            <Pressable key={l.id} accessibilityRole="checkbox" accessibilityState={{ checked: sel.has(l.id), disabled: block === blockId }} disabled={block === blockId} onPress={() => toggle(l.id)} style={{ minHeight: minTouch, flexDirection: "row", alignItems: "center", gap: space.sm, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border, opacity: block === blockId ? 0.4 : 1 }}>
              <Icon name={sel.has(l.id) || block === blockId ? "checkbox" : "square-outline"} size={26} color={sel.has(l.id) || block === blockId ? c.accent : c.textMuted} />
              <AppText variant="body" numberOfLines={2} style={{ flex: 1 }}>
                {l.title}
              </AppText>
              {block === blockId ? <AppText variant="caption" tone="muted">已在此區塊</AppText> : null}
            </Pressable>
          ),
        )}
      </SheetScroll>
      <View style={{ flexDirection: "row", gap: space.sm }}>
        <View style={{ flex: 1 }}>
          <Button variant="cancel" label="取消" onPress={onClose} fullWidth />
        </View>
        <View style={{ flex: 1 }}>
          <Button label={sel.size ? `移動（${sel.size}）` : "移動"} disabled={!sel.size} onPress={() => onMove([...sel])} fullWidth />
        </View>
      </View>
    </BottomSheet>
  );
}

/**
 * 刪除有內容的區塊時，讓杜杜龍選怎麼處理裡面的教材（杜杜龍 2026-12-11）：
 * 「連同教材一起刪除」或「教材全部移到另一個區塊」（含最上方沒有名稱的「未歸區塊」），移過去的教材接在那個區塊最後面。
 */
export function DeleteBlockSheet({ items, head, count, onDeleteAll, onMoveTo, onClose }: { items: Lesson[]; head: Lesson; count: number; onDeleteAll: () => void; onMoveTo: (blockId: string | null) => void; onClose: () => void }) {
  const { c } = useTheme();
  const [step, setStep] = useState<"ask" | "pick">("ask");
  const heads = items.filter((l) => l.section && l.id !== head.id);
  const name = head.title.trim() || "（沒有名稱的區塊）";
  return (
    <BottomSheet onClose={onClose}>
      <AppText variant="headline" numberOfLines={2}>
        {step === "ask" ? `刪除區塊「${name}」` : "教材要移到哪個區塊？"}
      </AppText>
      {step === "ask" ? (
        <>
          <AppText tone="muted">這個區塊裡有 {count} 份教材，要怎麼處理？</AppText>
          <SheetRow leading={<Icon name="folder-open-outline" size={22} color={c.accent} />} title="教材全部移到另一個區塊" subtitle="只刪掉區塊本身，教材保留" onPress={() => setStep("pick")} />
          <SheetRow leading={<Icon name="trash-outline" size={22} color={c.danger} />} chevron={false} title={`連同 ${count} 份教材一起刪除`} subtitle="音檔與附件也一併刪除，無法復原" onPress={onDeleteAll} />
        </>
      ) : (
        <SheetScroll>
          <SheetRow title="📂 最上方（未歸區塊）" onPress={() => onMoveTo(null)} />
          {heads.map((h) => (
            <SheetRow key={h.id} title={`📂 ${h.title.trim() || "（沒有名稱的區塊）"}`} onPress={() => onMoveTo(h.id)} />
          ))}
        </SheetScroll>
      )}
      <Button variant="cancel" label={step === "ask" ? "取消" : "上一步"} onPress={() => (step === "ask" ? onClose() : setStep("ask"))} fullWidth />
    </BottomSheet>
  );
}
