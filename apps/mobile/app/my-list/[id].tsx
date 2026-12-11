import Ionicons from "@expo/vector-icons/Ionicons";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { Platform, Pressable, StyleSheet, View } from "react-native";
import { SafeImage as Image } from "@/ui/safe-image";
import { api, clearApiCache, LIST_COVER_COLORS, resolveUrl } from "@/api/client";
import { confirmSheet } from "@/features/confirm";
import { EditSheet } from "@/features/course-edit/edit-sheet";
import { PageHeader } from "@/features/page-header";
import { useMemberNumberGate } from "@/features/my-lists/member-number-gate";
import { FormBlock, SettingsBlocks } from "@/ui/form-block";
import { type ListItem } from "@/features/my-lists/item-row";
import { coverFill, ListCover, type ListCoverMode } from "@/features/my-lists/list-cover";
import { ListPageBody } from "@/features/my-lists/list-page";
import { SOURCE_LABEL } from "@/features/my-lists/links";
import { bumpMark, resetMarks } from "@/features/my-lists/store";
import { useUnsavedPrompt } from "@/lib/settings-page";
import { absoluteUrl } from "@/lib/share";
import { useApi, useSession } from "@/state/session";
import { useTheme } from "@/theme/theme";
import { radius, space } from "@/theme/tokens";
import { AppText, Button, Card, Check, ErrorView, Field, LoadingView, Screen, SegmentTabs, TopBarButton } from "@/ui";
import { BottomSheet, SheetScroll } from "@/ui/bottom-sheet";
import { flashText } from "@/ui/flash-notice";

type Stats = { clicks: number; people: number; bySource: Record<string, number>; days: { day: string; n: number }[]; shares: number; copies: number; items: { id: string; title: string; n: number; missing: boolean }[] };
type Detail = { id: string; title: string; subtitle: string; showCard: boolean; slug: string; url: string; coverItemId: string | null; coverMode: ListCoverMode; coverUrl: string | null; coverBgUrl: string | null; coverBgId: string | null; coverColor: string | null; coverText: string | null; coverTextRaw: string; itemCoverUrl: string | null; coverBgChoiceUrl: string | null; clicks: number; items: ListItem[]; stats: Stats };

/**
 * 我的清單內頁（杜杜龍 2026-12-09 改版：主人看到的＝分享出去訪客看到的）：
 * 頁面本體和公開清單頁共用 `ListPageBody`（個人資訊卡、封面、標題＋副標題、內容列）；分享／邀請／QR Code 用上方工具列的「邀請」（PageHeader）。
 * 上方工具列「編輯」進入編輯模式：最上面多一條編輯工具（勾選是否顯示個人資訊卡、更換封面、成效、網址與刪除），標題與副標題點一下原地修改，內容列右邊出現「⋯」。
 * 舊的「內容｜成效｜設定」三個分頁與頁面裡的「分享／複製網址」鈕已移除。
 */
