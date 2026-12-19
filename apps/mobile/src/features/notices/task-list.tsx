import { router, type Href } from "expo-router";
import { PersonLine } from "@/features/people/person-line";
import { View } from "react-native";
import type { CentralReviews, MyTasks, Order } from "@/api/client";
import { noticeTarget } from "@/features/format";
import { CentralReviewList, pendingCentral } from "@/features/notices/central-reviews";
import { QuickReview } from "@/features/orders/quick-review";
import { useApi, useSession } from "@/state/session";
import { space } from "@/theme/tokens";
import { AppText, Button, Card, Pill, type PillTone } from "@/ui";

/**
 * 「待辦」分頁（杜杜龍 2026-12-06 通知重新規劃）：要你動手的事，直接看資料現況；不管誰處理完，所有人這裡都會自動消失。
 * 學員：自己的報名（等待審核、需補件；2026-12-13 全站取消繳費）。審核人員：待審的報名、中央申請（獎銜／中心／系統）。
 * 總部：被檢舉的留言、待審核的食譜投稿。
 */
export function useMyTasks() {
  const { member } = useSession();
  return useApi<MyTasks>(member ? "/my/tasks" : null);
}

/** 需要學員自己動手的報名：被要求補件（延後再審）。等待審核中的只顯示、不算待辦數（2026-12-13 全站取消繳費）。 */
export const mineNeedsAction = (o: Order) => !!o.deferred;

/** 待辦件數（通知分頁上的紅色數字、底部選單的數字都用這個）。 */
export function taskCount(t: MyTasks | null | undefined, central: CentralReviews | null | undefined): number {
  return (t ? t.reviews.length + t.mine.filter(mineNeedsAction).length + t.comments + t.recipes.length : 0) + (central?.available ? pendingCentral(central).length : 0);
}

const days = (iso: string) => Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 86400000));
const md = (iso: string) => {
  const d = new Date(iso);
  return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};
const titleOf = (o: Order) => o.items.map((i) => i.title).join("、");

/** 審核人員看到的報名卡片狀態。 */
function reviewTag(o: Order): { label: string; tone: PillTone } {
  if (o.deferred) return { label: "延後再審", tone: "neutral" };
  if (o.joinMethod === "invite_request") return { label: "邀請制申請", tone: "accent" };
  const d = days(o.createdAt);
  return { label: d ? `等待審核・${d} 天` : "等待審核", tone: "warning" };
}
/** 學員自己的報名卡片狀態。 */
function mineTag(o: Order): { label: string; tone: PillTone } {
  if (o.deferred) return { label: "需補件", tone: "danger" };
  return { label: "等待審核", tone: "neutral" };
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

/** 一張報名審核卡片（待辦頁與聊天頁「系統」分類共用；聊天頁照報名時間排進對話，杜杜龍 2026-12-19）。 */
export function ReviewCard({ o, onChanged }: { o: MyTasks["reviews"][number]; onChanged: () => void }) {
  const tag = reviewTag(o);
  return (
    <Card style={{ gap: 6 }}>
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
        免費報名｜報名 {md(o.createdAt)}
      </AppText>
      <QuickReview order={o} onDone={onChanged} />
    </Card>
  );
}

export function TaskList({ tasks, central, onCentralChanged, onChanged, chat }: { tasks: MyTasks | null | undefined; central: CentralReviews | null | undefined; onCentralChanged: () => void; onChanged: () => void; /** 聊天頁「系統」分類：中央申請與已處理改成聊天泡泡（杜杜龍 2026-12-18）。 */ chat?: { fs: number } }) {
  const mine = tasks?.mine ?? [];
  const reviews = tasks?.reviews ?? [];
  const recipes = tasks?.recipes ?? [];
  const comments = tasks?.comments ?? 0;
  const centralOn = !!central?.available && pendingCentral(central).length > 0 && !chat;
  const empty = !mine.length && !(reviews.length && !chat) && !recipes.length && !comments && !centralOn;
  if (tasks && empty)
    return (
      <Card style={{ alignItems: "center", gap: space.xs, paddingVertical: space.lg }}>
        <AppText variant="headline">目前沒有待辦</AppText>
        <AppText variant="callout" tone="muted" style={{ textAlign: "center" }}>
          需要你處理的事（例如審核報名、補件）會出現在這裡，處理完會自動消失。
        </AppText>
      </Card>
    );
  return (
    <View style={{ gap: space.sm }}>
      {mine.length ? (
        <Section title={`我的報名（${mine.length}）`}>
          {mine.map((o) => {
            const tag = mineTag(o);
            return (
              <Card key={o.id} style={{ gap: 6 }}>
                <View style={{ flexDirection: "row" }}>
                  <Pill label={tag.label} tone={tag.tone} />
                </View>
                <AppText variant="headline">{titleOf(o)}</AppText>
                <AppText variant="callout" tone="muted">
                  免費報名
                </AppText>
                {o.deferred && o.rejectReason ? <AppText tone="danger">原因：{o.rejectReason}</AppText> : null}
                <Button label="查看課程" onPress={() => router.push(noticeTarget(`/course/${o.items[0]?.courseId ?? ""}`) as Href)} fullWidth />{/* 報名明細頁已永久移除（杜杜龍 2026-12-14），改到課程頁看審核狀態 */}
              </Card>
            );
          })}
        </Section>
      ) : null}
      {/* 聊天頁「系統」分類：報名審核卡片改由系統聊天畫面照報名時間排進對話（杜杜龍 2026-12-19），這裡不列。 */}
      {reviews.length && !chat ? (
        <Section title={`報名審核（${reviews.length}）`}>
          {reviews.map((o) => <ReviewCard key={o.id} o={o} onChanged={onChanged} />)}
        </Section>
      ) : null}
      {/* 聊天頁「系統」分類：中央申請改由系統聊天畫面和其他通知一起照時間排（useCentralChatItems，杜杜龍 2026-12-19），這裡不列。 */}
      {centralOn && !chat ? (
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

