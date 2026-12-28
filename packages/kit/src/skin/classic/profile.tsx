/**
 * 個人資訊卡：做成一張會員卡（杜杜龍 2026-12-28 選的第三款）：佈景主色的深底、金色的框，頭像＋年資泡泡、名字、獎銜、放大又會閃光的獎章，
 * 背景是一張風景（back）：和那一款首頁最上面的圖同一個系列，但是另外畫一張（杜杜龍 2026-12-28）。圖要靠右下，左邊、上面留給字；沒給就是校園的山坡和小樹，用那一款自己的底色。
 * 最下面是「通行證」「我的個人頁」。卡片下面一條學習數字，每個人的個人頁都有。
 */
import { useEffect, useState, type ReactNode } from "react";
import { View } from "react-native";
import { useReducedMotion } from "../../theme/reduced.ts";
import { useTheme } from "../../theme/theme.tsx";
import { through } from "../../theme/through.ts";
import { Avatar } from "../../ui/avatar.tsx";
import { fitLine } from "../../ui/fit-line.ts";
import { Icon } from "../../ui/icon";
import { Press } from "../../ui/press";
import { ShinyBadge } from "../../ui/shiny-badge";
import { Text } from "../../ui/text.tsx";
import { CAMPUS } from "../bits.ts";
import { Pic } from "../pic";
import type { ProfileProps } from "../types.ts";

const FACE = 88;
const BADGE = 82;
/** 名字最大、最小用多大的字；放不下先縮小，還是放不下才換行，不出現「…」。 */
const NAME = [27, 18] as const;
const RANK = [18, 14] as const;
/** 主色由左上往右下慢慢變深。 */
const SHADE = { backgroundImage: "linear-gradient(135deg, rgba(0,0,0,0), rgba(0,0,0,.28) 55%, rgba(0,0,0,.5))" } as object;

