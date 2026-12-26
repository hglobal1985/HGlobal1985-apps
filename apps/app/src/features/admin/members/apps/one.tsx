/** 一款 App（/admin/apps/<代號>）：接好了沒有、登記的資料、串接說明、鑰匙、通知、這七天的錯誤，和開著、暫停、停用。 */
import { useState } from "react";
import { View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { useApi } from "@kit/data";
import { useTheme } from "@kit/theme";
import { Button, Card, CardGrid, copyText, ErrorView, FormBlock, lazyPart, ListRow, Pill, SkeletonRows, Text } from "@kit/ui";
import type { AppView } from "@shared/id-api.ts";
import { agoText } from "@shared/time.ts";
import { useAdminParams } from "../../pages";
import { AdminScreen } from "../../screen.tsx";
import { Cols } from "../../setting/cols.tsx";
import { CheckCard } from "./check-card.tsx";
import type { Part } from "./edit-sheet.tsx";
import { ErrorCard } from "./error-card.tsx";
import { AppIcon, APPS_LIST, type AppsView } from "./index.tsx";
import { KeyCard } from "./key-card.tsx";
import { APPS, guideText, guideUrl, KIND, pickedText, STATE } from "./say.ts";
import { StateCard } from "./state-card.tsx";

const Edit = lazyPart(() => import("./edit-sheet.tsx"));

export default function AppOne() {
  const { app: id = "" } = useAdminParams<{ app: string }>();
  const { data, fail, loading, reload } = useApi<AppsView>(APPS_LIST);
  const a = data?.apps.find((x) => x.id === id);
  return (
    <AdminScreen title={a?.name ?? "App"} up={APPS} onRefresh={reload}>
      {data && a ? <One a={a} d={data} /> : loading ? <SkeletonRows /> : data ? <ErrorView message="找不到這款 App，可能已經刪除登記了" /> : <ErrorView fail={fail!} onRetry={reload} />}
    </AdminScreen>
  );
}
function One({ a, d }: { a: AppView; d: AppsView }) {
  const { sp } = useTheme();
  const { fresh } = useLocalSearchParams<{ fresh?: string }>();
  const [edit, setEdit] = useState<Part | null>(null);
  const login = a.kind === "login";
  const row = (part: Part, title: string, now: string, line = true) => <ListRow key={part} dense title={title} subtitle={now || "還沒填"} titleLines={1} onPress={() => setEdit(part)} line={line} />;
  const left = (
    <>
      <Card gap={14}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: sp(12) }}>
          <AppIcon a={a} size={60} />
          <View style={{ flex: 1, minWidth: 0, gap: sp(4) }}>
            <Text variant="headline">{a.name}</Text>
            <Text variant="caption" tone="muted">
              {KIND[a.kind].label}・代號 {a.id}
            </Text>
          </View>
          <Pill tone={STATE[a.state].tone} label={STATE[a.state].label} />
        </View>
        {a.state !== "on" && a.why ? <Text tone="warning">原因：{a.why}</Text> : null}
        <CardGrid min={104} max={3} gap={8}>
          <Fact n={String(a.members)} label="位會員用過" />
          <Fact n={a.lastAt ? agoText(a.lastAt) : "還沒有"} label="最近一次" />
          {a.kind === "outside" ? <Fact n={`${a.today}／${a.dayLimit}`} label="今天查了幾位" /> : <Fact n={a.minVersion === "0.0.0" ? "不限" : a.minVersion} label="最低版本" />}
        </CardGrid>
        {a.url ? <Button fullWidth size="small" variant="secondary" icon="open-outline" label="打開這個網站" href={a.url} /> : null}
      </Card>
      <CheckCard id={a.id} auto={fresh === "1"} />
      <FormBlock title="登記的資料" hint="點一列就可以改，改了馬上生效。">
        <View>
          {row("base", "名稱、網址、圖示", [a.name, a.url].filter(Boolean).join("・"))}
          {row("login", login ? "登入、登出後轉回的網址" : "登入後轉回的網址", login ? (a.returns.join("、") || "") : [a.callback, ...a.returns].filter(Boolean).join("、"), !login)}
          {login ? null : row("data", "可以查哪些會員資料", pickedText(a.fields, d.choices))}
          {login ? null : row("old", "舊接法的權限和寄信用途", a.scopes ? `${a.scopes.length} 種權限、${a.purposes.length} 種用途` : "全部權限（還沒有收緊）")}
          {login ? null : row("phone", "手機 App：最低版本、上架編號", [a.minVersion === "0.0.0" ? "不限版本" : `${a.minVersion} 以上`, a.ios, a.android].filter(Boolean).join("・"), false)}
        </View>
      </FormBlock>
    </>
  );
  const right = (
    <>
      <FormBlock title="串接說明" hint="給開發這款 App 的人（或 AI）看：照上面登記的資料自動寫好，網址公開，裡面沒有鑰匙。">
        <Button fullWidth icon="copy-outline" label="複製，貼給開發的 AI" onPress={() => void copyText(guideText(a), "複製好了，貼給開發的 AI")} />
        <Button fullWidth variant="secondary" size="small" icon="open-outline" label="看說明" href={guideUrl(a.id)} />
      </FormBlock>
      <KeyCard a={a} />
      {login ? null : (
        <FormBlock title="會員資料改了，通知這款 App" hint="舊接法才要填。新接法的 App 每分鐘自己來拿，這裡不用管。">
          <ListRow
            dense title={a.hook.url ? (a.hook.on ? "有在通知" : "通知關著") : "沒有填網址"} subtitle={a.hook.url ?? undefined} titleLines={1}
            note={[a.hook.lastAt ? `最近送到 ${agoText(a.hook.lastAt)}` : "", a.hook.waiting ? `等著送 ${a.hook.waiting} 則` : "", a.hook.failed ? `送不出去 ${a.hook.failed} 則` : ""].filter(Boolean).join("・") || undefined}
            onPress={() => setEdit("hook")}
          />
        </FormBlock>
      )}
      {login ? null : <ErrorCard id={a.id} />}
      <StateCard a={a} />
    </>
  );
  return (
    <>
      <Cols left={left} right={right} />
      {edit ? <Edit a={a} part={edit} choices={d.choices} scopes={d.scopes} purposes={d.purposes} onClose={() => setEdit(null)} /> : null}
    </>
  );
}
function Fact({ n, label }: { n: string; label: string }) {
  const { c, sp } = useTheme();
  return (
    <View style={{ backgroundColor: c.surfaceMuted, borderRadius: 12, padding: sp(10), gap: 2 }}>
      <Text bold lines={1}>
        {n}
      </Text>
      <Text variant="caption" tone="muted">
        {label}
      </Text>
    </View>
  );
}
