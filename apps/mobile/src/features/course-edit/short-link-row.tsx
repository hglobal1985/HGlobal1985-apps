import { useState } from "react";
import { Pressable, StyleSheet, TextInput, View } from "react-native";
import { api, type SeriesSetting } from "@/api/client";
import { useApi, useSession } from "@/state/session";
import { confirmSheet } from "@/features/confirm";
import { shareLink } from "@/lib/share";
import { useTheme } from "@/theme/theme";
import { minTouch, radius, space, type } from "@/theme/tokens";
import { AppText, Button, ShareIcon } from "@/ui";
import { Dropdown } from "@/ui/dropdown";
import { namingLabel, type NamingMode } from "@/features/courses/naming-modes";
import { flashText } from "@/ui/flash-notice";
import { NO_AUTOFILL } from "@/lib/no-autofill";

export type ShortLinkItem = { kind: "category" | "series" | "center"; value: string; slug: string | null };
const KIND = { category: "分類", series: "系列", center: "中心" } as const;
const host = () => (typeof location !== "undefined" ? location.host : "learn.hglobal1985.com");

/**
 * 系列底下「子課程頁」網址最末端的編號方式（杜杜龍 2026-12-07）：依序數字（/Travel/4）或活動年份（/Travel/2026），二選一。
 * 同系列全體一致：改了之後，這個系列所有課程的網址一起重排，舊網址仍然有效。設定頁「短網址」的系列列與課程短網址面板都用這一個。
 */
