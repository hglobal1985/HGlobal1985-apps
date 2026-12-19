import { useState, type ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { ChatAvatar, useChatColors } from "@/features/chat/chat-ui";
import { api, applicantLabel, type CentralReview, type CentralReviews, type Rank } from "@/api/client";
import { confirmAsk } from "@/features/confirm";
import { dateTime } from "@/features/format";
import { useApi, useSession } from "@/state/session";
import { useTheme } from "@/theme/theme";
import { radius, space } from "@/theme/tokens";
import { AppText, Button, Card, Icon } from "@/ui";
import { BottomSheet, SheetScroll } from "@/ui/bottom-sheet";
import { TextInput } from "react-native";
import { flashText } from "@/ui/flash-notice";
import { NO_AUTOFILL } from "@/lib/no-autofill";

/**
 * 通知頁「審核」分類：中央的「獎銜、教育中心」新申請（杜杜龍 2026-11-17）。
 * 即時向中央讀取、不保存；誰能看、誰能審核（審核員只能處理自己中心的、超級管理員與秘書全部）完全由中央判斷，
 * 這裡沒有權限就不會顯示整個區塊。通過／不通過前先彈出確認面板。
 */
export function useCentralReviews() {
  const { member } = useSession();
  return useApi<CentralReviews>(member ? "/central-reviews" : null); // 訪客不問（一定是 401）
}

const text = (v: unknown): string => {
  if (v == null || v === "") return "（無）";
  if (typeof v === "string") return v;
  if (typeof v === "object" && "option" in (v as object)) return String((v as { option: unknown }).option);
  return JSON.stringify(v);
};

type HistoryRow = { id: string; field_label: string; applicant_name: string; legal_name: string | null; upline_platinum: string | null; upline_diamond: string | null; has_member: boolean; from_text: string; to_text: string; final_text: string; status: string; decided_by_name: string; decided_at: string };

export const hhmm = (iso: string) => {
  const d = new Date(iso);
  return `${d.getHours()}:${String(d.getMinutes()).padStart(2, "0")}`;
};
/** 日期分組標題：今天、昨天、其他顯示 月/日。 */
export function dayLabel(iso: string): string {
  const key = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
  const now = new Date();
  const d = new Date(iso);
  return key(d) === key(now) ? "今天" : key(d) === key(new Date(now.getTime() - 86400000)) ? "昨天" : `${d.getMonth() + 1}/${d.getDate()}`;
}
/**
 * 審核即時反應（杜杜龍 2026-12-13 回報「按通過要等一秒」「已通過的有些卡住不消失，再按跳出已被處理過」）：
 * 確認後卡片立刻消失（不跳成功提示框，杜杜龍 2026-12-13），向中央送出在背景進行；失敗才把卡片放回來並顯示原因。
 * 中央回「已被處理過」（not_pending）＝其實已經處理好了，不放回、不跳錯誤。
 * 記住本次已處理的編號（整個 App 共用），伺服器清單快取還沒更新前（各台伺服器各自快取最多 60 秒）也不會再冒出來。
 */
const handled = new Set<string>();
/** 扣掉本次已處理的申請（標題列數字、是否顯示區塊都用這個）。 */
export const pendingCentral = (data: CentralReviews | null | undefined): CentralReview[] => (data?.reviews ?? []).filter((r) => !handled.has(r.id));

/** 中央申請的共用邏輯（審核動作、已處理紀錄、修改後通過）：通知頁清單與聊天頁時間軸共用。 */
function useCentralCore(onChanged: () => void) {
  const { c } = useTheme();
  const cc = useChatColors();
  const ranks = useApi<Rank[]>("/ranks");
  const [, setTick] = useState(0);
  const rerender = () => setTick((n) => n + 1);
  const [editing, setEditing] = useState<CentralReview | null>(null);
  // 已處理紀錄：審核人員看自己處理過的、一般會員看自己的申請（通知頁「審核」標籤，杜杜龍 2026-12-16）。
  const history = useApi<HistoryRow[]>("/central-reviews/history");
  const rankName = (code: unknown) => ranks.data?.find((r) => r.code === code)?.name ?? text(code);
  const show = (r: CentralReview, v: unknown) => (r.field_key === "rank" ? rankName(v) : text(v));
  const decide = async (r: CentralReview, decision: "approve" | "reject", value?: unknown, valueLabel?: string) => {
    const who = applicantLabel(r.legal_name, r.display_name) || "這位會員";
    const ok = await confirmAsk(value !== undefined ? "修改後通過" : decision === "approve" ? "通過申請" : "不通過申請", value !== undefined ? `${who}申請「${r.field_label}」：${show(r, r.requested_value)}。\n你要改成「${valueLabel}」後通過，系統會通知申請人「經審核者修改後通過」。確定嗎？` : `${who}申請「${r.field_label}」：${show(r, r.current_value)} → ${show(r, r.requested_value)}。${decision === "approve" ? "通過後會員中心會立刻更新並通知對方。" : "不通過會通知對方，原本的資料不變。"}`, decision === "approve" ? "通過" : "不通過");
    if (!ok || handled.has(r.id)) return;
    handled.add(r.id); // 立刻消失＋立刻回饋，不等中央
    rerender();
    onChanged();
    // 成功不再跳出畫面中間的提示框（杜杜龍 2026-12-13）：卡片立刻消失、出現在下方「已處理」就是回饋；只有失敗才提示。
    try {
      await api("POST", `/central-reviews/${r.id}/decision`, { decision, ...(value !== undefined ? { value } : {}), item: { display_name: r.display_name, field_key: r.field_key, field_label: r.field_label, current_value: r.current_value, requested_value: r.requested_value } });
    } catch (e) {
      if ((e as { code?: string }).code !== "not_pending") {
        handled.delete(r.id); // 真的失敗：放回來
        rerender();
        flashText((e as Error).message);
      }
    } finally {
      history.reload();
      onChanged();
    }
  };
  return { c, cc, history, editing, setEditing, decide, show };
}

/**
 * 聊天頁「系統」分類用（杜杜龍 2026-12-19：不分「待處理／已處理」，全部照時間排）：
 * 每一筆中央申請（待審核的照申請時間、已處理的照處理時間）變成一個聊天泡泡，交給系統聊天畫面和其他通知一起依時間排列。
 * 待審核的泡泡下方一排「不通過／修改後通過／通過」（同 LINE 的確認訊息）。
 */
export function useCentralChatItems(data: CentralReviews | null | undefined, onChanged: () => void, fs: number): { items: { key: string; at: string; node: ReactNode }[]; sheet: ReactNode } {
  const { c, cc, history, editing, setEditing, decide, show } = useCentralCore(onChanged);
  const T = (p: { children: ReactNode; bold?: boolean; sub?: boolean; color?: string }) => <Text style={{ fontSize: p.sub ? fs - 3 : fs, lineHeight: (p.sub ? fs - 3 : fs) + 6, fontWeight: p.bold ? "700" : "400", color: p.color ?? (p.sub ? cc.cardSub : cc.ink) }}>{p.children}</Text>;
  const row = (key: string, bubble: ReactNode, time: string) => (
    <View key={key} style={{ flexDirection: "row", alignItems: "flex-end", gap: 6, marginTop: 6, paddingHorizontal: 10 }}>
      <View style={{ width: 36, alignSelf: "flex-start" }}><ChatAvatar url={null} name="系統" size={36} system /></View>
      {bubble}
      <Text style={{ fontSize: 11, color: cc.meta, paddingBottom: 2 }}>{time}</Text>
    </View>
  );
  const line = { borderColor: cc.dark ? "rgba(255,255,255,0.14)" : "rgba(0,0,0,0.12)" };
  const btn = (label: string, onPress: () => void, first: boolean, strong?: boolean) => (
    <Pressable key={label} accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({ pressed }) => [{ flex: 1, minHeight: 50, alignItems: "center", justifyContent: "center", paddingHorizontal: 4, opacity: pressed ? 0.6 : 1 }, !first && { borderLeftWidth: StyleSheet.hairlineWidth, ...line }]}>
      <Text style={{ fontSize: fs - 1, fontWeight: strong ? "800" : "600", color: cc.link, textAlign: "center" }}>{label}</Text>
    </Pressable>
  );
  const pending = data?.available ? pendingCentral(data) : [];
  const items = [
    ...pending.map((r) => {
      const canEdit = r.field_key === "rank" || r.field_key === "education_center" || r.field_key === "education_system";
      return {
        key: `cr:${r.id}`,
        at: r.created_at,
        node: row(
          `cr:${r.id}`,
          <View style={{ maxWidth: "82%", flexShrink: 1, borderRadius: 18, overflow: "hidden", backgroundColor: cc.theirs }}>
            <View style={{ paddingHorizontal: 14, paddingVertical: 10, gap: 2 }}>
              <T bold>{applicantLabel(r.legal_name, r.display_name) || "會員"} 申請{r.field_label}</T>
              {r.award_synced_with ? <T sub>夫妻二人同步：通過後配偶的獎銜也會一起改成同一個</T> : null}
              <T>{show(r, r.current_value)} → <Text style={{ fontWeight: "800" }}>{show(r, r.requested_value)}</Text></T>
              <T sub>{[r.center ? `中心：${r.center}` : "", dateTime(r.created_at)].filter(Boolean).join("　")}</T>
              {r.member_id ? <T sub>上手白金：{r.upline_platinum ?? "未提供"}　上手鑽石：{r.upline_diamond ?? "未提供"}</T> : null}
            </View>
            <View style={[{ flexDirection: "row", borderTopWidth: StyleSheet.hairlineWidth }, line]}>
              {btn("不通過", () => void decide(r, "reject"), true)}
              {canEdit ? btn("修改後通過", () => setEditing(r), false) : null}
              {btn("通過", () => void decide(r, "approve"), false, true)}
            </View>
          </View>,
          hhmm(r.created_at),
        ),
      };
    }),
    ...(history.data ?? []).map((h) => {
      const ok = h.status === "approved";
      const name = applicantLabel(h.legal_name, h.applicant_name) || "會員";
      return {
        key: `ch:${h.id}`,
        at: h.decided_at,
        node: row(
          `ch:${h.id}`,
          <View style={{ maxWidth: "82%", flexShrink: 1, borderRadius: 18, paddingHorizontal: 14, paddingVertical: 10, gap: 2, backgroundColor: cc.theirs }}>
            <T bold>{name} 申請{h.field_label}</T>
            <T>{h.final_text ? `${h.final_text}（審核者修改）` : h.to_text}</T>
            {h.has_member ? <T sub>上手白金：{h.upline_platinum ?? "未提供"}　上手鑽石：{h.upline_diamond ?? "未提供"}</T> : null}
            <T sub color={ok ? (cc.dark ? "#7FD39A" : c.accentText) : c.danger}>{`${ok ? "已通過" : "不通過"}${h.decided_by_name ? `・審核 ${h.decided_by_name}` : ""}`}</T>
          </View>,
          hhmm(h.decided_at),
        ),
      };
    }),
  ];
  const sheet = editing ? <EditApproveSheet review={editing} onClose={() => setEditing(null)} onPick={(v, label) => (setEditing(null), void decide(editing, "approve", v, label))} /> : null;
  return { items, sheet };
}

