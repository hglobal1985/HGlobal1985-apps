import { router, useFocusEffect } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { SuggestField } from "@/features/admin/suggest-input";
import { openExternal } from "@/features/locker/locker-util";
import { useTheme } from "@/theme/theme";
import { minTouch, radius, space } from "@/theme/tokens";
import { AppText, Card, Icon, ListRow, Section } from "@/ui";
import { SETTINGS_SECTIONS, recentItems, searchSettings, tabEntries, touchRecent, type SettingsGroup, type SettingsItem } from "./menu";

/**
 * 設定頁的管理功能區（杜杜龍 2026-12-08 選定款 5）：最上面「找功能」搜尋框 → 「常用」（自動記住最近用過的 4 個）→ 「全部功能」分組清單。
 * 一組有兩個以上功能＝一列（副標列出裡面的功能），點進去到第一個功能，頁面上方有同組分頁可切換（SettingsGroupTabs）；只有一個功能的組就直接顯示那個功能。
 * groups＝這個人看得到的功能（visibleGroups）；資料全部來自功能總表 menu.ts，這裡不寫任何功能名稱。
 */
export function SettingsMenu({ groups }: { groups: SettingsGroup[] }) {
  const { c } = useTheme();
  const [q, setQ] = useState("");
  // 每次回到設定頁重新讀「常用」（剛用過的功能會排到最前面）。
  const [tick, setTick] = useState(0);
  useFocusEffect(useCallback(() => setTick((n) => n + 1), []));
  const recent = useMemo(() => recentItems(groups), [groups, tick]); // eslint-disable-line react-hooks/exhaustive-deps
  const hits = useMemo(() => searchSettings(groups, q), [groups, q]);
  const open = (it: SettingsItem) => {
    if (!it.url) return router.push(it.path as never);
    // 別的網站的頁面：沒有「同組分頁」幫忙記，自己記進常用
    touchRecent(it.path);
    setTick((n) => n + 1);
    openExternal(it.url);
  };
  const total = groups.reduce((n, g) => n + g.items.length, 0);
  if (!total) return null;
  const searching = !!q.trim();
  return (
    <>
      {/* 功能少（例如只有報名審核的審核員）就不必搜尋與常用，直接列出來。 */}
      {total > 6 ? (
        <View>
          <View pointerEvents="none" style={styles.searchIcon}>
            <Icon name="search" size={20} color={c.textMuted} />
          </View>
          <SuggestField value={q} onChange={setQ} onFocusChange={() => undefined} accessibilityLabel="找功能" placeholder="找功能，例如：縮圖、審核" inputStyle={{ paddingLeft: 42, paddingRight: 44, borderColor: c.accent, borderWidth: 2 }} />
          {searching ? (
            <Pressable accessibilityRole="button" accessibilityLabel="清除搜尋文字" hitSlop={8} onPress={() => setQ("")} style={styles.clear}>
              <Icon name="close-circle" size={22} color={c.textMuted} />
            </Pressable>
          ) : null}
        </View>
      ) : null}
      {searching ? (
        <Section title={hits.length ? `找到 ${hits.length} 個功能` : "找不到符合的功能"}>
          {hits.length ? (
            <Card style={{ paddingVertical: 0 }}>
              {hits.map(({ group, item }) => (
                <ListRow key={item.path} icon={item.icon} title={item.title} subtitle={group.items.length > 1 ? `${group.title} › ${item.short}` : item.subtitle} onPress={() => open(item)} />
              ))}
            </Card>
          ) : (
            <AppText tone="muted">換個說法試試，例如「縮圖」「審核」「徽章」。</AppText>
          )}
        </Section>
      ) : (
        <>
          {total > 6 && recent.length ? (
            <Section title="常用">
              <View style={styles.favs}>
                {recent.map((it) => (
                  <Pressable key={it.path} accessibilityRole="button" accessibilityLabel={`常用：${it.title}`} onPress={() => open(it)} style={({ pressed }) => [styles.fav, { backgroundColor: c.surface, borderColor: c.border, opacity: pressed ? 0.7 : 1 }]}>
                    <Icon name={it.icon} size={24} color={c.accent} />
                    <AppText variant="caption" numberOfLines={1} style={{ fontWeight: "700", color: c.text }}>
                      {it.short}
                    </AppText>
                  </Pressable>
                ))}
                {/* 不滿 4 個時補空位，格子大小才不會忽大忽小 */}
                {Array.from({ length: Math.max(0, 4 - recent.length) }, (_, i) => (
                  <View key={`pad${i}`} style={styles.pad} />
                ))}
              </View>
            </Section>
          ) : null}
          {/* 功能多的人（超級管理員）：照六大類分區，每一類一張卡（杜杜龍 2026-12-17）；功能少的人維持一張「管理」。 */}
          {(total > 6 ? SETTINGS_SECTIONS.map((s) => ({ title: s.title, list: groups.filter((g) => g.section === s.key) })).filter((s) => s.list.length) : [{ title: "管理", list: groups }]).map((sec) => (
            <Section key={sec.title} title={sec.title}>
              <Card style={{ paddingVertical: 0 }}>
                {sec.list.map((g) =>
                g.items.length > 1 ? (
                    <ListRow key={g.key} icon={g.icon} title={g.title} subtitle={tabEntries(g.items).map((e) => e.short).join("・")} onPress={() => open(g.items[0]!)} />
                  ) : (
                    <ListRow key={g.key} icon={g.items[0]!.icon} title={g.items[0]!.title} subtitle={g.items[0]!.subtitle} onPress={() => open(g.items[0]!)} />
                  ),
                )}
              </Card>
            </Section>
          ))}
        </>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  searchIcon: { position: "absolute", left: space.md, top: 0, bottom: 0, justifyContent: "center", zIndex: 1 },
  clear: { position: "absolute", right: 4, top: 0, bottom: 0, width: minTouch, alignItems: "center", justifyContent: "center" },
  favs: { flexDirection: "row", gap: space.sm },
  fav: { flex: 1, minHeight: 76, borderWidth: 1, borderRadius: radius.md, alignItems: "center", justifyContent: "center", gap: 6, paddingHorizontal: 4 },
  pad: { flex: 1 },
});