export function ChildUrlModeRow({ series, onChanged }: { series: string; onChanged?: () => void }) {
  const list = useApi<SeriesSetting[]>("/series-settings");
  const { invalidate } = useSession();
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const cur: TailMode = list.data?.find((x) => x.series === series)?.childUrl ?? "number";
  const pick = async (next: TailMode) => {
    if (next === cur || busy) return;
    const m = tailMode(next);
    const ok = await confirmSheet({ title: "改變子課程網址的編號方式", message: `「${series}」系列底下所有課程的網址最末端會一起改成${m.label}（例：${m.example}）。舊網址仍然有效。`, confirmLabel: "確定改變", cancelLabel: "先不要", danger: true, typeOk: true });
    if (!ok) return;
    setBusy(true);
    try {
      await api("PUT", "/admin/series-settings", { series, childUrl: next });
      list.reload();
      invalidate();
      onChanged?.();
      flashText(`已改用${m.label}`);
    } catch (e) {
      flashText((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <View style={{ gap: space.xs, zIndex: open ? 50 : 1 }}>
      <AppText variant="callout" style={{ fontWeight: "800" }}>子課程網址最末端</AppText>
      <Dropdown flow options={TAIL_MODES.map((x) => ({ value: x.key, label: `${x.label}（${x.example}）` }))} value={cur} label={`${tailMode(cur).label}（${tailMode(cur).example}）`} disabled={busy} open={open} onOpenChange={setOpen} onPick={(v) => void pick(v as TailMode)} />
      <AppText variant="caption" tone="muted">{`整個「${series}」系列一致：${tailMode(cur).desc}`}</AppText>
    </View>
  );
}

/** 子課程網址最末端的編號方式（杜杜龍 2026-12-07／12-08：五選一含「自訂」，選項多改成下拉選單）。說明文字兩個面板共用這一份。 */
// 選項名稱和「系列上拉選單的標題」共用 naming-modes.ts（杜杜龍 2026-12-09）。
export type TailMode = NamingMode;
export const TAIL_MODES: { key: TailMode; label: string; example: string; desc: string }[] = ([
  { key: "number", label: "依序數字", example: "/1、/2", desc: "用依序數字，例如 /1、/2、/3（依活動日期先後）。" },
  { key: "year", label: "活動年份", example: "/2026", desc: "用活動年份，例如 /2026（同年第二個以後 /2026-2；沒有年份的用數字）。" },
  { key: "month", label: "活動年月", example: "/202611", desc: "用活動年月，例如 /202611（同月第二個以後 /202611-2；沒有月份的退回年份，都沒有用數字）。" },
  { key: "day", label: "活動年月日", example: "/20261115", desc: "用活動年月日，例如 /20261115（同一天第二個以後 /20261115-2；沒有日的退回年月、再退回年份，都沒有用數字）。" },
] as const).map((x) => ({ ...x, label: namingLabel(x.key) }));
export const tailMode = (k: TailMode) => TAIL_MODES.find((x) => x.key === k) ?? TAIL_MODES[0]!;

/**
 * 一個分類／系列／中心的短網址（只有超級管理員）：輸入英文縮寫、儲存、分享、清除。
 * 課程頁「進階設定」與全部課程頁的中心 EDM 編輯都用這一列，網址是「網域/縮寫」（全站共用，不能重複）。
 */
export function ShortLinkRow({ item, onChanged, readOnly = false }: { item: ShortLinkItem; onChanged: () => void; /** 只能看、不能改（只有最高權限管理員能修改縮寫網址）。 */ readOnly?: boolean }) {
  const { c } = useTheme();
  const [draft, setDraft] = useState(item.slug ?? "");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const value = draft.trim(); // 照輸入的大小寫保存與顯示（網址輸入時不分大小寫）
  const dirty = value !== (item.slug ?? "");
  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    setMsg(null);
    try {
      await fn();
      onChanged();
      flashText(ok);
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const share = async () => {
    const r = await shareLink(item.value, `/${item.slug}`);
    if (r === "copied") flashText("已複製短網址");
  };
  const clear = async () => {
    if (!(await confirmSheet({ title: "清除短網址", message: `清除後，${host()}/${item.slug} 就打不開了。`, confirmLabel: "清除", cancelLabel: "先不要", danger: true, typeOk: true }))) return;
    await run(() => api("POST", "/admin/short-links/remove", { kind: item.kind, value: item.value }), "已清除短網址");
    setDraft("");
  };
  return (
    <View style={{ gap: space.xs }}>
      <AppText variant="callout">
        {KIND[item.kind]}：{item.value}
      </AppText>
      <View style={styles.inputRow}>
        <AppText variant="callout" tone="muted">
          {host()}/
        </AppText>
        <TextInput {...NO_AUTOFILL}
          value={draft}
          onChangeText={(v) => setDraft(v.replace(/[^A-Za-z0-9-]/g, ""))}
          placeholder={readOnly ? "英文縮寫" : "留空＝自動產生"}
          placeholderTextColor={c.textMuted}
          autoCapitalize="none"
          autoCorrect={false}
          editable={!readOnly}
          maxLength={30}
          accessibilityLabel={`${item.value} 的短網址縮寫`}
          style={[styles.input, type.body, { color: readOnly ? c.textMuted : c.text, borderColor: c.border, backgroundColor: readOnly ? c.surfaceMuted : c.surface }]}
        />
      </View>
      {readOnly ? (
        <AppText variant="caption" tone="muted">
          只有最高權限管理員可以修改英文縮寫網址。
        </AppText>
      ) : null}
      <View style={styles.btnRow}>
        {readOnly ? null : <Button label={!item.slug && !value ? "自動產生並儲存" : "儲存縮寫"} icon="checkmark-outline" disabled={busy || (item.slug ? !dirty || !value : false)} loading={busy} onPress={async () => {
          // 空白＝系統隨機產生預設縮寫（杜杜龍 2026-11-26），產生後直接顯示在欄位裡。
          // 更換「已經有的」縮寫是高度危險動作（杜杜龍 2026-12-07）：要打 ok 才能儲存。
          if (item.slug && value && value !== item.slug && !(await confirmSheet({ title: "更換縮寫", message: `${host()}/${item.slug} 會改成 ${host()}/${value}，同${item.kind === "series" ? "系列" : item.kind === "center" ? "中心" : "分類"}所有卡的網址前段都會一起換（舊縮寫仍然有效）。`, confirmLabel: "確定更換", cancelLabel: "先不要", danger: true, typeOk: true }))) return;
          setBusy(true);
          setMsg(null);
          try {
            const list = await api<ShortLinkItem[]>("PUT", "/admin/short-links", { kind: item.kind, value: item.value, slug: value });
            const got = list.find((x) => x.kind === item.kind && x.value === item.value)?.slug ?? value;
            setDraft(got);
            onChanged();
            flashText(`已儲存：${host()}/${got}${value ? "" : "（自動產生）"}`);
          } catch (e) {
            setMsg((e as Error).message);
          } finally {
            setBusy(false);
          }
        }} />}
        {item.slug && !dirty ? (
          <>
            <Pressable accessibilityRole="button" accessibilityLabel={`分享 ${item.value} 的短網址`} onPress={share} style={[styles.shareBtn, { borderColor: c.border }]}>
              <ShareIcon size={22} color={c.text} />
            </Pressable>
            {readOnly ? null : <Button variant="ghost" label="清除" disabled={busy} onPress={clear} />}
          </>
        ) : null}
      </View>
      {msg ? (
        <AppText variant="caption" tone="danger">
          {msg}
        </AppText>
      ) : null}
      {item.kind === "series" && !readOnly ? <ChildUrlModeRow series={item.value} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  inputRow: { flexDirection: "row", alignItems: "center", gap: space.xs },
  input: { flex: 1, minWidth: 0, minHeight: minTouch, borderWidth: 1, borderRadius: radius.md, paddingHorizontal: space.md },
  btnRow: { flexDirection: "row", alignItems: "center", gap: space.sm, flexWrap: "wrap" },
  shareBtn: { width: minTouch, height: minTouch, borderWidth: 1, borderRadius: radius.md, alignItems: "center", justifyContent: "center" },
});
