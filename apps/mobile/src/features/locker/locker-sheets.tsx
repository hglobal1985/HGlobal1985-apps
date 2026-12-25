import { useEffect, useState } from "react";
import { Platform, Pressable, View } from "react-native";
import { api, cleanLockerRule, LOCKER_LEVEL_EMOJI, LOCKER_PRESET_EMOJI, LOCKER_FOLDER_NAME_MAX, LOCKER_ITEM_NAME_MAX, LOCKER_DEFAULT_KINDS, LOCKER_LEVEL_DEFAULT, LOCKER_LEVEL_LABEL, LOCKER_LEVELS, LOCKER_NAME, type LockerDefaultKind, type LockerFolder, type LockerInfo, type LockerLevel, type LockerRule } from "@/api/client";
import { CustomRuleFields } from "./custom-level-sheet";
import { EditSheet } from "@/features/course-edit/edit-sheet";
import { shareLink } from "@/lib/share";
import { useApi } from "@/state/session";
import { lockerTerms } from "./locker-terms";
import { useTheme } from "@/theme/theme";
import { space } from "@/theme/tokens";
import { AppText, Button, Field, Fold, Icon, type IconName, LoadingLadybug, NoticeBox, SheetRow, ShareIcon } from "@/ui";
import { BottomSheet, SheetScroll } from "@/ui/bottom-sheet";
import { flashText } from "@/ui/flash-notice";
import { levelBonusRows, LockerForever, lockerGbText, QuotaTable, useLockerQuota } from "./locker-quota";
import { useUiConfig } from "@/state/ui-config";
import { sizeLabel } from "./size-input";
import { UrlField } from "@/ui/paste-button";
import { bytesText, lockerHref, lockerPathUrl } from "./locker-util";

/**
 * Line儲存櫃的各種上拉面板（杜杜龍 2026-12-11）：單一檔案的選單、命名（新增資料夾／改名／新增連結）、搬到資料夾、誰看得到。
 * 全部用共用的 BottomSheet／EditSheet（上一頁＝關閉；打到一半會先問）。
 */
export const run = async (job: () => Promise<unknown>, done: () => void, okText?: string) => {
  try {
    await job();
    if (okText) flashText(okText);
    done();
  } catch (e) {
    flashText((e as Error).message);
  }
};

/** 單一檔案的選單：開啟、分享連結、加入清單、下載；有編輯權的人另外有重新命名、搬資料夾、刪除。 */
/** 使用規則的內容（第一次使用的卡片、驚嘆號面板共用）：條文跟著後台目前的門檻與容量分級。 */
export function LockerTermsText({ compact = false }: { /** 第一次使用的規則卡：標題列縮緊，五條一頁看完。 */ compact?: boolean } = {}) {
  const { c } = useTheme();
  const { minRankName, ranges } = useLockerQuota();
  const [open, setOpen] = useState<string | null>(null);
  // 只顯示標題（圖示＋標題），點一下展開條列內文，同時只展開一條（杜杜龍 2026-12-12）。
  return (
    <View style={{ gap: compact ? 4 : space.sm }}>
      {lockerTerms({ minRank: minRankName, tiers: ranges }).map((t) => {
        const on = open === t.title;
        return (
          <View key={t.title} style={{ borderWidth: 1, borderColor: on ? c.accent : c.border, borderRadius: 12, overflow: "hidden" }}>
            <Pressable accessibilityRole="button" accessibilityState={{ expanded: on }} onPress={() => setOpen(on ? null : t.title)} style={{ flexDirection: "row", alignItems: "center", gap: space.sm, minHeight: compact ? 38 : 52, paddingHorizontal: space.md, backgroundColor: on ? c.accentSoft : c.surface }}>
              <AppText style={{ fontSize: compact ? 16 : 22 }}>{t.icon}</AppText>
              <AppText variant="callout" numberOfLines={1} style={{ flex: 1, fontWeight: "800" }}>{t.title}</AppText>
              <Icon name={on ? "chevron-up" : "chevron-down"} size={20} color={c.textMuted} />
            </Pressable>
            {on ? (
              <View style={{ paddingHorizontal: space.md, paddingVertical: space.sm, gap: 6 }}>
                {t.points.map((x) => (
                  <View key={x} style={{ flexDirection: "row", gap: 8 }}>
                    <AppText style={{ color: c.accentText, fontWeight: "800" }}>•</AppText>
                    <AppText style={{ flex: 1, lineHeight: 22 }}>{x}</AppText>
                  </View>
                ))}
              </View>
            ) : null}
          </View>
        );
      })}
    </View>
  );
}
/** 驚嘆號：隨時查看使用規則。 */
export function LockerTermsSheet({ onClose }: { onClose: () => void }) {
  return (
    <BottomSheet onClose={onClose}>
      <AppText variant="headline">{LOCKER_NAME}使用規則</AppText>
      <SheetScroll>
        <LockerTermsText />
      </SheetScroll>
      <Button variant="cancel" label="關閉" onPress={onClose} fullWidth />
    </BottomSheet>
  );
}

