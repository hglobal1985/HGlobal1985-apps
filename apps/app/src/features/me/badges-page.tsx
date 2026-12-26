/** 獎章樣式（/me/settings/badges）：每一套一整列，按一下就換好，可以復原。只換自己看到的，看誰都是這一套。 */
import { View } from "react-native";
import { api, errorText, useApi } from "@kit/data";
import { useSession } from "@kit/session";
import { useTheme } from "@kit/theme";
import { badgeLook, ErrorView, flashText, Icon, LoginPrompt, Pill, Press, RankBadge, Screen, setBadgeLook, Skeleton, Text } from "@kit/ui";
import type { ProfileView, Saved } from "@shared/id-api.ts";
import type { BadgeLook, BadgeLooks } from "@shared/walk/me.ts";
import { took } from "@/features/account/data.ts";

/** 還沒有獎銜的人，用鑽石給他看樣子。 */
const SAMPLE = "Diamond";
export default function BadgesPage() {
  const { state, viewer } = useSession();
  const { data, fail, reload } = useApi<BadgeLooks>(viewer ? "/id/me/looks" : null, { fresh: 600 });
  const mine = badgeLook.use();
  const looks = data?.looks ?? [];
  const now = mine?.id ?? looks.find((x) => x.main)?.id;
  const rank = viewer?.rank && looks.some((x) => x.badges[viewer.rank!]) ? viewer.rank : null;
  const pick = async (x: BadgeLook) => {
    if (x.id === now) return;
    const old = badgeLook.get();
    // 先換給他看，再存：不用等。
    setBadgeLook(x.main ? null : { id: x.id, badges: x.badges });
    try {
      await took(await api<Saved & { profile: ProfileView }>("POST", "/id/me/badge", { set: x.main ? null : x.id }), "換好了");
    } catch (e) {
      setBadgeLook(old);
      flashText(errorText(e), "bad");
    }
  };
  return (
    <Screen title="獎章樣式" up="/me/settings" onRefresh={reload}>
      {state === "guest" ? (
        <LoginPrompt title="登入後就能挑獎章樣式" body="沒有登入的人看到的，一律是預設的那一套。" />
      ) : (
        <>
          <Text tone="muted">{`只有你自己看得到。換了以後，你看到的每個人都是這一套。${viewer && !rank ? "你還沒有獎銜，下面先用鑽石當例子。" : ""}`}</Text>
          {fail && !data ? <ErrorView fail={fail} onRetry={reload} /> : !data ? [0, 1, 2].map((i) => <Skeleton key={i} height={124} radius={16} />) : looks.map((x) => <LookRow key={x.id} look={x} rank={rank ?? SAMPLE} on={x.id === now} onPick={() => void pick(x)} />)}
        </>
      )}
    </Screen>
  );
}
function LookRow({ look, rank, on, onPick }: { look: BadgeLook; rank: string; on: boolean; onPick: () => void }) {
  const { c, sz, sp } = useTheme();
  return (
    <Press squeeze="row" role="radio" aria-checked={on} label={`${look.name}${look.main ? "，預設" : ""}${on ? "，使用中" : ""}`} onPress={onPick} style={{ flexDirection: "row", alignItems: "center", gap: sp(14), minHeight: sz(124), padding: sp(14), borderRadius: 16, borderWidth: 2, borderColor: on ? c.accent : c.border, backgroundColor: on ? c.accentSoft : c.surface }}>
      <View style={{ width: sz(96), alignItems: "center" }}>
        <RankBadge as="given" badge={look.badges[rank]} width={sz(96)} />
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 6 }}>
        <Text variant="headline">{look.name}</Text>
        {look.main ? (
          <View style={{ flexDirection: "row" }}>
            <Pill label="預設" />
          </View>
        ) : null}
      </View>
      {on ? <Icon name="checkmark-circle" size={28} color={c.accentText} /> : null}
    </Press>
  );
}
