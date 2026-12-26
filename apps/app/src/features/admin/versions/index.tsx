/** 換回上一版：新版有問題時按一下，全部的人就回到上一版；資料不會不見。預覽版的入口也在這裡。 */
import { useState } from "react";
import { View } from "react-native";
import { api, errorText, useApi } from "@kit/data";
import { goAway } from "@kit/session/old";
import { useTheme } from "@kit/theme";
import { Button, Card, EmptyState, ErrorView, flashText, Icon, Pill, Section, SkeletonRows, Text, undoBar, type UndoInfo } from "@kit/ui";
import type { Release, VersionsPage } from "@shared/ops.ts";
import { agoText, whenText } from "@shared/time.ts";
import { AdminScreen } from "../screen.tsx";

const PATH = "/admin/versions";
export default function Versions() {
  const { sp } = useTheme();
  const { data, fail, loading, reload } = useApi<VersionsPage>(PATH, { fresh: 0 });
  const live = data?.list.find((r) => r.live);
  const old = data?.list.filter((r) => !r.live) ?? [];
  // 上一版＝現在這一版之前上線、沒有壞掉的那一個。
  const last = old.find((r) => !r.bad && (!live || r.at < live.at));
  return (
    <AdminScreen code="versions" width="read" onRefresh={reload}>
      {!data ? (
        loading ? <SkeletonRows /> : <ErrorView fail={fail!} onRetry={reload} />
      ) : (
        <>
          {data.list[0]?.bad && !data.list[0].live ? <Notice r={data.list[0]} /> : null}
          {live ? <Now r={live} last={last} can={data.can} reload={reload} /> : <EmptyState icon="ph-rocket-launch-fill" title="還沒有上線紀錄" body="下一次上線以後，這裡就看得到每一版。" />}
          {data.can || !live ? null : (
            <Card>
              <Text variant="callout" tone="muted">
                現在還不能在這裡直接換，因為雲端的權杖還沒有設定。需要換的時候，跟 Claude 說「換回上一版」就好。
              </Text>
            </Card>
          )}
          {old.length ? (
            <Section title="以前的版本" look="plain">
              {old.map((r) => (
                <Old key={r.id} r={r} can={data.can} reload={reload} />
              ))}
            </Section>
          ) : null}
          <Section title="預覽版" look="plain">
            <Card gap={12}>
              <Text variant="callout" tone="muted">
                {data.preview ? "還沒上線的新版，只有按過「進去看」的手機看得到；裡面看到的資料是真的，存的東西也是真的。" : "現在沒有預覽版。有新的時候會先放在這裡給你看，你說可以才上線。"}
              </Text>
              {data.preview ? (
                <>
                  <Text bold>{data.preview.note || "新的預覽版"}</Text>
                  <Text variant="caption" tone="muted">
                    {agoText(data.preview.at)}放上來的
                  </Text>
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: sp(10) }}>
                    <Button variant="secondary" label="回正式版" onPress={() => goAway("/preview/off")} />
                    <Button icon="eye-outline" label="進去看" onPress={() => goAway("/preview")} />
                  </View>
                </>
              ) : null}
            </Card>
          </Section>
        </>
      )}
    </AdminScreen>
  );
}
function useSwap(reload: () => void) {
  const [busy, setBusy] = useState(false);
  const swap = async (id: string) => {
    setBusy(true);
    try {
      const { undo } = await api<{ undo: UndoInfo }>("POST", `${PATH}/${id}/back`);
      reload();
      undoBar(undo, reload);
    } catch (e) {
      flashText(errorText(e), "bad");
    }
    setBusy(false);
  };
  return { busy, swap };
}
function Now({ r, last, can, reload }: { r: Release; last: Release | undefined; can: boolean; reload: () => void }) {
  const { c, sz, sp } = useTheme();
  const { busy, swap } = useSwap(reload);
  return (
    <Card gap={12}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: sp(14) }}>
        <View style={{ width: sz(52), height: sz(52), borderRadius: 18, backgroundColor: c.accentSoft, alignItems: "center", justifyContent: "center" }}>
          <Icon name="ph-rocket-launch-fill" size={28} color={c.accentText} />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text variant="headline">現在用的版本</Text>
          <Text variant="caption" tone="muted">
            {whenText(r.at)} 上線・{r.sha}
          </Text>
        </View>
        <Pill label="使用中" tone="success" />
      </View>
      {notesOf(r).map((x, i, all) => (
        <Text key={i} variant="callout">
          {all.length > 1 ? `・${x}` : x}
        </Text>
      ))}
      {last ? <Button fullWidth variant="secondary" icon="ph-arrow-counter-clockwise-bold" loading={busy} disabled={!can} label={`換回上一版（${agoText(last.at)}的）`} onPress={() => void swap(last.id)} /> : null}
      <Text variant="caption" tone="muted">
        換版本大約十秒，全部的人重新整理就會換過去；會員不用重新登入，課程和資料都不會不見。
      </Text>
    </Card>
  );
}
/** 這一版改了什麼：部署時用「｜」分開寫的，一件一行。 */
const notesOf = (r: Release): string[] => r.note.split("｜").map((x) => x.trim()).filter(Boolean);
function Notice({ r }: { r: Release }) {
  const { c, sp } = useTheme();
  return (
    <View style={{ backgroundColor: c.warningSoft, borderRadius: 18, padding: sp(14), gap: 4 }}>
      <Text bold>{whenText(r.at)} 的新版已經換掉了</Text>
      <Text variant="callout">原因：{r.bad}</Text>
    </View>
  );
}
function Old({ r, can, reload }: { r: Release; can: boolean; reload: () => void }) {
  const { sp, big } = useTheme();
  const { busy, swap } = useSwap(reload);
  return (
    <Card style={big ? { gap: sp(8) } : { flexDirection: "row", alignItems: "center", gap: sp(12) }}>
      <View style={{ flex: big ? undefined : 1, minWidth: 0, gap: 2 }}>
        <Text bold lines={2}>
          {notesOf(r).join("、") || whenText(r.at)}
        </Text>
        <Text variant="caption" tone="muted">
          {whenText(r.at)}・{r.sha}
        </Text>
        {r.bad ? (
          <Text variant="caption" tone="danger" lines={2}>
            {r.bad}
          </Text>
        ) : null}
      </View>
      <Button size="small" variant="ghost" loading={busy} disabled={!can} label="換成這版" onPress={() => void swap(r.id)} />
    </Card>
  );
}
