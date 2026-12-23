import { router, type Href } from "expo-router";
import { useState, type ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { applicantLabel, type MyTasks, type Order, type ReviewLogItem } from "@/api/client";
import { noticeTarget } from "@/features/format";
import { approveOrder, ReasonSheet } from "@/features/orders/quick-review";
import { useSession } from "@/state/session";
import { useTheme } from "@/theme/theme";
import { GoLine, goCenter, goCourses, goPerson, type GoPart } from "@/ui/go-line";
import { ChatAvatar, clockLabel, useChatColors } from "./chat-ui";

/** 系統對話裡的一個泡泡按鈕（泡泡最下面一排、細線分隔；和中央申請泡泡同一種樣式）。 */
export type SysBtn = { label: string; onPress: () => void; strong?: boolean; danger?: boolean; disabled?: boolean };

const partsOf = (t: string | GoPart[]): GoPart[] => (typeof t === "string" ? [t] : t);

/**
 * 系統對話的「卡片泡泡」（杜杜龍 2026-12-19「對話介面要一致」）：左邊系統頭像、泡泡裡一行行文字、最下面一排按鈕、右邊時間。
 * 待辦（報名審核、我的報名、留言檢舉、食譜投稿）都用這個，和中央申請泡泡長得一樣，不再用另一種卡片樣式。
 */
export function SysBubble({ fs, title, lines, sub, buttons, at }: { fs: number; /** 每一行可以是純文字，或 GoLine 的片段（人名、課程、中心可以點）。 */ title: string | GoPart[]; lines?: (string | GoPart[])[]; sub?: (string | GoPart[] | { parts: GoPart[]; color: string })[]; buttons?: SysBtn[]; at: string }) {
  const cc = useChatColors();
  const { c } = useTheme();
  const line = { borderColor: cc.dark ? "rgba(255,255,255,0.14)" : "rgba(0,0,0,0.12)" };
  return (
    <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 6, marginTop: 6, paddingHorizontal: 10 }}>
      <View style={{ width: 36, alignSelf: "flex-start" }}><ChatAvatar url={null} name="系統" size={36} system /></View>
      <View style={{ maxWidth: "82%", flexShrink: 1, borderRadius: 18, overflow: "hidden", backgroundColor: cc.theirs }}>
        <View style={{ paddingHorizontal: 14, paddingVertical: 10, gap: 2 }}>
          <GoLine parts={partsOf(title)} style={{ fontSize: fs, lineHeight: fs + 6, fontWeight: "700", color: cc.ink }} />
          {(lines ?? []).map((t, i) => <GoLine key={`l${i}`} parts={partsOf(t)} style={{ fontSize: fs, lineHeight: fs + 6, color: cc.ink }} />)}
          {(sub ?? []).map((t, i) => {
            const rich = typeof t !== "string" && !Array.isArray(t);
            return <GoLine key={`s${i}`} parts={rich ? t.parts : partsOf(t)} style={{ fontSize: fs - 3, lineHeight: fs + 3, color: rich ? t.color : cc.cardSub }} />;
          })}
        </View>
        {buttons?.length ? (
          <View style={[{ flexDirection: "row", borderTopWidth: StyleSheet.hairlineWidth }, line]}>
            {buttons.map((b, i) => (
              <Pressable key={b.label} accessibilityRole="button" accessibilityLabel={b.label} disabled={b.disabled} onPress={b.onPress} style={({ pressed }) => [{ flex: 1, minHeight: 50, alignItems: "center", justifyContent: "center", paddingHorizontal: 4, opacity: b.disabled ? 0.4 : pressed ? 0.6 : 1 }, i > 0 && { borderLeftWidth: StyleSheet.hairlineWidth, ...line }]}>
                <Text style={{ fontSize: fs - 1, fontWeight: b.strong ? "800" : "600", color: b.danger ? c.danger : cc.link, textAlign: "center" }}>{b.label}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}
      </View>
      <Text style={{ fontSize: 11, color: cc.meta, paddingBottom: 2 }}>{clockLabel(at)}</Text>
    </View>
  );
}

const coursesOf = (o: Order) => goCourses(o.items.map((i) => ({ id: i.courseId, title: i.title })));
/** 「中心：新竹中心 122　非寰宇系統」那一行；都沒有就是空的。 */
const centerLine = (center: string, hglobal: boolean): GoPart[] => [...(center ? ["中心：", goCenter(center)] : []), !hglobal ? `${center ? "　" : ""}非寰宇系統` : ""].filter(Boolean);
const days = (iso: string) => Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 86400000));

/**
 * 系統對話的待辦泡泡（杜杜龍 2026-12-19）：照時間排進對話（報名審核＝報名時間、我的報名＝報名時間；留言檢舉、食譜投稿沒有時間＝放最新）。
 * 報名審核處理完不消失（杜杜龍 2026-12-22）：變成「已通過／已退回・審核 誰」的紀錄泡泡，照審核時間留在對話裡（和中央申請的紀錄同款）。
 */
export function useTaskChatItems(tasks: MyTasks | null | undefined, log: ReviewLogItem[] | null | undefined, onChanged: () => void, fs: number): { items: { key: string; at: string; node: ReactNode }[]; sheet: ReactNode } {
  const { member } = useSession();
  const { c } = useTheme();
  const cc = useChatColors();
  const [sheet, setSheet] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const now = new Date().toISOString();
  const items: { key: string; at: string; node: ReactNode }[] = [];
  for (const o of tasks?.reviews ?? []) {
    // 自己的報名也可以自己審核，泡泡長得和其他學員一模一樣（杜杜龍 2026-12-22）。
    const own = !!o.memberSub && o.memberSub === member?.sub;
    const d = days(o.createdAt);
    const tag = o.joinMethod === "invite_request" ? "指定邀請制申請" : d ? `等待審核・已 ${d} 天` : "等待審核";
    items.push({
      key: `rv:${o.id}`,
      at: o.createdAt,
      node: (
        <SysBubble
          fs={fs}
          at={o.createdAt}
          title={[goPerson(applicantLabel(o.legalName ?? null, o.memberName) || "會員", o.memberSub), " 報名課程"]}
          lines={[coursesOf(o)]}
          sub={[centerLine(o.centerLabel, o.hglobal), tag]}
          buttons={[
            // 審核只有「退回」「通過」兩個按鈕（杜杜龍 2026-12-19：需補件、詳細已永久移除）。
            { label: "退回", onPress: () => setSheet(o.id), danger: true, disabled: busy === o.id },
            { label: "通過", onPress: () => void approveOrder(o.id, onChanged, (b) => setBusy(b ? o.id : null), own), strong: true, disabled: busy === o.id },
          ]}
        />
      ),
    });
  }
  const waiting = new Set((tasks?.reviews ?? []).map((o) => o.id));
  for (const r of log ?? []) {
    if (waiting.has(r.id)) continue;
    const ok = r.result === "approved";
    const word = ok ? "已通過" : r.result === "revoked" ? "已移除報名資格" : "已退回";
    items.push({
      key: `rl:${r.id}`,
      at: r.at,
      node: (
        <SysBubble
          fs={fs}
          at={r.at}
          title={[goPerson(r.name, r.memberSub), " 報名課程"]}
          lines={[goCourses(r.courses)]}
          sub={[
            centerLine(r.centerLabel, r.hglobal),
            r.reason ? `原因：${r.reason}` : "",
            { parts: [word, ...(r.byName ? ["・審核 ", goPerson(r.byName, r.bySub)] : [])], color: ok ? (cc.dark ? "#7FD39A" : c.accentText) : c.danger },
          ]}
        />
      ),
    });
  }
  for (const o of tasks?.mine ?? []) {
    items.push({
      key: `my:${o.id}`,
      at: o.createdAt,
      node: (
        <SysBubble
          fs={fs}
          at={o.createdAt}
          title="你的報名等待審核中"
          lines={[coursesOf(o)]}
          sub={["免費報名"]}
          buttons={[{ label: "查看課程", onPress: () => router.push(noticeTarget(`/course/${o.items[0]?.courseId ?? ""}`) as Href), strong: true }]}
        />
      ),
    });
  }
  if (tasks?.comments) {
    items.push({ key: "cm", at: now, node: <SysBubble fs={fs} at={now} title="留言檢舉" lines={[`有 ${tasks.comments} 則留言被檢舉`]} buttons={[{ label: "前往處理", onPress: () => router.push("/admin/comments" as Href), strong: true }]} /> });
  }
  for (const r of tasks?.recipes ?? []) {
    items.push({ key: `rc:${r.id}`, at: now, node: <SysBubble fs={fs} at={now} title="食譜投稿待審核" lines={[r.title]} sub={r.authorName ? [`${r.authorName} 投稿`] : []} buttons={[{ label: "前往審核", onPress: () => router.push(`/recipe/${r.id}` as Href), strong: true }]} /> });
  }
  return { items, sheet: sheet ? <ReasonSheet orderId={sheet} onClose={() => setSheet(null)} onDone={onChanged} /> : null };
}