export default function MyListScreen() {
  const { c } = useTheme();
  const { member } = useSession();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, error, loading, reload } = useApi<Detail>(id ? `/my-lists/${id}` : null);
  const [d, setD] = useState<Detail | null>(null);
  const [editMode, setEditMode] = useState(false);
  const [titleDraft, setTitleDraft] = useState<string | null>(null);
  const [subDraft, setSubDraft] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [sheet, setSheet] = useState<"cover" | "stats" | "settings" | null>(null);
  // 第一次分享要先填會員編號（杜杜龍 2026-12-10）：存好後重新讀清單，邀請面板才會用新編號的網址。
  const numberGate = useMemberNumberGate(async () => {
    const r = await api<Detail>("GET", `/my-lists/${id}`).catch(() => null);
    if (r) setD(r);
  });
  useEffect(() => {
    if (data) setD(data);
  }, [data]);
  const titleDirty = !!d && titleDraft !== null && titleDraft.trim() !== d.title;
  const subDirty = !!d && subDraft !== null && subDraft.trim() !== d.subtitle;
  const patch = async (body: Record<string, unknown>, ok: string): Promise<boolean> => {
    if (!d) return false;
    try {
      const r = await api<Detail>("PATCH", `/my-lists/${d.id}`, body);
      setD((x) => (x ? { ...x, ...r } : x));
      clearApiCache(); // 清單列表（我 › 我的清單）的縮圖、名稱要跟著同步
      flashText(ok);
      return true;
    } catch (e) {
      flashText(e instanceof Error ? e.message : "儲存失敗");
      return false;
    }
  };
  // 標題／副標題：離開輸入框（或按 Enter）就自動存；沒改就直接收起。
  const saveTitle = async () => {
    if (titleDraft === null || !d) return true;
    const t = titleDraft.trim();
    if (t === d.title) return setTitleDraft(null), true;
    if (!t) return flashText("清單名稱不能空白"), false;
    const ok = await patch({ title: t }, "已儲存標題");
    if (ok) setTitleDraft(null);
    return ok;
  };
  const saveSub = async () => {
    if (subDraft === null || !d) return true;
    const t = subDraft.trim();
    if (t === d.subtitle) return setSubDraft(null), true;
    const ok = await patch({ subtitle: t }, t ? "已儲存副標題" : "已清除副標題");
    if (ok) setSubDraft(null);
    return ok;
  };
  // 改到一半按上一頁／返回手勢：詢問儲存、放棄或繼續編輯（全站「上一頁一律要攔」）。
  useUnsavedPrompt({
    dirty: titleDirty || subDirty,
    save: async () => (await saveTitle()) && (await saveSub()),
    discard: () => {
      setTitleDraft(null);
      setSubDraft(null);
    },
  });
  if (error && !d) return <Screen header={false}><ErrorView message={error} onRetry={reload} /></Screen>;
  if (!d || loading) return <Screen header={false}><LoadingView /></Screen>;

  const done = async () => {
    if ((await saveTitle()) && (await saveSub())) setEditMode(false);
  };
  const remove = async (it: ListItem) => {
    if (!(await confirmSheet({ title: "從清單移除", message: `把「${it.title}」從這份清單移除？`, confirmLabel: "移除", danger: true }))) return;
    setD((x) => (x ? { ...x, items: x.items.filter((y) => y.id !== it.id) } : x));
    bumpMark({ kind: it.kind, ref: it.ref }, -1);
    api("PUT", `/my-lists/${d.id}/item`, { kind: it.kind, ref: it.ref, ref2: it.ref2, on: false }).catch(() => {
      flashText("移除失敗，已還原");
      reload();
    });
  };
  const saveNote = async (it: ListItem, note: string) => {
    if (note === it.note) return;
    try {
      await api("PATCH", `/my-lists/${d.id}/items/${it.id}`, { note });
      setD((x) => (x ? { ...x, items: x.items.map((y) => (y.id === it.id ? { ...y, note } : y)) } : x));
      flashText(note ? "已儲存備註" : "已清除備註");
    } catch (e) {
      flashText(e instanceof Error ? e.message : "儲存失敗");
    }
  };
  const editItem = d.items.find((x) => x.id === editing) ?? null;
  return (
    <>
      <PageHeader
        title={d.title}
        path={d.url}
        list={{ title: d.title }}
        beforeInvite={numberGate.check}
        extra={editMode ? <TopBarButton label="完成" accessibilityLabel="完成編輯" iconName="checkmark" onPress={() => void done()} /> : <TopBarButton label="編輯" accessibilityLabel="編輯這份清單" iconName="create-outline" onPress={() => setEditMode(true)} />}
      />
      {numberGate.sheet}
      <Screen header={false}>
        <ListPageBody
          member={d.showCard ? member : null}
          cover={d}
          title={d.title}
          subtitle={d.subtitle}
          items={d.items}
          top={
            editMode ? (
              <Card style={{ gap: space.sm, borderWidth: 2, borderColor: c.accent }}>
                <AppText variant="callout" style={{ fontWeight: "800", color: c.accentText }}>
                  編輯模式：點標題或副標題可直接修改
                </AppText>
                <Check label="最上方顯示我的個人資訊卡" value={d.showCard} onChange={(v) => void patch({ showCard: v }, v ? "已顯示個人資訊卡" : "已隱藏個人資訊卡")} />
                <View style={styles.tools}>
                  <ToolChip icon="image-outline" label="更換封面" onPress={() => setSheet("cover")} />
                  <ToolChip icon="stats-chart-outline" label={`成效 ${d.stats.clicks}`} onPress={() => setSheet("stats")} />
                  <ToolChip icon="settings-outline" label="網址與刪除" onPress={() => setSheet("settings")} />
                </View>
              </Card>
            ) : null
          }
          edit={editMode ? { title: { value: d.title, draft: titleDraft, onDraft: setTitleDraft, onSave: () => void saveTitle(), maxLength: 30 }, subtitle: { value: d.subtitle, draft: subDraft, onDraft: setSubDraft, onSave: () => void saveSub(), maxLength: 80 } } : undefined}
          itemActions={
            editMode
              ? (it) => (
                  <Pressable accessibilityRole="button" accessibilityLabel={`${it.title} 的更多選項`} onPress={() => setEditing(it.id)} hitSlop={8} style={styles.more}>
                    <Ionicons name="ellipsis-horizontal" size={22} color={c.textMuted} />
                  </Pressable>
                )
              : undefined
          }
          footer={
            editMode && d.items.length ? (
              <AppText variant="caption" tone="muted">
                按列右邊的「⋯」可以寫備註、設為清單封面或移除。封面預設用第一個有封面的內容。
              </AppText>
            ) : null
          }
        />
        <View style={{ height: space.lg }} />
      </Screen>
      {sheet === "cover" ? <CoverSheet d={d} onClose={() => setSheet(null)} onDone={(r) => { setD((x) => (x ? { ...x, ...r } : x)); clearApiCache(); }} /> : null}
      {sheet === "stats" ? <StatsSheet stats={d.stats} onClose={() => setSheet(null)} /> : null}
      {sheet === "settings" ? <SettingsSheet d={d} onClose={() => setSheet(null)} onSaved={(r) => setD((x) => (x ? { ...x, ...r } : x))} /> : null}
      {editItem ? <ItemSheet key={editItem.id} item={editItem} cover={d.coverItemId === editItem.id} onClose={() => setEditing(null)} onNote={(n) => saveNote(editItem, n)} onCover={() => void patch({ coverItemId: d.coverItemId === editItem.id ? "" : editItem.id }, d.coverItemId === editItem.id ? "已改用文字封面" : "已設為清單封面")} onRemove={() => { setEditing(null); void remove(editItem); }} /> : null}
    </>
  );
}

