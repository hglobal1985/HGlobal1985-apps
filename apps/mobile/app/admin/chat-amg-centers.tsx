import { useState } from "react";
import { Pressable, View } from "react-native";
import { api } from "@/api/client";
import { canUseSuperPage } from "@/features/perm/access";
import { useApi, useSession } from "@/state/session";
import { useTheme } from "@/theme/theme";
import { space } from "@/theme/tokens";
import { AppText, Button, Card, EmptyState, ErrorView, Icon, LoadingView, Screen } from "@/ui";
import { BottomSheet, SheetScroll } from "@/ui/bottom-sheet";
import { SheetRow } from "@/ui/sheet-row";
import { flashText } from "@/ui/flash-notice";

type Data = { centers: string[]; all: string[]; isDefault: boolean };

/**
 * 聊天：會後會優先的中心（杜杜龍 2026-12-18）：名單裡這些中心的會員打開聊天，第三顆膠囊一開始就是「會後會」
 * （同一個會後會小組白金領導人的人），再按一下切回「中心」。預設台中、高雄、民權；可以新增、刪除，按了就生效。
 * 中心只能從會員中心的中心清單裡選（不另外建）。後端 core/chat-amg-centers.ts。
 */
export default function ChatAmgCentersScreen() {
  const { c } = useTheme();
  const { member } = useSession();
  const ok = canUseSuperPage(member, "admin/chat-amg-centers");
  const { data, error, reload } = useApi<Data>(ok ? "/admin/chat-amg-centers" : null);
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!ok) return <Screen><EmptyState icon="lock-closed-outline" title="只有杜杜龍可以設定" /></Screen>;
  if (!data) return <Screen>{error ? <ErrorView message={error} onRetry={reload} /> : <LoadingView />}</Screen>;
  const save = async (list: string[], msg: string) => {
    setBusy(true);
    try {
      await api("PUT", "/admin/chat-amg-centers", { centers: list });
      flashText(msg);
      reload();
    } catch (e) {
      flashText((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const rest = data.all.filter((x) => !data.centers.includes(x));
  return (
    <Screen>
      <Card>
        <AppText variant="headline">會後會優先的中心（{data.centers.length}）</AppText>
        {data.centers.length ? (
          data.centers.map((name) => (
            <View key={name} style={{ flexDirection: "row", alignItems: "center", gap: space.md, minHeight: 52, borderBottomWidth: 1, borderBottomColor: c.border }}>
              <Icon name="business-outline" size={22} color={c.textMuted} />
              <AppText style={{ flex: 1, fontSize: 17 }} numberOfLines={1}>{name}</AppText>
              <Pressable accessibilityRole="button" accessibilityLabel={`把${name}移出名單`} disabled={busy} onPress={() => void save(data.centers.filter((x) => x !== name), `已移除${name}`)} hitSlop={8} style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}>
                <Icon name="trash-outline" size={22} color={c.danger} />
              </Pressable>
            </View>
          ))
        ) : (
          <AppText tone="muted">目前沒有中心：所有會員的膠囊一開始都是「中心」。</AppText>
        )}
        <Button label="新增中心" icon="add" disabled={busy || !rest.length} onPress={() => setAdding(true)} fullWidth />
      </Card>
      <Card>
        <AppText style={{ fontWeight: "700" }}>說明</AppText>
        <AppText tone="muted">・聊天頁第三顆膠囊「中心」，在原地再按一下會變成「會後會」，再按一下切回「中心」。</AppText>
        <AppText tone="muted">・「會後會」＝和你填同一位「會後會小組白金領導人」的會員，加上那位領導人；資料即時讀會員中心，不另外存。</AppText>
        <AppText tone="muted">・名單裡這些中心的會員，膠囊一開始就是「會後會」。</AppText>
        {data.isDefault ? <AppText tone="muted">・目前用的是預設名單（台中、高雄、民權），改過一次之後就照你設定的。</AppText> : null}
      </Card>
      {adding ? (
        <BottomSheet onClose={() => setAdding(false)}>
          <SheetScroll>
            {rest.map((name) => (
              <SheetRow key={name} title={name} chevron={false} leading={<Icon name="add-circle-outline" size={22} color={c.accent} />} onPress={() => (setAdding(false), void save([...data.centers, name], `已加入${name}`))} />
            ))}
          </SheetScroll>
        </BottomSheet>
      ) : null}
    </Screen>
  );
}
