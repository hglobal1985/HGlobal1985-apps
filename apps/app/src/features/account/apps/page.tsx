/** 我的 App（/me/apps）：寰宇有哪幾款、我用過哪幾款。同一個瀏覽器登入過就不用再登入一次。 */
import { View } from "react-native";
import { useApi } from "@kit/data";
import { useTheme } from "@kit/theme";
import { Card, EmptyState, ErrorView, Img, ListRow, MemberOnly, Pill, Screen, SkeletonRows, Text } from "@kit/ui";
import type { MyApp } from "@shared/id-api.ts";
import { agoText } from "@shared/time.ts";

export default function AppsPage() {
  return (
    <MemberOnly title="登入後可以看自己用過的 App">
      <Page />
    </MemberOnly>
  );
}
function Page() {
  const { data, fail, reload } = useApi<{ apps: MyApp[] }>("/id/me/apps");
  const apps = data?.apps;
  return (
    <Screen title="我的 App" up="/me" onRefresh={reload}>
      <Text tone="muted">同一個帳號就能用。在這支手機登入過，打開不用再登入一次。</Text>
      {!apps ? fail ? <ErrorView fail={fail} onRetry={reload} /> : <SkeletonRows count={3} /> : null}
      {apps?.length === 0 ? <EmptyState icon="apps-outline" title="目前沒有可以用的 App" /> : null}
      {apps?.length ? (
        <Card gap={0}>
          {apps.map((a, i) => (
            <Row key={a.id} app={a} line={i < apps.length - 1} />
          ))}
        </Card>
      ) : null}
    </Screen>
  );
}
function Row({ app, line }: { app: MyApp; line: boolean }) {
  const here = app.id === "learn";
  const paused = app.state === "paused";
  return (
    <ListRow
      leading={<AppIcon app={app} />}
      title={app.name}
      subtitle={paused ? (app.why ?? "現在暫停使用") : app.usedAt ? `上次用：${agoText(app.usedAt)}` : "還沒用過"}
      right={here ? <Pill tone="success" label="你在這裡" /> : paused ? <Pill tone="warning" label="暫停中" /> : undefined}
      href={here || paused ? undefined : (app.url ?? undefined)}
      line={line}
    />
  );
}
/** 沒有設定圖示的用那個網站放在手機主畫面的那一張；再沒有就寫名字的第一個字（寰宇開頭的看後面那個字才分得出來）。 */
function AppIcon({ app }: { app: MyApp }) {
  const { c, sz } = useTheme();
  const px = sz(48);
  return (
    <View style={{ width: px, height: px }}>
      <Img
        src={app.icon ?? (app.url ? `${app.url.replace(/\/$/, "")}/apple-touch-icon.png` : null)}
        w={px}
        fill
        radius={12}
        fallback={
          <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: c.accentSoft }}>
            <Text fixed bold tone="accent" style={{ fontSize: px * 0.42, lineHeight: px * 0.56 }}>
              {[...app.name.replace(/^寰宇/, "")][0] ?? "寰"}
            </Text>
          </View>
        }
      />
    </View>
  );
}