function ToolChip({ icon, label, onPress }: { icon: React.ComponentProps<typeof Ionicons>["name"]; label: string; onPress: () => void }) {
  const { c } = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={[styles.chip, { borderColor: c.accent }]}>
      <Ionicons name={icon} size={18} color={c.accent} />
      <AppText variant="callout" style={{ fontWeight: "800", color: c.accentText }}>
        {label}
      </AppText>
    </Pressable>
  );
}

/** 成效（只有清單主人在編輯模式看得到）：點閱、來源、分享與複製、最受歡迎與沒人點過的項目。 */
function StatsSheet({ stats: s, onClose }: { stats: Stats; onClose: () => void }) {
  const { c } = useTheme();
  const max = Math.max(1, ...s.days.map((x) => x.n));
  return (
    <BottomSheet onClose={onClose}>
      <AppText variant="headline" style={{ marginBottom: space.sm }}>清單成效</AppText>
      <SheetScroll gap={space.sm}>
        <View style={{ flexDirection: "row" }}>
          <View style={{ flex: 1 }}>
            <AppText variant="display">{s.clicks}</AppText>
            <AppText variant="caption" tone="muted">
              累計點閱
            </AppText>
          </View>
          <View style={{ flex: 1 }}>
            <AppText variant="display">{s.people}</AppText>
            <AppText variant="caption" tone="muted">
              不同的人
            </AppText>
          </View>
        </View>
        <AppText variant="caption" tone="muted">
          你自己打開不計入。每天的點閱（近 14 天）：
        </AppText>
        {s.days.length === 0 ? (
          <AppText variant="callout" tone="muted">
            還沒有人點開過
          </AppText>
        ) : (
          s.days.map((x) => (
            <View key={x.day} style={styles.barRow}>
              <AppText variant="caption" tone="muted" style={{ width: 84 }}>
                {x.day.slice(5).replace("-", "/")}
              </AppText>
              <View style={{ flex: 1 }}>
                <View style={[styles.bar, { backgroundColor: c.accent, width: `${Math.max(4, (x.n / max) * 100)}%` }]} />
              </View>
              <AppText variant="caption" style={{ fontWeight: "800", width: 32, textAlign: "right" }}>
                {x.n}
              </AppText>
            </View>
          ))
        )}
        {Object.keys(s.bySource).length ? (
          <View style={{ gap: 6 }}>
            <AppText variant="caption" tone="muted">
              從哪裡點進來：
            </AppText>
            {Object.entries(s.bySource)
              .sort((a, b) => b[1] - a[1])
              .map(([k, n]) => {
                const pct = Math.round((n / Math.max(1, s.clicks)) * 100);
                return (
                  <View key={k} style={styles.barRow}>
                    <AppText variant="caption" style={{ width: 84, fontWeight: "700" }}>
                      {SOURCE_LABEL[k] ?? k}
                    </AppText>
                    <View style={{ flex: 1, height: 14, borderRadius: 7, backgroundColor: c.surfaceMuted, overflow: "hidden" }}>
                      <View style={{ height: 14, borderRadius: 7, backgroundColor: c.accent, width: `${Math.max(3, Math.min(100, pct))}%` }} />
                    </View>
                    <AppText variant="caption" style={{ fontWeight: "800", width: 64, textAlign: "right" }}>
                      {pct}%・{n}
                    </AppText>
                  </View>
                );
              })}
          </View>
        ) : null}
        <View style={{ height: 1, backgroundColor: c.border }} />
        <AppText variant="callout" style={{ fontWeight: "800" }}>
          分享與複製
        </AppText>
        <View style={{ flexDirection: "row" }}>
          <View style={{ flex: 1 }}>
            <AppText variant="display">{s.shares}</AppText>
            <AppText variant="caption" tone="muted">
              你按分享的次數
            </AppText>
          </View>
          <View style={{ flex: 1 }}>
            <AppText variant="display">{s.copies}</AppText>
            <AppText variant="caption" tone="muted">
              別人複製成自己的清單
            </AppText>
          </View>
        </View>
        {s.shares > 0 && s.clicks > 0 ? (
          <AppText variant="caption" tone="muted">
            平均每次分享帶來約 {Math.round((s.clicks / s.shares) * 10) / 10} 次點閱（分享次數從 2026/11/22 開始統計，點閱含更早的）。
          </AppText>
        ) : (
          <AppText variant="caption" tone="muted">
            分享次數從 2026/11/22 開始統計。
          </AppText>
        )}
        {s.items.length ? (
          <>
            <View style={{ height: 1, backgroundColor: c.border }} />
            <AppText variant="callout" style={{ fontWeight: "800" }}>
              最受歡迎的項目
            </AppText>
            {s.items.some((x) => x.n > 0) ? (
              s.items
                .filter((x) => x.n > 0)
                .sort((a, b) => b.n - a.n)
                .slice(0, 5)
                .map((x, i) => (
                  <View key={x.id} style={styles.barRow}>
                    <AppText variant="caption" style={{ width: 20, fontWeight: "800" }}>
                      {i + 1}
                    </AppText>
                    <AppText variant="callout" numberOfLines={2} style={{ flex: 1 }}>
                      {x.title}
                    </AppText>
                    <AppText variant="caption" style={{ fontWeight: "800" }}>
                      {x.n} 次
                    </AppText>
                  </View>
                ))
            ) : (
              <AppText variant="caption" tone="muted">
                還沒有人點開過裡面的項目（從 2026/11/22 開始統計）。
              </AppText>
            )}
            {s.items.some((x) => x.n > 0) && s.items.some((x) => x.n === 0 && !x.missing) ? (
              <>
                <AppText variant="callout" style={{ fontWeight: "800", marginTop: space.xs }}>
                  還沒人點過的項目
                </AppText>
                <AppText variant="caption" tone="muted">
                  可以考慮調整順序、換掉，或在備註寫一句推薦。
                </AppText>
                {s.items
                  .filter((x) => x.n === 0 && !x.missing)
                  .map((x) => (
                    <AppText key={x.id} variant="callout" numberOfLines={2}>
                      ・{x.title}
                    </AppText>
                  ))}
              </>
            ) : null}
          </>
        ) : null}
      </SheetScroll>
    </BottomSheet>
  );
}