export function CentralReviewList({ data, onChanged }: { data: CentralReviews; onChanged: () => void }) {
  const { c, history, editing, setEditing, decide, show } = useCentralCore(onChanged);
  const list = pendingCentral(data);
  return (
    <View style={{ gap: space.sm }}>
      {data.available ? (
      <>
      <View style={styles.head}>
        <Icon name="ribbon-outline" size={18} color={c.accentText} />
        <AppText variant="callout" style={{ fontWeight: "800", color: c.accentText }}>
          會員中心的新申請（獎銜、教育中心）
        </AppText>
        <AppText variant="caption" tone="muted">
          {data.scope === "all" ? "全部中心" : "你的中心"}
        </AppText>
      </View>
      {list.length ? (
        list.map((r) => (
          <Card key={r.id} style={{ gap: space.xs }}>
            <AppText variant="headline">
              {applicantLabel(r.legal_name, r.display_name) || "會員"}　申請{r.field_label}
            </AppText>
            {r.award_synced_with ? <AppText variant="caption" style={{ fontWeight: "800" }}>夫妻二人同步：通過後配偶的獎銜也會一起改成同一個</AppText> : null}
            <AppText variant="body">
              {show(r, r.current_value)} → <AppText variant="body" style={{ fontWeight: "800" }}>{show(r, r.requested_value)}</AppText>
            </AppText>
            <AppText variant="caption" tone="muted">
              {[r.center ? `中心：${r.center}` : "", dateTime(r.created_at)].filter(Boolean).join("　")}
            </AppText>
            {r.member_id ? (
              <AppText variant="caption" tone="muted">
                上手白金：{r.upline_platinum ?? "未提供"}　上手鑽石：{r.upline_diamond ?? "未提供"}
              </AppText>
            ) : null}
            <View style={styles.actions}>
              <Pressable accessibilityRole="button" accessibilityLabel="不通過" onPress={() => void decide(r, "reject")} style={({ pressed }) => [styles.btn, { borderColor: c.border, backgroundColor: c.surface }, pressed && { opacity: 0.7 }]}>
                <AppText variant="callout" style={{ fontWeight: "800" }}>
                  不通過
                </AppText>
              </Pressable>
              {r.field_key === "rank" || r.field_key === "education_center" || r.field_key === "education_system" ? (
                <Pressable accessibilityRole="button" accessibilityLabel="修改後通過" onPress={() => setEditing(r)} style={({ pressed }) => [styles.btn, { borderColor: c.accent, backgroundColor: c.surface, opacity: pressed ? 0.7 : 1 }]}>
                  <AppText variant="callout" style={{ fontWeight: "800", color: c.accentText }}>
                    修改後通過
                  </AppText>
                </Pressable>
              ) : null}
              <Pressable accessibilityRole="button" accessibilityLabel="通過" onPress={() => void decide(r, "approve")} style={({ pressed }) => [styles.btn, { backgroundColor: c.accent, borderColor: c.accent }, pressed && { opacity: 0.85 }]}>
                <AppText variant="callout" style={{ fontWeight: "800", color: c.textOnAccent }}>
                  通過
                </AppText>
              </Pressable>
            </View>
          </Card>
        ))
      ) : (
        <Card style={{ alignItems: "center", gap: 2, backgroundColor: c.accentSoft, borderColor: c.accentSoft }}>
          <AppText style={{ fontSize: 26, lineHeight: 34 }}>{history.data?.length ? "🎉" : "✓"}</AppText>
          <AppText variant="headline">沒有等待審核的申請</AppText>
          {history.data?.length ? (
            <AppText variant="caption" tone="muted">
              已處理 {history.data.length} 筆，辛苦了
            </AppText>
          ) : null}
        </Card>
      )}
      </>
      ) : !history.loading && !history.data?.length ? (
        <Card style={{ alignItems: "center", gap: 2 }}>
          <AppText variant="headline">還沒有審核紀錄</AppText>
          <AppText variant="caption" tone="muted" style={{ textAlign: "center" }}>
            你在會員資料申請的獎銜、教育中心，審核完成後會列在這裡。
          </AppText>
        </Card>
      ) : null}
      {editing ? <EditApproveSheet review={editing} onClose={() => setEditing(null)} onPick={(v, label) => (setEditing(null), void decide(editing, "approve", v, label))} /> : null}
      {/* 已處理的申請紀錄（杜杜龍 2026-11-19；2026-11-22 改頭像清單、依日期分組）：審核完成後保留在這裡，不會消失。 */}
      {history.data?.length
        ? [{ day: "已處理", rows: history.data }].map((g) => (
            <View key={g.day} style={{ gap: 6, marginTop: space.sm }}>
              <AppText variant="caption" tone="muted" style={{ fontWeight: "800" }}>
                已處理
              </AppText>
              <Card style={{ paddingVertical: 4, opacity: 0.45 }}>
                {g.rows.map((h, i) => {
                  const ok = h.status === "approved";
                  const name = applicantLabel(h.legal_name, h.applicant_name) || "會員";
                  const content = h.final_text ? `${h.final_text}（審核者修改）` : h.to_text;
                  return (
                    <View key={h.id} style={[styles.hrow, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.border }]}>
                      <View style={[styles.avatar, { backgroundColor: c.accentSoft }]}>
                        <AppText variant="headline" style={{ color: c.accentText }}>
                          {name.slice(0, 1)}
                        </AppText>
                      </View>
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <AppText variant="body" style={{ fontWeight: "800" }}>
                          {name}
                          <AppText variant="caption" tone="muted">{`　${h.field_label}`}</AppText>
                        </AppText>
                        <AppText variant="caption" tone="muted">
                          {[content, h.decided_by_name ? `審核 ${h.decided_by_name}` : ""].filter(Boolean).join("·")}
                        </AppText>
                        {h.has_member ? (
                          <AppText variant="caption" tone="muted">
                            上手白金：{h.upline_platinum ?? "未提供"}　上手鑽石：{h.upline_diamond ?? "未提供"}
                          </AppText>
                        ) : null}
                      </View>
                      <View style={{ alignItems: "flex-end", gap: 2 }}>
                        <View style={{ borderRadius: radius.pill, paddingHorizontal: 8, paddingVertical: 2, backgroundColor: ok ? c.accentSoft : c.dangerSoft }}>
                          <AppText variant="caption" style={{ fontWeight: "800", color: ok ? c.accentText : c.danger }}>
                            {ok ? "通過" : "不通過"}
                          </AppText>
                        </View>
                        <AppText variant="caption" tone="muted">
                          {hhmm(h.decided_at)}
                        </AppText>
                      </View>
                    </View>
                  );
                })}
              </Card>
            </View>
          ))
        : null}
    </View>
  );
}