/** 誰看得到（杜杜龍 2026-12-16 五種權限）：放越前面越多人看得到；預設「我的團隊」。 */
/** 權限的名稱與說明（資料不完整，例如舊版快取沒有 level，一律當成預設「我的團隊」，不讓畫面壞掉；2026-12-16 修正）。 */
export const levelInfo = (l: LockerLevel | undefined | null) => LOCKER_LEVEL_LABEL[l && l in LOCKER_LEVEL_LABEL ? l : LOCKER_LEVEL_DEFAULT];
export const LEVEL_TITLE = (l: LockerLevel) => levelInfo(l).title;
/**
 * 五種權限的圖示（地球＝公開、鏈條＝有連結的人、兩個人頭＝我的團隊、獎帶＝白金以上、鎖頭＝私密）。
 * **圖示名稱一定要寫在 App 這邊的程式裡**（杜杜龍 2026-12-16 回報縮圖上「公開」沒有圖示）：部署時圖示字型只保留 App 原始碼裡出現過的名稱（apps/launch/scripts/subset-icons.mjs），
 * 原本名稱只寫在後端共用檔，「earth」「ribbon」沒被保留，畫面上就是空白。
 */
const LEVEL_ICONS: Record<LockerLevel, IconName> = { public: "earth", link: "link", team: "people", platinum: "ribbon", private: "lock-closed", custom: "key" };
export const levelIcon = (l: LockerLevel): IconName => LEVEL_ICONS[l] ?? LEVEL_ICONS[LOCKER_LEVEL_DEFAULT];
type Tile = { key: string; emoji: string; title: string; on: boolean; press: () => void };
/** 一個選項方塊：表情符號在上、名稱在下（和 LINE 卡片同款，杜杜龍 2026-12-21）；選中＝綠色粗框＋淡綠底。 */
function LevelTile({ t }: { t: Tile }) {
  const { c } = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected: t.on }} accessibilityLabel={t.title} onPress={t.press} style={{ flex: 1, minWidth: 0, minHeight: 76, alignItems: "center", justifyContent: "center", gap: 4, paddingHorizontal: 2, paddingVertical: space.sm, borderRadius: 12, borderWidth: t.on ? 2 : 1, borderColor: t.on ? c.accent : c.border, backgroundColor: t.on ? c.accentSoft : c.surface }}>
      <AppText style={{ fontSize: 24, lineHeight: 30 }}>{t.emoji}</AppText>
      <AppText variant="caption" numberOfLines={2} style={{ fontWeight: "700", textAlign: "center" }}>{t.title}</AppText>
    </Pressable>
  );
}
const onlyFlag = (r: LockerRule | null, k: "sameCenter" | "sameAmg") => !!r && !!r[k] && Object.keys(r).length === 1;
/**
 * 選「誰看得到」的上拉面板（檔案、資料夾、上傳前共用）。folder＝資料夾：裡面每一層一起改。
 * 杜杜龍 2026-12-21 改版：和 LINE 卡片同款的圖示方塊，兩邊一樣。第一排＝LINE 也有的四個（公開、有連結的人、我的團隊、私密）；
 * 第二排＝App 多的（相同中心、相同會後會小組、自訂；「寰宇白金以上」照舊只有已經是白金以上時才顯示）。
 * 相同中心／相同會後會小組＝存成「自訂」條件（按了就生效）；「自訂」在同一個面板下方原地展開輸入，不另開新面板。
 */
