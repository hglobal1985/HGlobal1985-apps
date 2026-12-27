/** 首頁的幾小塊：新會員三步、中心一起種的樹、每天一句、分色的捷徑、小樹的說明。 */
import { View } from "react-native";
import { Tree } from "@kit/skin";
import { useTheme } from "@kit/theme";
import { BottomSheet, Card, CardGrid, Icon, ListRow, Press, ProgressBar, Text, type IconName } from "@kit/ui";
import { addDays, twWeekday } from "@shared/time.ts";
import { GROVE_HOURS, type HomeGrove, type HomePage, type HomeStep, type HomeTree } from "@shared/walk/home.ts";
import { hoursText } from "@shared/walk/rank.ts";
import { HEAD_LOOK, headOf } from "../find/looks.ts";

const STEP_ICON: Record<HomeStep["key"], IconName> = { profile: "ph-identification-card-fill", video: "ph-play-circle-fill", friend: "ph-user-plus-fill" };
export function Steps({ steps }: { steps: HomeStep[] }) {
  const { c, sp } = useTheme();
  const done = steps.filter((s) => s.done).length;
  return (
    <Card gap={4}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: sp(8) }}>
        <Text variant="headline" style={{ flex: 1 }}>
          三步上手
        </Text>
        <Text variant="callout" tone="muted">
          {done} / {steps.length}
        </Text>
      </View>
      {steps.map((s, i) => (
        <ListRow key={s.key} dense icon={s.done ? "checkmark-circle" : STEP_ICON[s.key]} iconColor={s.done ? c.success : undefined} title={s.title} href={s.done ? undefined : s.href} line={i < steps.length - 1} />
      ))}
    </Card>
  );
}
export function Grove({ grove: g }: { grove: HomeGrove }) {
  const { sz, sp } = useTheme();
  const top = GROVE_HOURS[Math.min(g.stage + 1, GROVE_HOURS.length - 1)]! * 3600;
  return (
    <Card href={g.path} label={`${g.name}一起種的樹`} style={{ flexDirection: "row", alignItems: "center", gap: sp(12) }}>
      <Tree stage={g.stage} size={sz(66)} />
      <View style={{ flex: 1, minWidth: 0, gap: sp(5) }}>
        <Text variant="headline" lines={2}>
          {g.name}一起種的樹
        </Text>
        <ProgressBar value={g.next ? g.seconds / top : 1} label="長到下一階" />
        <Text variant="caption" tone="muted">
          {g.people ? `這個月 ${g.people} 位夥伴一起看了 ${hoursText(g.seconds)}` : "這個月還沒有人開始，看一支就會發芽"}
          {g.next && g.people ? `，再 ${hoursText(g.next)}就長大` : ""}
          {g.grown ? `。已經種成 ${g.grown} 棵` : ""}
        </Text>
      </View>
    </Card>
  );
}
export function Quote({ text }: { text: string }) {
  const { c, sp } = useTheme();
  return (
    <View style={{ flexDirection: "row", gap: sp(10), paddingHorizontal: sp(6), paddingVertical: sp(4) }}>
      <Icon name="ph-plant-fill" size={24} color={c.gold} />
      <Text bold tone="accent" style={{ flex: 1 }}>
        {text}
      </Text>
    </View>
  );
}
/** 分色的捷徑：和找課頁的標題列同一份名單。 */
export function Heads({ heads }: { heads: HomePage["heads"] }) {
  const { c, tint, sz, sp } = useTheme();
  return (
    <CardGrid min={156} gap={10} max={5}>
      {heads.filter((h) => headOf(h.key)).map((h) => {
        const look = HEAD_LOOK[h.key];
        const ink = tint(look.tint);
        return (
          <Press key={h.key} href={h.href} squeeze="row" style={{ flexDirection: "row", alignItems: "center", gap: sp(9), minHeight: sz(60), paddingHorizontal: sp(12), borderRadius: 14, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border, borderBottomWidth: 3, borderBottomColor: ink }}>
            <Icon name={look.icon} size={25} color={ink} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text bold lines={2} style={{ color: ink }}>
                {h.title}
              </Text>
              {h.count ? (
                <Text variant="caption" tone="muted">
                  {h.count.toLocaleString("en-US")} 個
                </Text>
              ) : null}
            </View>
          </Press>
        );
      })}
    </CardGrid>
  );
}
/** 點小樹：怎麼長大、這七天哪幾天有來。 */
export function TreeSheet({ tree, today, onClose }: { tree: HomeTree; today: string; onClose: () => void }) {
  const { c, sz, sp } = useTheme();
  const box = { flex: 1, alignItems: "center", gap: 2, paddingVertical: sp(12), borderRadius: 14, backgroundColor: c.surfaceMuted } as const;
  return (
    <BottomSheet title="我的小樹" onClose={onClose}>
      <View style={{ alignItems: "center" }}>
        <Tree stage={tree.stage} size={sz(150)} />
      </View>
      <View style={{ flexDirection: "row", gap: sp(10) }}>
        {[
          [`${tree.streak}`, "天連續"],
          [`${tree.days}`, "天總共有來"],
          [`${tree.fruits}`, "顆果實"],
        ].map(([n, label]) => (
          <View key={label} style={box}>
            <Text variant="title">{n}</Text>
            <Text variant="caption" tone="muted">
              {label}
            </Text>
          </View>
        ))}
      </View>
      <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
        {tree.week.map((on, i) => {
          const day = addDays(today, i - 6);
          return (
            <View key={day} style={{ alignItems: "center", gap: 4 }} aria-label={`${day}${on ? "有來" : "沒來"}`}>
              <Text variant="caption" tone="muted">
                {i === 6 ? "今天" : "日一二三四五六"[twWeekday(Date.parse(`${day}T04:00:00Z`))]}
              </Text>
              <View style={{ width: sz(34), height: sz(34), borderRadius: 999, alignItems: "center", justifyContent: "center", backgroundColor: on ? c.accent : c.surfaceMuted }}>{on ? <Icon name="checkmark" size={18} color={c.textOnAccent} /> : null}</View>
            </View>
          );
        })}
      </View>
      <Text variant="callout" tone="muted">
        看課的時間越多，樹長得越大。有看課或澆水的那天就算有來；三件小事都做完，會結一顆果實。中斷了只是連續天數重新算，累計的天數和果實不會少。
      </Text>
    </BottomSheet>
  );
}
