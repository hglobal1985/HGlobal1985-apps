import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text } from "react-native";
import { api, type Couple, type CouplesPage } from "@/api/client";
import { confirmDanger } from "@/features/confirm";
import { useTheme } from "@/theme/theme";
import { space } from "@/theme/tokens";
import { Icon } from "@/ui";
import { flashText } from "@/ui/flash-notice";

/** 找這個人所在的那一對夫妻：會員用會員編號比對，上台者（未註冊）用名字比對。 */
export function findCouple(items: Couple[], who: { name: string; memberId?: string | null }): { couple: Couple; partner: string } | null {
  const nm = who.name.trim();
  for (const c of items) {
    for (const [me, other] of [[c.a, c.b], [c.b, c.a]] as const) {
      const hit = who.memberId ? me.memberId === who.memberId : !me.memberId && me.name.trim() === nm;
      if (hit) return { couple: c, partner: other.short || other.name };
    }
  }
  return null;
}

/**
 * 夫妻綁定標籤（杜杜龍 2026-12-11）：會員資料／上台者預設資料面板最上面，身分膠囊旁邊。
 * 這個人已經綁定夫妻就顯示「與 ○○ 綁定夫妻」，點一下（輸入 ok 確認）就解除；沒綁定就不顯示。
 * 夫妻名單只存在中央，這裡每次打開面板都向中央查（只有超級管理員會看到這個標籤）。
 */
export function CoupleTag({ name, memberId }: { name: string; memberId?: string | null }) {
  const { c } = useTheme();
  const [hit, setHit] = useState<{ couple: Couple; partner: string } | null>(null);
  useEffect(() => {
    let alive = true;
    if (!name.trim()) return;
    api<CouplesPage>("GET", `/assist/couples?q=${encodeURIComponent(name.trim().slice(0, 50))}`)
      .then((r) => alive && setHit(findCouple(r.items, { name, memberId })))
      .catch(() => {}); // 查不到就不顯示標籤，不影響編輯資料
    return () => {
      alive = false;
    };
  }, [name, memberId]);
  if (!hit) return null;
  const unbind = async () => {
    if (!(await confirmDanger("解除這一對夫妻？", `「${hit.couple.label}」解除後，上手白金／上手鑽石填這一對的地方會改回只顯示當初填的名字。要解除請輸入 ok。`, "解除"))) return;
    try {
      const r = await api<{ ok: true; unbound: boolean }>("DELETE", `/assist/couples/${encodeURIComponent(hit.couple.id)}`);
      setHit(null);
      flashText(r.unbound ? "已解除，相關會員資料已改回單人名字" : "已解除夫妻綁定");
    } catch (e) {
      flashText((e as Error).message);
    }
  };
  return (
    <Pressable onPress={() => void unbind()} accessibilityRole="button" accessibilityLabel={`與 ${hit.partner} 綁定夫妻，點一下解除`} style={[styles.tag, { borderColor: c.accentText }]}>
      <Icon name="heart-outline" size={18} color={c.accentText} />
      <Text style={{ fontSize: 13, fontWeight: "800", color: c.accentText, flexShrink: 1 }} numberOfLines={1}>
        與 {hit.partner} 綁定夫妻
      </Text>
      <Icon name="close-circle" size={18} color={c.danger} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  tag: { flexDirection: "row", alignItems: "center", gap: 4, borderWidth: 1, borderRadius: 999, paddingHorizontal: 10, minHeight: 36, maxWidth: "100%", marginBottom: space.sm },
});
