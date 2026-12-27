/** 個人頁上面那一塊：頭像＋年資泡泡、名字＋獎銜、「寰宇新竹・大學講師」、會閃光的獎章；下面一列學習數字。 */
import { useEffect, useState, type ReactNode } from "react";
import { View } from "react-native";
import { useReducedMotion } from "../../theme/reduced.ts";
import { useTheme } from "../../theme/theme.tsx";
import { Avatar } from "../../ui/avatar.tsx";
import { fitLine } from "../../ui/fit-line.ts";
import { Icon } from "../../ui/icon";
import { Pill } from "../../ui/pill.tsx";
import { Press } from "../../ui/press";
import { ShinyBadge } from "../../ui/shiny-badge";
import { Text } from "../../ui/text.tsx";
import type { ProfileProps } from "../types.ts";

const FACE = 72;
/** 名字和旁邊的獎銜最大、最小用多大的字；放不下先縮小，還是放不下才換行，不出現「…」。 */
const NAME = [25, 18] as const;

export default function Profile(p: ProfileProps) {
  return <ProfileView {...p} />;
}
/** 別款佈景的裝飾：top 最上面一條、face 掛在頭像左上角的東西（按不到，不擋頭像）。 */
export function ProfileView({ top, face, name, avatar, rankName, badge, place, titles, years, stats, roles, camera, onAvatar, onName, actions }: ProfileProps & { top?: ReactNode; face?: ReactNode }) {
  const { c, sp, sz, fs, big } = useTheme();
  const [room, setRoom] = useState<number | null>(null);
  const dot = sz(26);
  const words = (
    <>
      <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: sp(8), rowGap: 2 }}>
        <Text fixed bold style={{ fontSize: fitLine(name, room, fs(NAME[0]), fs(NAME[1])), color: c.text }}>
          {name}
        </Text>
        {rankName ? (
          <View style={{ borderWidth: 1.5, borderColor: c.warning, borderRadius: 8, paddingHorizontal: sp(7), paddingVertical: 1, flexShrink: 1 }}>
            <Text variant="caption" bold tone="warning">
              {rankName}
            </Text>
          </View>
        ) : null}
      </View>
      <Where place={place} titles={titles} />
    </>
  );
  const who = (
    <View style={big ? null : { flex: 1, minWidth: 0 }} onLayout={(e) => setRoom(e.nativeEvent.layout.width)}>
      {onName ? (
        <Press onPress={onName} label="改基本資料" squeeze="none">
          {words}
        </Press>
      ) : (
        words
      )}
    </View>
  );
  return (
    <View style={{ gap: sp(12) }}>
      {top}
      <View style={{ flexDirection: "row", alignItems: "center", gap: sp(14) }}>
        <View>
          <Avatar name={name} src={avatar} size={FACE} onPress={onAvatar} />
          {face}
          {years !== null ? (
            <View aria-label={`加入滿 ${years} 年`} role="img" style={{ position: "absolute", right: -4, bottom: -4, minWidth: dot, height: dot, borderRadius: dot, borderWidth: 2, borderColor: c.background, paddingHorizontal: 4, backgroundColor: c.gold, alignItems: "center", justifyContent: "center", pointerEvents: "none" }}>
              <Text variant="caption" bold style={{ color: c.goldText }}>
                {years}
              </Text>
            </View>
          ) : null}
          {camera ? (
            <View style={{ position: "absolute", left: -4, bottom: -4, width: dot, height: dot, borderRadius: dot, borderWidth: 2, borderColor: c.background, backgroundColor: c.accent, alignItems: "center", justifyContent: "center", pointerEvents: "none" }}>
              <Icon name="camera" size={14} color={c.textOnAccent} />
            </View>
          ) : null}
        </View>
        {big ? <View style={{ flex: 1 }} /> : who}
        <ShinyBadge badge={badge} width={sz(54)} label={rankName ?? undefined} />
      </View>
      {big ? who : null}
      {stats.length ? <Stats stats={stats} /> : null}
      {roles.length || actions ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: sp(8) }}>
          {roles.map((r) => (
            <View key={r}>
              <Pill label={r} tone="solid" />
            </View>
          ))}
          {actions}
        </View>
      ) : null}
    </View>
  );
}
/** 只有一行：傳統職業好幾個時，每秒換一個（手機設定「減少動態效果」就一次寫完）。 */
function Where({ place, titles }: { place: string; titles: readonly string[] }) {
  const still = useReducedMotion();
  const [at, setAt] = useState(0);
  const turn = titles.length > 1 && !still;
  useEffect(() => {
    if (!turn) return;
    // 規矩例外：只是換字，不問伺服器。
    const t = setInterval(() => setAt((n) => n + 1), 1600);
    return () => clearInterval(t);
  }, [turn]);
  const text = [place, turn ? titles[at % titles.length] : titles.join("、")].filter(Boolean).join("・");
  return text ? (
    <Text variant="callout" tone="muted" lines={turn ? 1 : 2}>
      {text}
    </Text>
  ) : null;
}
/** 學習數字：排成一列，字太多就一起縮小，不換行；字放得很大的人改成換行，不縮小。 */
function Stats({ stats }: Pick<ProfileProps, "stats">) {
  const { c, sp, sz, fs, big } = useTheme();
  const [room, setRoom] = useState<number | null>(null);
  const gap = sp(8);
  const pad = sp(12);
  const texts = stats.map((s) => `${s.label} ${s.value}`);
  const size = big ? fs(14) : fitLine(texts.join(""), room && room - gap * (stats.length - 1) - pad * 2 * stats.length, fs(14), 10);
  return (
    <View onLayout={(e) => setRoom(e.nativeEvent.layout.width)} style={{ flexDirection: "row", flexWrap: big ? "wrap" : "nowrap", gap }}>
      {stats.map((s, i) => (
        <View key={s.label} style={{ paddingHorizontal: pad, minHeight: sz(32), borderRadius: 999, justifyContent: "center", backgroundColor: s.strong ? c.warningSoft : c.accentSoft }}>
          <Text fixed bold lines={1} style={{ fontSize: size, color: s.strong ? c.warning : c.accentText }}>
            {texts[i]}
          </Text>
        </View>
      ))}
    </View>
  );
}
