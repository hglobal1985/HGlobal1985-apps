import { router, type Href } from "expo-router";
import { PersonLine } from "@/features/people/person-line";
import { View } from "react-native";
import { PAYMENT_METHODS, type CentralReviews, type MyTasks, type Order } from "@/api/client";
import { ntd, noticeTarget } from "@/features/format";
import { CentralReviewList, pendingCentral } from "@/features/notices/central-reviews";
import { QuickReview } from "@/features/orders/quick-review";
import { useApi, useSession } from "@/state/session";
import { space } from "@/theme/tokens";
import { AppText, Button, Card, Pill, type PillTone } from "@/ui";

/**
 * 「待辦」分頁（杜杜龍 2026-12-06 通知重新規劃）：要你動手的事，直接看資料現況；不管誰處理完，所有人這裡都會自動消失。
 * 學員：自己的報名（待繳費、窗口核對中、需補件）。審核人員：待審的報名（學員已回報繳費的排前面）、中央申請（獎銜／中心／系統）。
 * 總部：被檢舉的留言、待審核的食譜投稿。
 */
export function useMyTasks() {
  const { member } = useSession();
  return useApi<MyTasks>(member ? "/my/tasks" : null);
}

/** 需要學員自己動手的報名：還沒回報繳費，或被要求補件（延後再審）。窗口核對中的只顯示、不算待辦數。 */
export const mineNeedsAction = (o: Order) => o.deferred || !(o.payments?.length ?? 0);

/** 待辦件數（通知分頁上的紅色數字、底部選單的數字都用這個）。 */
export function taskCount(t: MyTasks | null | undefined, central: CentralReviews | null | undefined): number {
  return (t ? t.reviews.length + t.mine.filter(mineNeedsAction).length + t.comments + t.recipes.length : 0) + (central?.available ? pendingCentral(central).length : 0);
}

const days = (iso: string) => Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 86400000));
const md = (iso: string) => {
  const d = new Date(iso);
  return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};
const methodLabel = (k: string) => PAYMENT_METHODS.find((m) => m.key === k)?.label ?? k;
/** 學員最新一次回報繳費的摘要：「轉帳・NT$1,200・後五碼 54321・12/05 14:30」。 */
function paymentLine(o: Order): string | null {
  const p = o.payments?.at(-1);
  if (!p) return null;
  return [methodLabel(p.method), p.amountTwd != null ? ntd(p.amountTwd) : "", p.last5 ? `後五碼 ${p.last5}` : "", p.friendName ? `代付：${p.friendName}` : "", p.paidAt ? md(p.paidAt) : ""].filter(Boolean).join("・");
}
const titleOf = (o: Order) => o.items.map((i) => i.title).join("、");

/** 審核人員看到的報名卡片狀態。 */
function reviewTag(o: Order): { label: string; tone: PillTone } {
  if (o.deferred) return { label: "延後再審", tone: "neutral" };
  if (o.joinMethod === "invite_request") return { label: "邀請制申請", tone: "accent" };
  if (o.payments?.length) return { label: "學員已回報繳費", tone: "success" };
  const d = days(o.createdAt);
  return { label: d ? `尚未回報繳費・${d} 天` : "尚未回報繳費", tone: "warning" };
}
/** 學員自己的報名卡片狀態。 */
function mineTag(o: Order): { label: string; tone: PillTone } {
  if (o.deferred) return { label: "需補件", tone: "danger" };
  if (o.joinMethod === "invite_request") return { label: "等待審核", tone: "neutral" };
  if (o.payments?.length) return { label: "窗口核對中", tone: "neutral" };
  return { label: "待繳費", tone: "warning" };
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={{ gap: space.sm, marginTop: space.sm }}>
      <AppText variant="callout" tone="muted" style={{ fontWeight: "800" }}>
        {title}
      </AppText>
      {children}
    </View>
  );
}

