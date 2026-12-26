/** 總覽：幾個檔案、還有什麼要整理、哪一種最多、最近下載最多的、可以放哪些檔案。 */
import { View } from "react-native";
import { useViewer } from "@kit/session";
import { useTheme } from "@kit/theme";
import { Button, Card, EmptyState, Fold, type IconName, ListRow, Section, Text } from "@kit/ui";
import { type DepotAdmin, LOOSE } from "@shared/depot.ts";
import { bytesText } from "@shared/locker.ts";
import { canPage, pageOf } from "@shared/pages/index.ts";
import { Meters } from "../parts/meters.tsx";
import { Cols } from "../setting/cols.tsx";
import { formats, pathOf, type Tab, times, whereOf } from "./part.ts";
import { FilePic } from "./pics.tsx";

type Props = { d: DepotAdmin; to: (tab: Tab) => void; bin: () => void };
export function Overview({ d, to, bin }: Props) {
  return (
    <Cols
      left={
        <>
          <Sum d={d} />
          <Chores d={d} to={to} bin={bin} />
          <Types d={d} />
        </>
      }
      right={
        <>
          <Best d={d} />
          <Formats d={d} />
        </>
      }
    />
  );
}
function Sum({ d }: Pick<Props, "d">) {
  const { sp } = useTheme();
  const { n, own, bytes } = d.total;
  return (
    <Card style={{ gap: sp(10) }}>
      <Text variant="title">
        {n ? `一共 ${times(n)} 個檔案，${bytesText(bytes)}。` : "還沒有檔案。"}
      </Text>
      <Text variant="callout" tone="muted">
        課程教材裡的檔案會自動列進來（{times(n - own)} 個）；不屬於哪一堂課的，也可以直接放進來（{times(own)} 個）。
      </Text>
      <Button fullWidth variant="secondary" icon="ph-folder-open-bold" label="打開課程檔案下載" sub="上傳、貼標籤、搬資料夾都在那裡" href="/files" />
    </Card>
  );
}
/** 還沒整理的：有才列。 */
function Chores({ d: { total, twins }, to, bin }: Props) {
  const viewer = useViewer();
  const covers = canPage(viewer, "previews") ? pageOf("previews")?.path : undefined;
  const list: { key: string; icon: IconName; title: string; sub: string; n: string | false; href?: string; press?: () => void }[] = [
    { key: "asks", icon: "ph-tag-bold", title: "有人想要新的標籤", sub: "看一下要不要新增", n: total.asks > 0 && `${total.asks} 個`, press: () => to("tags") },
    { key: "loose", icon: "ph-tag-simple-bold", title: "還沒有標籤", sub: "大家照標籤找檔案，沒有標籤的很難找到", n: total.loose > 0 && `${times(total.loose)} 個`, href: `/files?tag=${LOOSE}` },
    { key: "twins", icon: "ph-files-bold", title: "可能重複", sub: "檔名一樣，或影片一樣長", n: twins.length > 0 && `${twins.length} 組`, press: () => to("twins") },
    { key: "bare", icon: "ph-image-bold", title: "還沒有封面圖", sub: covers ? "系統會自動做；做不出來的，原因寫在「文件封面和文字」" : "系統會自動做", n: total.bare > 0 && `${times(total.bare)} 個`, ...(covers ? { href: covers } : {}) },
    { key: "bin", icon: "ph-trash-bold", title: "回收桶", sub: "放 30 天，之後自動清掉", n: total.bin > 0 && `${times(total.bin)} 個`, press: bin },
  ];
  const now = list.filter((x) => x.n);
  if (!now.length) return null;
  return (
    <Card gap={0}>
      {now.map((x, i) => (
        <ListRow key={x.key} dense line={i < now.length - 1} icon={x.icon} title={x.title} subtitle={x.sub} href={x.href} onPress={x.press} right={<Text bold>{x.n}</Text>} />
      ))}
    </Card>
  );
}
function Types({ d }: Pick<Props, "d">) {
  const list = d.types.filter((t) => t.n);
  if (!list.length) return null;
  return (
    <Section title="哪一種最多" look="plain">
      <Card>
        <Meters list={list.map((t) => ({ key: t.key, label: t.label, v: t.n, say: `${times(t.n)} 個`, sub: [t.bytes ? bytesText(t.bytes) : "", `看過 ${times(t.views)} 次`, `下載 ${times(t.downloads)} 次`].filter(Boolean).join("・") }))} />
      </Card>
    </Section>
  );
}
function Best({ d }: Pick<Props, "d">) {
  return (
    <Section title="最近 30 天最多人下載" look="plain">
      <Card>
        {d.top.length ? (
          <Meters list={d.top.map(({ file: f, n }) => ({ key: f.id, label: f.name, v: n, say: `${times(n)} 次`, sub: whereOf(f), lead: <FilePic f={f} w={64} />, path: pathOf(f) }))} />
        ) : (
          <EmptyState compact icon="ph-download-simple" title="這 30 天還沒有人下載" />
        )}
      </Card>
    </Section>
  );
}
/** 每一類收哪些檔案。 */
function Formats({ d }: Pick<Props, "d">) {
  const { sp } = useTheme();
  return (
    <Fold title="可以放哪些檔案" sub="每一種自動分到哪一類">
      <View style={{ gap: sp(12) }}>
        {d.types.map((t) => {
          const { exts, links } = formats(t.key);
          return (
            <View key={t.key} style={{ gap: 2 }}>
              <Text bold>{t.label}</Text>
              <Text variant="callout" tone="muted">
                {exts.join(" ")}
                {exts.length && links.length ? "；" : ""}
                {links.length ? `連結：${links.join("、")}` : ""}
                {t.key === "other" ? "；認不出來的檔案也放這一類" : ""}
              </Text>
            </View>
          );
        })}
        <Text variant="callout" tone="muted">
          聲音檔不放在這裡：課程的錄音請直接加進那一堂課，大家在課程頁聽。
        </Text>
      </View>
    </Fold>
  );
}