/** 審核者修改後通過（杜杜龍 2026-11-20）：獎銜、中心用清單選，系統用輸入；選好後回到確認面板讓審核者看到改了什麼。 */
function EditApproveSheet({ review, onClose, onPick }: { review: CentralReview; onClose: () => void; onPick: (value: unknown, label: string) => void }) {
  const { c } = useTheme();
  const ranks = useApi<Rank[]>(review.field_key === "rank" ? "/ranks" : null);
  const centers = useApi<string[]>(review.field_key === "education_center" ? "/centers" : null);
  const [text, setText] = useState("");
  const objectForm = typeof review.requested_value === "object" && review.requested_value !== null; // 中央用 {option, custom_text} 時照同格式送
  const wrap = (v: string): unknown => (objectForm ? { option: v, custom_text: null } : v);
  const rows: { value: string; label: string }[] = review.field_key === "rank" ? (ranks.data ?? []).filter((r) => r.code !== "none").map((r) => ({ value: r.code, label: r.name })) : review.field_key === "education_center" ? (centers.data ?? []).map((x) => ({ value: x, label: x })) : [];
  return (
    <BottomSheet onClose={onClose}>
      <AppText variant="headline">{`修改「${review.field_label}」後通過`}</AppText>
      <AppText variant="caption" tone="muted">
        選好新的內容，系統會再請你確認；申請人會收到「經審核者修改後通過」的通知。
      </AppText>
      {review.field_key === "education_system" ? (
        <>
          <TextInput {...NO_AUTOFILL} value={text} onChangeText={setText} placeholder="輸入系統名稱" placeholderTextColor={c.textMuted} style={{ minHeight: 48, borderWidth: 1, borderRadius: radius.md, paddingHorizontal: space.md, color: c.text, borderColor: c.border, backgroundColor: c.surface, fontSize: 16 }} />
          <Button label="下一步" onPress={() => text.trim() && onPick(wrap(text.trim()), text.trim())} disabled={!text.trim()} fullWidth />
        </>
      ) : (
        <SheetScroll>
          {rows.map((o) => (
            <Pressable key={o.value} accessibilityRole="button" onPress={() => onPick(wrap(o.value), o.label)} style={{ minHeight: 48, justifyContent: "center", paddingHorizontal: space.md, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: c.border }}>
              <AppText variant="body">{o.label}</AppText>
            </Pressable>
          ))}
          {!rows.length ? <AppText tone="muted">讀取中…</AppText> : null}
        </SheetScroll>
      )}
      {/* 所有上拉選單一致：底部固定「關閉」鈕（杜杜龍 2026-12-06）。 */}
      <Button variant="cancel" label="關閉" onPress={onClose} fullWidth />
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" },
  actions: { flexDirection: "row", gap: space.sm, marginTop: space.xs },
  hrow: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 10 },
  avatar: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  btn: { flex: 1, minHeight: 48, borderRadius: radius.md, borderWidth: 1, alignItems: "center", justifyContent: "center" },
});