export function TaskList({ tasks, central, onCentralChanged, onChanged }: { tasks: MyTasks | null | undefined; central: CentralReviews | null | undefined; onCentralChanged: () => void; onChanged: () => void }) {
  const mine = tasks?.mine ?? [];
  const reviews = tasks?.reviews ?? [];
  const recipes = tasks?.recipes ?? [];
  const comments = tasks?.comments ?? 0;
  const centralOn = !!central?.available && pendingCentral(central).length > 0;
  const empty = !mine.length && !reviews.length && !recipes.length && !comments && !centralOn;
  if (tasks && empty)
    return (
      <Card style={{ alignItems: "center", gap: space.xs, paddingVertical: space.lg }}>
        <AppText variant="headline">目前沒有待辦</AppText>
        <AppText variant="callout" tone="muted" style={{ textAlign: "center" }}>
          需要你處理的事（例如繳費、審核報名）會出現在這裡，處理完會自動消失。
        </AppText>
      </Card>
    );
  return (
    <View style={{ gap: space.sm }}>
      {mine.length ? (
        <Section title={`我的報名（${mine.length}）`}>
          {mine.map((o) => {
            const tag = mineTag(o);
            const pay = paymentLine(o);
            return (
              <Card key={o.id} style={{ gap: 6 }}>
                <View style={{ flexDirection: "row" }}>
                  <Pill label={tag.label} tone={tag.tone} />
                </View>
                <AppText variant="headline">{titleOf(o)}</AppText>
                <AppText variant="callout" tone="muted">
                  {o.totalTwd ? `應繳 ${ntd(o.totalTwd)}` : "免費"}
                  {pay ? `｜已回報：${pay}` : ""}
                </AppText>
                {o.deferred && o.rejectReason ? <AppText tone="danger">原因：{o.rejectReason}</AppText> : null}
                <Button label={o.payments?.length || !o.totalTwd ? "查看報名進度" : "查看繳費方式・回報繳費"} onPress={() => router.push(noticeTarget(`/orders/${o.id}`) as Href)} fullWidth />
              </Card>
            );
          })}
        </Section>
      ) : null}
      {reviews.length ? (
        <Section title={`報名審核（${reviews.length}）`}>
          {reviews.map((o) => {
            const tag = reviewTag(o);
            const pay = paymentLine(o);
            return (
              <Card key={o.id} style={{ gap: 6 }}>
                <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap" }}>
                  <Pill label={tag.label} tone={tag.tone} />
                  {o.centerLabel ? <Pill label={o.centerLabel} tone="accent" /> : null}
                  {!o.hglobal ? <Pill label="非寰宇系統" tone="warning" /> : null}
                </View>
                <View style={{ flexDirection: "row" }}>
                  <PersonLine name={o.memberName} legalName={o.legalName} avatarUrl={o.memberAvatar} center={o.centerLabel} size={40} />
                </View>
                <AppText variant="headline">{titleOf(o)}</AppText>
                <AppText variant="callout" tone="muted">
                  {o.totalTwd ? `應繳 ${ntd(o.totalTwd)}` : "免費"}｜報名 {md(o.createdAt)}
                </AppText>
                {pay ? <AppText variant="callout">學員回報：{pay}</AppText> : null}
                {o.payments?.at(-1)?.amountTwd != null && o.payments.at(-1)!.amountTwd !== o.totalTwd ? (
                  <AppText variant="callout" tone="warning" style={{ fontWeight: "700" }}>
                    ⚠ 回報金額與應繳 {ntd(o.totalTwd)} 不同，請核對
                  </AppText>
                ) : null}
                <QuickReview order={o} onDone={onChanged} />
              </Card>
            );
          })}
        </Section>
      ) : null}
      {centralOn ? (
        <Section title={`中央申請（${pendingCentral(central).length}）`}>
          <CentralReviewList data={central!} onChanged={onCentralChanged} />
        </Section>
      ) : null}
      {comments ? (
        <Section title="留言檢舉">
          <Card style={{ gap: 6 }}>
            <AppText variant="headline">有 {comments} 則留言被檢舉</AppText>
            <Button label="前往處理" onPress={() => router.push("/admin/comments" as Href)} fullWidth />
          </Card>
        </Section>
      ) : null}
      {recipes.length ? (
        <Section title={`食譜投稿（${recipes.length}）`}>
          {recipes.map((r) => (
            <Card key={r.id} onPress={() => router.push(`/recipe/${r.id}` as Href)} accessibilityLabel={`審核食譜 ${r.title}`} style={{ gap: 4 }}>
              <AppText variant="headline">{r.title}</AppText>
              <AppText variant="callout" tone="muted">
                {r.authorName ? `${r.authorName} 投稿・` : ""}點這裡審核
              </AppText>
            </Card>
          ))}
        </Section>
      ) : null}
    </View>
  );
}

