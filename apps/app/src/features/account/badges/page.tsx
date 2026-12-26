/** 獎章樣式：同一個獎銜有好幾版的圖，挑自己喜歡的。只有自己看得到，別人看到的一律是預設的。 */
import { useState } from "react";
import { View } from "react-native";
import { errorText, useApi } from "@kit/data";
import { useSession } from "@kit/session";
import { useTheme } from "@kit/theme";
import { ErrorView, flashText, Icon, MemberOnly, Press, RankBadge, Screen, SkeletonRows, Text } from "@kit/ui";
import type { BadgeSet } from "@shared/id-api.ts";
import { saveMine, useProfile } from "../data.ts";
import { BADGE_SETS } from "./sets.ts";

export default function BadgesPage() {
  return (
    <MemberOnly title="登入後可以挑獎章樣式">
      <Load />
    </MemberOnly>
  );
}
function Load() {
  const { data, fail, reload } = useApi<{ sets: BadgeSet[] }>(BADGE_SETS, { fresh: 3600 });
  const { profile } = useProfile();
  return (
    <Screen title="獎章樣式" up="/me/settings">
      <Text tone="muted">挑你喜歡的，你看到的每一個獎章都會換成這一版。只有你自己看得到，別人看到的不會變。</Text>
      {data && profile ? <Sets sets={data.sets} now={profile.badgeSet} rank={profile.fields.rank?.value as string | null} /> : fail ? <ErrorView fail={fail} onRetry={reload} /> : <SkeletonRows count={3} />}
    </Screen>
  );
}
/** 還沒有獎銜的人，用鑽石當例子。 */
const SAMPLE = "Diamond";
function Sets({ sets, now, rank }: { sets: BadgeSet[]; now: string | null; rank: string | null }) {
  const { c, sz, sp } = useTheme();
  const { viewAs } = useSession();
  const [picked, setPicked] = useState<string | null>(null);
  const main = sets.find((s) => s.main)?.id ?? null;
  const on = picked ?? now ?? main;
  const own = !!rank && sets.some((s) => s.badges[rank]);
  const choose = async (s: BadgeSet) => {
    if (s.id === on || picked) return;
    setPicked(s.id);
    try {
      await saveMine("me/badge", { set: s.main ? null : s.id }, `換成${s.name}了`);
    } catch (e) {
      flashText(errorText(e), "bad");
    }
    setPicked(null);
  };
  return (
    <>
      <View role="radiogroup" style={{ flexDirection: "row", flexWrap: "wrap", gap: sp(10) }}>
        {sets.map((s) => (
          <Press
            key={s.id} role="radio" aria-checked={s.id === on} label={s.name} disabled={!!viewAs} onPress={() => void choose(s)}
            style={{ flexGrow: 1, flexBasis: "30%", maxWidth: sz(180), minHeight: sz(190), alignItems: "center", justifyContent: "space-between", gap: sp(8), padding: sp(10), borderRadius: 18, borderWidth: 2, borderColor: s.id === on ? c.accent : c.border, backgroundColor: s.id === on ? c.accentSoft : c.surface }}
          >
            <View style={{ flex: 1, justifyContent: "center" }}>
              <RankBadge badge={s.badges[own ? rank! : SAMPLE]} width={96} asIs />
            </View>
            <Text variant="callout" bold center lines={2}>
              {s.name}
            </Text>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 4, minHeight: sz(24) }}>
              {s.id === on ? (
                <>
                  <Icon name="checkmark-circle" size={18} color={c.accentText} />
                  <Text variant="caption" bold tone="accent">
                    使用中
                  </Text>
                </>
              ) : null}
            </View>
          </Press>
        ))}
      </View>
      {own ? null : (
        <Text variant="callout" tone="muted">
          你還沒有獎銜，這裡先用鑽石當例子。
        </Text>
      )}
    </>
  );
}