/** 網址與刪除：自訂網址名稱（按「儲存」）、刪除整份清單（要打字 ok）。 */
function SettingsSheet({ d, onClose, onSaved }: { d: Detail; onClose: () => void; onSaved: (r: Detail) => void }) {
  const [slug, setSlug] = useState(d.slug);
  const [busy, setBusy] = useState(false);
  const full = absoluteUrl(`${d.url.split("/").slice(0, 2).join("/")}/${slug || "…"}`);
  const save = async () => {
    if (slug.length < 3) return flashText("網址名稱至少 3 個字");
    setBusy(true);
    try {
      const r = await api<Detail>("PATCH", `/my-lists/${d.id}`, { slug });
      onSaved(r);
      clearApiCache();
      flashText("已儲存網址");
      onClose();
    } catch (e) {
      flashText(e instanceof Error ? e.message : "儲存失敗");
    } finally {
      setBusy(false);
    }
  };
  const del = async () => {
    if (!(await confirmSheet({ title: "刪除清單", message: `刪除「${d.title}」？清單裡的內容不會被刪除，但分享網址會失效，點擊紀錄也會清除。`, confirmLabel: "刪除", danger: true, typeOk: true }))) return;
    try {
      await api("DELETE", `/my-lists/${d.id}`);
      resetMarks();
      flashText("已刪除清單");
      router.replace({ pathname: "/learning", params: { tab: "lists" } } as never);
    } catch (e) {
      flashText(e instanceof Error ? e.message : "刪除失敗");
    }
  };
  return (
    <EditSheet title="網址與刪除" onClose={onClose} onSave={save} busy={busy} dirty={slug !== d.slug}>
      <Field label="自訂網址名稱" value={slug} onChange={(v) => setSlug(v.toLowerCase())} hint="英文、數字、連字號，3～30 字" />
      <AppText variant="caption" tone="muted" selectable style={Platform.OS === "web" ? ({ wordBreak: "break-all" } as object) : undefined}>
        {full}
      </AppText>
      <Button variant="cancel" label="刪除這份清單" icon="trash-outline" onPress={() => void del()} fullWidth />
    </EditSheet>
  );
}


