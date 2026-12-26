/** 這七天，這款 App 回報了哪些錯誤（只有種類、哪一頁、幾次，沒有任何文字）。 */
import { useApi } from "@kit/data";
import { FormBlock, LoadingRow, Text } from "@kit/ui";
import type { AppErrors } from "@shared/id-api.ts";
import { idGet } from "../data.ts";

const SHOW = 8;
export function ErrorCard({ id }: { id: string }) {
  const { data, loading } = useApi<AppErrors>(idGet("apps/errors", { id }));
  if (!data && !loading) return null;
  return (
    <FormBlock title="這七天的錯誤" hint={id === "learn" ? "行動大學自己的錯誤在「系統健康」看得更清楚，這裡只有舊版手機 App 送來的。" : "這款 App 自己回報的，只有次數。"}>
      {loading ? <LoadingRow /> : null}
      {data?.list.slice(0, SHOW).map((x) => (
        <Text key={x.kind + x.page + x.version} variant="callout">
          {x.label}・{x.n} 次{"\n"}
          <Text variant="caption" tone="muted">
            {x.page}・{x.version} 版・最近 {x.day.slice(5).replace("-", "/")}
          </Text>
        </Text>
      ))}
      {data && data.list.length > SHOW ? <Text variant="caption" tone="muted">還有 {data.list.length - SHOW} 種，總共 {data.total} 次。</Text> : null}
      {data && !data.list.length ? <Text tone="muted">沒有錯誤。</Text> : null}
    </FormBlock>
  );
}