export function LevelSheet({ name, level, folder, title, ruleFrom, rule: given, hint, ask, onPick, onClose }: { name?: string; level?: LockerLevel; folder?: boolean; /** 自訂標題（上傳前用）。 */ title?: string; /** 目前的自訂條件（已經知道時直接給，不必再讀）。 */ rule?: LockerRule; /** 最下面的說明（沒給＝寫預設是什麼）。 */ hint?: string; /** 「每次都問我」方塊（儲存櫃設定用）。 */ ask?: { on: boolean; press: () => void }; /** 目前是「自訂」時去哪裡讀已存的條件（"item=編號"／"folder=編號"）。 */ ruleFrom?: string; onPick: (l: LockerLevel, rule?: LockerRule) => void; onClose: () => void }) {
  const [cur, setCur] = useState<LockerRule | null>(given ?? null);
  const [draft, setDraft] = useState<LockerRule | null>(null);
  const [loading, setLoading] = useState(level === "custom" && !!ruleFrom);
  useEffect(() => {
    if (level !== "custom" || !ruleFrom) return;
    let alive = true;
    api<{ rule: LockerRule }>("GET", `/locker/level-rule?${ruleFrom}`)
      .then((r) => alive && setCur(cleanLockerRule(r.rule)))
      .catch(() => undefined)
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [level, ruleFrom]);
  const pick = (l: LockerLevel, rule?: LockerRule) => (onClose(), (l !== level || rule) && onPick(l, rule));
  const customOn = level === "custom" && !onlyFlag(cur, "sameCenter") && !onlyFlag(cur, "sameAmg");
  const tile = (l: LockerLevel): Tile => ({ key: l, emoji: LOCKER_LEVEL_EMOJI[l], title: LEVEL_TITLE(l), on: draft === null && l === level, press: () => pick(l) });
  const row1: Tile[] = (["public", "link", "team", "private"] as LockerLevel[]).map(tile);
  const row2: Tile[] = [
    { key: "center", emoji: LOCKER_PRESET_EMOJI.sameCenter, title: "相同中心", on: draft === null && level === "custom" && onlyFlag(cur, "sameCenter"), press: () => pick("custom", { sameCenter: true }) },
    { key: "amg", emoji: LOCKER_PRESET_EMOJI.sameAmg, title: "相同會後會小組", on: draft === null && level === "custom" && onlyFlag(cur, "sameAmg"), press: () => pick("custom", { sameAmg: true }) },
    { key: "custom", emoji: LOCKER_LEVEL_EMOJI.custom, title: LEVEL_TITLE("custom"), on: draft !== null || customOn, press: () => setDraft(draft ?? (customOn && cur ? cur : {})) },
    // 「寰宇白金以上」是寰宇創辦人王儷凱專屬（杜杜龍 2026-12-16）：一般會員不列出；已經是白金以上的檔案才顯示，讓他看得到目前的設定。
    ...(level === "platinum" ? [tile("platinum")] : []),
    ...(ask ? [{ key: "ask", emoji: "💬", title: "每次都問我", on: draft === null && ask.on, press: ask.press }] : []),
  ];
  const dirty = draft !== null && JSON.stringify(draft) !== JSON.stringify(customOn && cur ? cur : {});
  return (
    <EditSheet title={title ?? `「${name}」誰看得到？`} onClose={onClose} hideSave={draft === null} onSave={() => draft && pick("custom", draft)} dirty={dirty} saveLabel="儲存自訂">
      {folder ? <AppText variant="caption" tone="muted">裡面每一層的檔案一起改</AppText> : null}
      <View style={{ flexDirection: "row", gap: space.xs }}>{row1.map((t) => <LevelTile key={t.key} t={t} />)}</View>
      <View style={{ flexDirection: "row", gap: space.xs }}>{row2.map((t) => <LevelTile key={t.key} t={t} />)}</View>
      {loading ? <LoadingLadybug /> : null}
      {draft !== null ? <CustomRuleFields rule={draft} onChange={setDraft} /> : <AppText variant="caption" tone="muted">{hint ?? `預設：${LEVEL_TITLE(LOCKER_LEVEL_DEFAULT)}。按一下就生效。`}</AppText>}
    </EditSheet>
  );
}

/** 命名面板：新增資料夾、資料夾／檔案改名（一個欄位），或新增連結（網址＋名稱）。 */
export function NameSheet({ title, label, initial = "", max, withUrl, note, saveLabel = "儲存", onClose, onSave }: { title: string; /** 欄位上方的說明（例如 YouTube 影片的操作步驟）。 */ note?: string; label: string; initial?: string; max: number; withUrl?: boolean; saveLabel?: string; onClose: () => void; onSave: (name: string, url: string) => Promise<unknown> }) {
  const [name, setName] = useState(initial);
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    if (withUrl ? !/^https?:\/\/\S+\.\S+/i.test(url.trim()) : !name.trim()) return void setError(withUrl ? "請貼上 http 或 https 開頭的網址" : `請輸入${label}`);
    setBusy(true);
    setError(null);
    try {
      await onSave(name.trim().slice(0, max), url.trim());
      onClose();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };
  return (
    <EditSheet title={title} onClose={onClose} onSave={() => void save()} dirty={name.trim() !== initial.trim() || !!url.trim()} busy={busy} error={error} saveLabel={saveLabel}>
      {note ? <NoticeBox text={note} /> : null}
      {withUrl ? <UrlField value={url} onChange={setUrl} /> : null}
      {/* 名稱常常很長：輸入框加高、可以換行顯示看到整串（杜杜龍 2026-12-17）；存的時候不留換行。 */}
      <Field label={label} value={name} multiline onChange={(v) => setName(v.replace(/[\r\n]+/g, " ").slice(0, max))} placeholder={withUrl ? "不填會自動用網頁的標題" : undefined} hint={withUrl ? undefined : `最多 ${max} 個字`} />
    </EditSheet>
  );
}
export const FOLDER_MAX = LOCKER_FOLDER_NAME_MAX;
export const ITEM_MAX = LOCKER_ITEM_NAME_MAX;

/** 選一個資料夾（搬檔案用）：最上層＋全部資料夾（依層級縮排）。 */
export function MoveSheet({ owner, current, onClose, onPick }: { owner: string; current: string; onClose: () => void; onPick: (folderId: string) => void }) {
  const { c } = useTheme();
  const { data, error } = useApi<{ folders: LockerFolder[] }>(`/locker/folders?owner=${encodeURIComponent(owner)}`);
  const all = data?.folders ?? [];
  const tree: { f: LockerFolder; depth: number }[] = [];
  const walk = (pid: string, depth: number) => {
    for (const f of all.filter((x) => x.parentId === pid)) {
      tree.push({ f, depth });
      if (depth < 8) walk(f.id, depth + 1);
    }
  };
  walk("", 0);
  return (
    <BottomSheet onClose={onClose}>
      <AppText variant="headline">搬到哪個資料夾？</AppText>
      {error ? <NoticeBox tone="danger" text={error} /> : null}
      <SheetScroll>
        <SheetRow leading={<Icon name="file-tray-outline" size={22} color={c.accent} />} title={`${LOCKER_NAME}最上層`} subtitle={current === "" ? "目前在這裡" : undefined} disabled={current === ""} chevron={false} onPress={() => onPick("")} />
        {tree.map(({ f, depth }) => (
          <SheetRow key={f.id} leading={<View style={{ paddingLeft: depth * 18 }}><Icon name="folder-outline" size={22} color={c.accent} /></View>} title={f.name} subtitle={current === f.id ? "目前在這裡" : undefined} disabled={current === f.id} count={f.count} chevron={false} onPress={() => onPick(f.id)} />
        ))}
      </SheetScroll>
      <Button variant="cancel" label="關閉" onPress={onClose} fullWidth />
    </BottomSheet>
  );
}

/** 儲存櫃設定的「新檔案預設誰看得到」（杜杜龍 2026-12-22）：LINE 傳來的、手動上傳的各一列。 */
export const DEFAULT_KIND_TITLE: Record<LockerDefaultKind, string> = { line: "LINE 傳來的檔案", upload: "手動上傳的檔案" };
function defaultLook(locker: LockerInfo, k: LockerDefaultKind): { emoji: string; title: string } {
  const d = locker.defaults?.[k];
  if (locker.fixedLevel) return { emoji: LOCKER_LEVEL_EMOJI[locker.fixedLevel], title: LEVEL_TITLE(locker.fixedLevel) };
  if (!d) return k === "upload" ? { emoji: "💬", title: "每次都問我" } : { emoji: LOCKER_LEVEL_EMOJI[LOCKER_LEVEL_DEFAULT], title: LEVEL_TITLE(LOCKER_LEVEL_DEFAULT) };
  if (d.level === "custom" && onlyFlag(d.rule ?? null, "sameCenter")) return { emoji: LOCKER_PRESET_EMOJI.sameCenter, title: "相同中心" };
  if (d.level === "custom" && onlyFlag(d.rule ?? null, "sameAmg")) return { emoji: LOCKER_PRESET_EMOJI.sameAmg, title: "相同會後會小組" };
  return { emoji: LOCKER_LEVEL_EMOJI[d.level], title: LEVEL_TITLE(d.level) };
}
/** 選預設權限：用同一個「誰看得到」面板；手動上傳多一個「每次都問我」。 */
export function LockerDefaultSheet({ locker, kind, onClose, onSaved }: { locker: LockerInfo; kind: LockerDefaultKind; onClose: () => void; onSaved: () => void }) {
  const d = locker.defaults?.[kind];
  const save = (level: LockerLevel | null, rule?: LockerRule) => void api("PUT", "/locker/defaults", { owner: locker.ownerSub, kind, level, rule }).then(() => (flashText("已儲存"), onSaved()), (e: Error) => flashText(e.message));
  return (
    <LevelSheet
      title={`${DEFAULT_KIND_TITLE[kind]}，預設誰看得到？`}
      level={d?.level ?? (kind === "line" ? LOCKER_LEVEL_DEFAULT : undefined)}
      rule={d?.rule}
      hint={kind === "line" ? "之後從 LINE 傳來的檔案，存好就是這個權限。按一下就生效。" : "選好以後，上傳檔案、新增連結就直接用這個權限，不再每次問。按一下就生效。"}
      ask={kind === "upload" ? { on: !d, press: () => (onClose(), d && save(null)) } : undefined}
      onClose={onClose}
      onPick={(l, rule) => save(l, rule)}
    />
  );
}

/** 儲存櫃設定選單（主人／超級管理員）：網址名稱、分享儲存櫃。 */
export function LockerMenuSheet({ locker, path, byCode, lines, canEdit, onUnbind, onClose, onPick }: { lines?: string[]; onUnbind?: () => void; /** 可以上傳／整理（看得到已用容量）。 */ canEdit?: boolean; locker: LockerInfo; /** 這個儲存櫃的美化網址路徑（算不出來為 null）。 */ path: string | null; /** true＝網址是會員編號網址（固定，不能自訂）。 */ byCode?: boolean; onClose: () => void; onPick: (what: "url" | LockerDefaultKind) => void }) {
  const { c } = useTheme();
  // 原本標題旁驚嘆號的「使用規則」搬進這裡（杜杜龍 2026-12-16）：預設收起，點一下在面板裡展開。
  const [rules, setRules] = useState(false);
  const manage = !!locker.can.manage;
  const share = () => void shareLink(`${locker.ownerName}的${LOCKER_NAME}`, lockerHref(locker.ownerSub, undefined, path, byCode)).then((r) => (r === "copied" ? flashText("已複製連結") : undefined), () => undefined);
  const group = (label: string) => <AppText variant="caption" tone="muted" style={{ fontWeight: "700", marginTop: space.sm }}>{label}</AppText>;
  return (
    <BottomSheet onClose={onClose}>
      <AppText variant="headline">儲存櫃設定</AppText>
      <SheetScroll>
        {/* 最上面先強調「永遠不會過期」（杜杜龍 2026-12-16）。 */}
        <LockerForever />
        {canEdit ? <UsageRing used={locker.bytes} quota={locker.quotaBytes} unsure={locker.quotaUnsure} /> : null}
        {/* 原本標題下灰色小字的資訊（杜杜龍 2026-12-16 移到這裡）：所屬中心、你看到的範圍。 */}
        {locker.centerLabel ? (
          <AppText variant="callout" tone="muted">
            所屬中心：{locker.centerLabel}
          </AppText>
        ) : null}
        <LockerQuotaInfo locker={locker} mine={!!canEdit} />
        {canEdit ? (
          <>
            {group("新檔案預設誰看得到（只影響之後的新檔案）")}
            {LOCKER_DEFAULT_KINDS.map((k) => (
              <SheetRow
                key={k}
                leading={<AppText style={{ fontSize: 22, lineHeight: 28 }}>{defaultLook(locker, k).emoji}</AppText>}
                title={`${DEFAULT_KIND_TITLE[k]}：${defaultLook(locker, k).title}`}
                subtitle={locker.fixedLevel ? "寰宇創辦人固定這個權限，不能改" : k === "line" ? "存好後仍可在 LINE 卡片上改" : locker.defaults?.upload ? "上傳、新增連結直接用這個，不再問" : "每次上傳、新增連結時先問"}
                disabled={!manage || !!locker.fixedLevel}
                onPress={() => onPick(k)}
              />
            ))}
          </>
        ) : null}
        {group("管理")}
        <SheetRow leading={<Icon name="link-outline" size={22} color={c.accent} />} title={byCode ? "儲存櫃網址（固定用會員編號）" : "網址名稱"} subtitle={path ? `learn.hglobal1985.com${decodeURI(lockerPathUrl(path, byCode))}` : "目前沒有可以自訂的網址"} disabled={!manage || !path || byCode} onPress={() => onPick("url")} />
        <SheetRow leading={<ShareIcon size={22} color={c.accent} />} title="分享這個儲存櫃" subtitle="每個檔案照自己的「誰看得到」顯示" chevron={false} onPress={share} />
        {lines ? <SheetRow leading={<Icon name="chatbubble-ellipses-outline" size={22} color={c.danger} />} title="解除 LINE 綁定" subtitle={onUnbind ? `已綁定：${lines.join("、")}` : "寰宇創辦人的 LINE 綁定永久不可改"} chevron={false} disabled={!onUnbind} onPress={() => (onClose(), onUnbind?.())} /> : null}
        {group("規則")}
        <SheetRow leading={<Icon name="information-circle-outline" size={22} color={c.accent} />} title="使用規則與誰可以看" subtitle={rules ? "點一下收起" : "每個檔案自己設定誰看得到；點一下看完整規則"} chevron={false} right={<Icon name={rules ? "chevron-up" : "chevron-down"} size={20} color={c.textMuted} />} onPress={() => setRules((v) => !v)} />
        {rules ? <View style={{ paddingHorizontal: space.xs, paddingBottom: space.sm }}><LockerTermsText compact /></View> : null}
      </SheetScroll>
      <Button variant="cancel" label="關閉" onPress={onClose} fullWidth />
    </BottomSheet>
  );
}

/**
 * 儲存櫃設定面板的「容量規則」（杜杜龍 2026-12-16）：
 * 這個儲存櫃的容量怎麼來（獎銜容量＋年資等級獎勵）、各獎銜的容量、每個年資等級首次達到可加多少 GB。
 * 年資獎勵連續相同的等級併成一列，不會列 60 行；設定在「設定 › Line儲存櫃 › 年資容量獎勵」。
 */
function LockerQuotaInfo({ locker, mine }: { locker: LockerInfo; mine: boolean }) {
  const { config } = useUiConfig();
  const { ranges } = useLockerQuota();
  const p = locker.quotaParts;
  const bonus = levelBonusRows(config.app.lockerLevelBonus ?? []);
  return (
    <View style={{ gap: space.xs }}>
      {mine && p && p.baseGb > 0 ? (
        <NoticeBox text={`這個儲存櫃的容量：獎銜 ${sizeLabel(p.baseGb)} ＋ 年資第 ${p.level} 級累計獎勵 ${sizeLabel(p.bonusGb)} ＝ ${sizeLabel(Math.round((p.baseGb + p.bonusGb) * 1024) / 1024)}`} />
      ) : null}
      {/* 兩張容量表預設收起，點標題列才展開（杜杜龍 2026-12-22）。 */}
      <Fold title="各獎銜的儲存櫃容量">
        {ranges.length ? <QuotaTable rows={ranges.map((r) => ({ label: r.label, value: lockerGbText(r.gb) }))} /> : <AppText tone="muted">讀取中…</AppText>}
      </Fold>
      <Fold title="年資等級的雲端容量獎勵">
        <AppText variant="caption" tone="muted">首次達到該等級就加上這些容量，一級一級累加（年資等級＝頭像右下角的數字）；不限容量的獎銜不另外加。</AppText>
        {bonus.length ? <QuotaTable rows={bonus} /> : <AppText tone="muted">目前沒有年資獎勵</AppText>}
      </Fold>
    </View>
  );
}

/**
 * 容量圓環（杜杜龍 2026-12-12 選設計圖 C 款的圓環，放在儲存櫃設定面板最上面）：
 * 綠色圓環＝已用比例，中間大字百分比＋「已用」，右邊已用／上限。沒有上限時只顯示已用多少。
 * unsure＝會員中心這次沒有回答：上限寫「暫時查不到」，不可以寫成沒有上限（杜杜龍 2026-12-25）。
 */
function UsageRing({ used, quota, unsure }: { used: number; quota?: number | null; unsure?: boolean }) {
  const { c } = useTheme();
  const pct = quota && !unsure ? Math.min(100, Math.round((used / quota) * 100)) : null;
  const deg = ((pct ?? 0) / 100) * 360;
  const ring = Platform.OS === "web" ? ({ backgroundImage: `conic-gradient(${c.accent} 0 ${deg}deg, ${c.surfaceMuted} ${deg}deg 360deg)` } as object) : { borderWidth: 9, borderColor: c.accent };
  return (
    <View accessible accessibilityLabel={`已用 ${bytesText(used)}${quota ? `，上限 ${bytesText(quota)}，約 ${pct}%` : ""}`} style={{ flexDirection: "row", alignItems: "center", gap: space.lg, paddingVertical: space.sm }}>
      <View style={[{ width: 84, height: 84, borderRadius: 42, alignItems: "center", justifyContent: "center", backgroundColor: c.surfaceMuted }, ring]}>
        <View style={{ width: 66, height: 66, borderRadius: 33, alignItems: "center", justifyContent: "center", backgroundColor: c.surface }}>
          <AppText style={{ fontSize: 20, lineHeight: 24, fontWeight: "800" }}>{pct === null ? "—" : `${pct}%`}</AppText>
          <AppText variant="caption" tone="muted">已用</AppText>
        </View>
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <AppText variant="callout" style={{ fontWeight: "700" }}>已用 {bytesText(used)}</AppText>
        <AppText variant="caption" tone="muted">{unsure ? "上限暫時查不到（會員中心沒有回應），稍後再打開就會顯示" : quota ? `上限 ${bytesText(quota)}・還剩 ${bytesText(Math.max(0, quota - used))}` : "沒有設定容量上限"}</AppText>
      </View>
    </View>
  );
}

/** 上架課表的月份選項：AI 認出的活動月份排第一，接著本月、下個月、上個月、再下個月（台灣時間）。 */
export function monthChoices(eventDate?: string | null, now = new Date()): { ym: string; label: string; note?: string }[] {
  const tw = new Date(now.getTime() + 8 * 3600_000);
  const at = (d: number) => {
    const t = tw.getUTCFullYear() * 12 + tw.getUTCMonth() + d;
    return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, "0")}`;
  };
  const notes: Record<string, string> = { [at(0)]: "本月", [at(1)]: "下個月", [at(-1)]: "上個月", [at(2)]: "" };
  const list = [...(eventDate && /^\d{4}-\d{2}/.test(eventDate) ? [eventDate.slice(0, 7)] : []), at(0), at(1), at(-1), at(2)];
  return [...new Set(list)].map((ym, i) => ({ ym, label: `${Number(ym.slice(0, 4))} 年 ${Number(ym.slice(5, 7))} 月`, note: i === 0 && eventDate && ym === eventDate.slice(0, 7) ? "AI 從照片讀出的月份" : notes[ym] || undefined }));
}