/**
 * 清單封面設定（杜杜龍 2026-11-22）：兩種——
 * ① 內容封面（用清單內容的圖）；
 * ② 自訂封面＝「背景」（管理員提供的底圖，或 10 種單色，會員不能上傳圖片）＋「文字」（預設清單名稱、可自訂、可關閉），文字疊在背景上。
 * 上面有即時預覽；「儲存」才套用。
 */
function CoverSheet({ d, onClose, onDone }: { d: Detail; onClose: () => void; onDone: (r: Detail) => void }) {
  const { c } = useTheme();
  const bgs = useApi<{ id: string; name: string; url: string }[]>("/list-cover-bgs");
  const [isCustom, setIsCustom] = useState(d.coverMode !== "item");
  const [bgId, setBgId] = useState<string | null>(d.coverBgId);
  const [color, setColor] = useState<string | null>(d.coverColor);
  const [textRaw, setTextRaw] = useState(d.coverTextRaw);
  const [busy, setBusy] = useState(false);
  const bgUrl = bgs.data?.find((x) => x.id === bgId)?.url ?? null;
  const mode: ListCoverMode = isCustom ? "text" : "item";
  const previewText = textRaw.trim() || d.title;
  const save = async () => {
    setBusy(true);
    try {
      const r = await api<Detail>("PATCH", `/my-lists/${d.id}`, { coverMode: mode, coverBgId: bgId ?? "", coverColor: bgId ? "" : (color ?? ""), coverText: textRaw.trim() });
      onDone(r);
      flashText("已儲存封面");
      onClose();
    } catch (e) {
      flashText(e instanceof Error ? e.message : "儲存失敗");
    } finally {
      setBusy(false);
    }
  };
  const dirty = mode !== d.coverMode || bgId !== d.coverBgId || (bgId ? false : color !== d.coverColor) || textRaw.trim() !== d.coverTextRaw;
  return (
    <EditSheet title="清單封面" onClose={onClose} onSave={save} busy={busy} dirty={dirty}>
      <ListCover mode={mode} imageUrl={d.itemCoverUrl} bgUrl={bgUrl} color={color} title={d.title} text={previewText} height={150} />
      <SegmentTabs
        value={isCustom ? "custom" : "item"}
        onChange={(k) => setIsCustom(k === "custom")}
        options={[
          { key: "item", label: "內容封面" },
          { key: "custom", label: "自訂封面" },
        ]}
      />
      {!isCustom ? (
        <AppText variant="callout" tone="muted">
          用清單內容的封面圖。要指定哪一個內容當封面：在編輯模式按那一列右邊的「⋯」→「設為封面」；再按一次「目前封面」就取消指定、回到自訂封面。
        </AppText>
      ) : (
        <View style={{ gap: space.md }}>
          <SettingsBlocks>
          <FormBlock title="文字">
            <Field label="封面文字（留空就用清單名稱）" value={textRaw} onChange={(v) => setTextRaw(v.slice(0, 40))} placeholder={d.title} />
            <AppText variant="caption" tone="muted">
              文字會自動放到適當大小，並加上陰影，疊在圖片或底色上都看得清楚。
            </AppText>
          </FormBlock>
          {bgs.data?.length ? (
            <FormBlock title="圖庫底圖">
              <View style={styles.bgGrid}>
                {bgs.data.map((b) => (
                  <Pressable key={b.id} accessibilityRole="radio" accessibilityState={{ selected: bgId === b.id }} accessibilityLabel={`底圖 ${b.name}`} onPress={() => setBgId(b.id)} style={[styles.bgCell, { borderColor: bgId === b.id ? c.accent : c.border }]}>
                    <Image source={{ uri: resolveUrl(b.url) }} style={StyleSheet.absoluteFill} resizeMode="cover" accessibilityIgnoresInvertColors />
                    {bgId === b.id ? <Ionicons name="checkmark-circle" size={22} color="#fff" /> : null}
                  </Pressable>
                ))}
              </View>
            </FormBlock>
          ) : null}
          <FormBlock title="背景漸層色">
            <View style={styles.bgGrid}>
              {LIST_COVER_COLORS.map((x) => {
                const on = !bgId && (color ?? LIST_COVER_COLORS[0]!.hex).toUpperCase() === x.hex;
                return (
                  <Pressable key={x.hex} accessibilityRole="radio" accessibilityState={{ selected: on }} accessibilityLabel={`單色 ${x.name}`} onPress={() => { setBgId(null); setColor(x.hex); }} style={[styles.bgCell, { borderColor: on ? c.accent : c.border, ...coverFill(x.hex) }]}>
                    {on ? <Ionicons name="checkmark-circle" size={22} color="#fff" /> : null}
                    <AppText variant="caption" style={{ color: "#fff", fontWeight: "800" }} {...({ dataSet: { noScale: "" } } as object)}>
                      {x.name}
                    </AppText>
                  </Pressable>
                );
              })}
            </View>
          </FormBlock>
          </SettingsBlocks>
        </View>
      )}
    </EditSheet>
  );
}