export default function Profile(p: ProfileProps) {
  return <ProfileView {...p} />;
}
/** 背景那張風景多高（從卡片最下面算起，字放大跟著放大）；最下面 50 是給按鈕疊在上面的地面，別人的個人頁沒有按鈕就往下收起來。 */
const SCENE_H = 200;
const GROUND = 50;
/** 別款佈景的裝飾：back 背景、top 卡片最上面一條、face 掛在頭像左上角的東西（按不到，不擋頭像）。 */
export function ProfileView({ top, face, back, name, avatar, rankName, badge, place, titles, years, stats, roles, camera, onAvatar, onName, buttons }: ProfileProps & { top?: ReactNode; face?: ReactNode; back?: ReactNode }) {
  const { c, sp, sz, fs, big } = useTheme();
  const [room, setRoom] = useState<number | null>(null);
  const dot = sz(28);
  const white = c.textOnAccent;
  const words = (
    <View style={{ gap: 2 }}>
      <Text fixed bold style={{ fontSize: fitLine(name, room, fs(NAME[0]), fs(NAME[1])), color: white }}>
        {name}
      </Text>
      {rankName ? (
        <Text fixed bold style={{ fontSize: fitLine(rankName, room, fs(RANK[0]), fs(RANK[1])), color: c.gold }}>
          {rankName}
        </Text>
      ) : null}
    </View>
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
      <View style={[{ gap: sp(10), padding: sp(16), borderRadius: 22, borderWidth: 1.5, borderColor: c.gold, backgroundColor: c.navBar, overflow: "hidden" }, SHADE]}>
        <View aria-hidden style={[{ position: "absolute", left: 0, right: 0, bottom: buttons?.length ? 0 : -sz(GROUND), height: sz(SCENE_H) }, through]}>{back ?? <Pic svg={CAMPUS} w="100%" h="100%" style={{ color: c.gold }} />}</View>
        {top ? <View style={[{ position: "absolute", top: 0, left: 0, right: 0 }, through]}>{top}</View> : null}
        <View style={{ flexDirection: "row", alignItems: "center", gap: sp(12), paddingTop: top ? 6 : 0 }}>
          <View>
            <Avatar name={name} src={avatar} size={FACE} onPress={onAvatar} />
            {face}
            {years !== null ? (
              <View aria-label={`加入滿 ${years} 年`} role="img" style={{ position: "absolute", right: -4, bottom: -4, minWidth: dot, height: dot, borderRadius: dot, borderWidth: 2, borderColor: c.navBar, paddingHorizontal: 4, backgroundColor: c.gold, alignItems: "center", justifyContent: "center", pointerEvents: "none" }}>
                <Text variant="caption" bold style={{ color: c.goldText }}>
                  {years}
                </Text>
              </View>
            ) : null}
            {camera ? (
              <View style={{ position: "absolute", left: -4, bottom: -4, width: dot, height: dot, borderRadius: dot, borderWidth: 2, borderColor: c.navBar, backgroundColor: c.gold, alignItems: "center", justifyContent: "center", pointerEvents: "none" }}>
                <Icon name="camera" size={15} color={c.goldText} />
              </View>
            ) : null}
          </View>
          {big ? <View style={{ flex: 1 }} /> : who}
          <ShinyBadge badge={badge} width={sz(BADGE)} label={rankName ?? undefined} />
        </View>
        {big ? who : null}
        <View style={{ gap: 2, paddingBottom: buttons?.length ? 0 : sz(36) }}>
          <Where place={place} titles={titles} />
          {roles.length ? (
            <Text variant="callout" style={{ color: white, opacity: 0.85 }}>
              {roles.join("・")}
            </Text>
          ) : null}
        </View>
        {buttons?.length ? (
          <View style={{ flexDirection: big ? "column" : "row", gap: sp(10), paddingTop: sp(20) }}>
            {buttons.map((b) => (
              <Press key={b.label} href={b.href} label={b.label} style={{ flex: big ? undefined : 1, minHeight: sz(48), flexDirection: "row", alignItems: "center", justifyContent: "center", gap: sp(7), borderRadius: 14, borderWidth: 1.5, borderColor: c.gold, backgroundColor: b.main ? c.gold : c.navBar }}>
                <Icon name={b.icon} size={21} color={b.main ? c.goldText : white} />
                <Text bold style={{ color: b.main ? c.goldText : white }}>
                  {b.label}
                </Text>
              </Press>
            ))}
          </View>
        ) : null}
      </View>
      {stats.length ? <Stats stats={stats} /> : null}
    </View>
  );
}
/** 只有一行：傳統職業好幾個時，每秒換一個（手機設定「減少動態效果」就一次寫完）。 */
function Where({ place, titles }: { place: string; titles: readonly string[] }) {
  const { c } = useTheme();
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
    <Text style={{ color: c.textOnAccent }} lines={turn ? 1 : 2}>
      {text}
    </Text>
  ) : null;
}
/** 數字：一格一格排成一列，中間一條細線；字放得很大的人改成兩格一列。 */
function Stats({ stats }: Pick<ProfileProps, "stats">) {
  const { c, sp, big } = useTheme();
  return (
    <View style={{ flexDirection: "row", flexWrap: big ? "wrap" : "nowrap", borderRadius: 18, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface, paddingVertical: sp(10) }}>
      {stats.map((s, i) => (
        <Press key={s.label} onPress={s.onPress} disabled={!s.onPress} label={`${s.label} ${s.value} ${s.unit}`} style={{ flex: big ? undefined : 1, width: big ? "50%" : undefined, minWidth: 0, minHeight: 44, alignItems: "center", justifyContent: "center", borderLeftWidth: i && !big ? 1 : 0, borderColor: c.border }}>
          <Text bold lines={1}>
            <Text variant="title" bold>
              {s.value}
            </Text>
            <Text variant="caption" bold>{` ${s.unit}`}</Text>
          </Text>
          <Text variant="caption" tone="muted" lines={1}>
            {s.label}
          </Text>
        </Press>
      ))}
    </View>
  );
}
