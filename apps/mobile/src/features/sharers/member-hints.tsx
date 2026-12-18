import { useEffect, useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { api } from "@/api/client";
import { flashText } from "@/ui/flash-notice";
import { useSession } from "@/state/session";
import { useTheme } from "@/theme/theme";
import { radius, space } from "@/theme/tokens";
import { AppText } from "@/ui";
import { PersonLine } from "@/features/people/person-line";
import type { MemberHit } from "./bind-sheet";
import type { useBindFlow } from "./bind-compare";

/**
 * 分享者姓名的「會員關連詞」（杜杜龍 2026-12-06）：輸入姓名時，除了用過的名字，也列出符合的會員（本名優先、其次暱稱），
 * 每列顯示本名與暱稱（與綁定會員同一個查詢 /admin/recipe-authors；只有超級管理員），點一列＝姓名填入該會員的本名（沒有本名用暱稱）並自動綁定，不必再按「綁定會員」。本名只在這次查詢時由伺服器向會員中心讀，不存。
 */
export function SharerMemberHints({ q, active, onPick, onLinked, bind }: { q: string; active: boolean; /** 綁定流程（useBindFlow().bind；比對面板由外層放）。 */ bind: ReturnType<typeof useBindFlow>["bind"]; onPick: (name: string, m: MemberHit) => void; /** 綁定完成後（例如再去讀這位會員的獎銜、職稱）。 */ onLinked?: (name: string) => void }) {
  const { member } = useSession();
  const { c } = useTheme();
  const isSuper = !!member?.titles.includes("超級管理員");
  const [hits, setHits] = useState<MemberHit[]>([]);
  const seq = useRef(0);
  const t = q.trim();
  useEffect(() => {
    if (!isSuper || !active || !t) return void setHits([]);
    const id = ++seq.current;
    const timer = setTimeout(() => {
      api<{ members: MemberHit[] }>("GET", `/admin/recipe-authors?q=${encodeURIComponent(t)}`)
        .then((r) => id === seq.current && setHits(r.members.slice(0, 8)))
        .catch(() => id === seq.current && setHits([]));
    }, 300);
    return () => clearTimeout(timer);
  }, [t, active, isSuper]);
  // 點選＝姓名填入並「自動綁定」這位會員（杜杜龍 2026-12-06：不要再按一次綁定會員）。
  const choose = async (m: MemberHit) => {
    const name = m.legalName || m.name;
    onPick(name, m);
    try {
      // 綁定前比對兩邊資料（杜杜龍 2026-12-10）：有差異就打開比對面板逐欄選；沒差異直接綁定（照舊不再多問）。
      if (!(await bind(name, m, null))) return;
      flashText(`已綁定「${name}」→「${m.name}」`);
      onLinked?.(name);
    } catch (e) {
      flashText((e as Error).message);
    }
  };
  if (!isSuper || !active || !hits.length) return null;
  return (
    <View style={[styles.list, { borderColor: c.border, backgroundColor: c.surface }]} accessibilityRole="list">
      <AppText variant="caption" tone="muted" style={{ paddingHorizontal: space.md, paddingTop: space.xs }}>
        符合的會員
      </AppText>
      <ScrollView style={{ maxHeight: 264 }} nestedScrollEnabled keyboardShouldPersistTaps="handled">
        {hits.map((m, i) => (
          <Pressable key={m.sub} accessibilityRole="button" accessibilityLabel={`選用會員 ${m.legalName || m.name}`} onPress={() => void choose(m)} style={[styles.row, i > 0 && { borderTopColor: c.border, borderTopWidth: StyleSheet.hairlineWidth }]}>
            <PersonLine memberSub={m.sub} name={m.name} legalName={m.legalName} avatarUrl={m.avatar} center={m.center} size={36} />
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  list: { borderWidth: 1, borderRadius: radius.md, overflow: "hidden" },
  row: { flexDirection: "row", minHeight: 56, paddingHorizontal: space.md, paddingVertical: space.xs, justifyContent: "center" },
});