/** 項目的編輯面板：備註（按「儲存」）、設為封面、移除。儲存與關閉永遠在下方同一列（EditSheet）。 */
function ItemSheet({ item, cover, onClose, onNote, onCover, onRemove }: { item: ListItem; cover: boolean; onClose: () => void; onNote: (n: string) => Promise<void>; onCover: () => void; onRemove: () => void }) {
  const { c } = useTheme();
  const [note, setNote] = useState(item.note);
  const [busy, setBusy] = useState(false);
  return (
    <EditSheet
      title={item.title}
      onClose={onClose}
      dirty={note.trim() !== item.note}
      busy={busy}
      onSave={async () => {
        setBusy(true);
        await onNote(note.trim());
        setBusy(false);
        onClose();
      }}
    >
      <Field label="個人備註" value={note} onChange={setNote} placeholder="例如：下次小組聚會用" />
      <View style={{ flexDirection: "row", gap: space.sm, flexWrap: "wrap" }}>
        <Pressable accessibilityRole="button" accessibilityLabel="設為清單封面" onPress={onCover} style={[styles.chip, { borderColor: cover ? "#FFD43B" : c.border, backgroundColor: cover ? "#FFD43B" : "transparent" }]}>
          <Ionicons name="image-outline" size={18} color={cover ? "#1F1A00" : c.textMuted} />
          <AppText variant="callout" style={{ fontWeight: "800", color: cover ? "#1F1A00" : c.textMuted }}>
            {cover ? "目前封面" : "設為封面"}
          </AppText>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="從清單移除" onPress={onRemove} style={[styles.chip, { borderColor: c.danger }]}>
          <Ionicons name="trash-outline" size={18} color={c.danger} />
          <AppText variant="callout" style={{ fontWeight: "800", color: c.danger }}>
            移除
          </AppText>
        </Pressable>
      </View>
    </EditSheet>
  );
}

const styles = StyleSheet.create({
  tools: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
  bgGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  bgCell: { width: "31%", aspectRatio: 16 / 9, borderRadius: radius.md, borderWidth: 3, overflow: "hidden", alignItems: "center", justifyContent: "center" },
  more: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  barRow: { flexDirection: "row", alignItems: "center", gap: space.sm },
  bar: { height: 10, borderRadius: 5 },
  chip: { minHeight: 44, borderWidth: 1, borderRadius: radius.pill, flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 16 },
});
