/** 停車場一個一個填：名稱、地圖網址（貼上就自動寫名稱）、走到中心幾分鐘。中心自己的和後台共用的清單都用這一塊。 */
import { View } from "react-native";
import { api, withQuery } from "@kit/data";
import { Button, Card, Field, IconButton, Text } from "@kit/ui";
import { mapUrl, type Parking, PARKING_MAX, placeInTitle, placeInUrl } from "@shared/walk/center.ts";

export type ParkRow = { name: string; url: string; min: string };
export const rowOf = (x: Parking): ParkRow => ({ name: x.name, url: x.url, min: x.min ? String(x.min) : "" });
export const spotsOf = (rows: readonly ParkRow[]): Parking[] => rows.map((r) => ({ name: r.name.trim(), url: r.url.trim(), min: Number(r.min) || null }));
/** 網址只收 https。 */
export const badUrl = (rows: readonly ParkRow[]): boolean => rows.some((r) => r.url.trim() && !mapUrl(r.url));

type Props = {
  rows: readonly ParkRow[];
  /** 給一個「拿舊的算新的」：名稱是晚一點才抓到的，那時候別的欄位可能已經改過。 */
  onChange: (next: (old: readonly ParkRow[]) => ParkRow[]) => void;
  /** 名稱和網址照共用的清單，這裡不能改。 */
  locked?: boolean;
  /** 要不要填走路幾分鐘（共用的清單不用，每個中心自己填）。 */
  walk?: boolean;
};
export function ParkingRows({ rows, onChange, locked, walk }: Props) {
  const set = (i: number, part: Partial<ParkRow>) => onChange((old) => old.map((r, n) => (n === i ? { ...r, ...part } : r)));
  const move = (i: number, by: number) =>
    onChange((old) => {
      const next = [...old];
      const [x] = next.splice(i, 1);
      next.splice(i + by, 0, x!);
      return next;
    });
  const url = (i: number, v: string) => {
    set(i, { url: v });
    const at = mapUrl(v);
    if (!at || rows[i]?.name.trim()) return;
    const name = (title: string) => title && onChange((old) => old.map((r, n) => (n === i && r.url === v && !r.name.trim() ? { ...r, name: title } : r)));
    const own = placeInUrl(at);
    if (own) return void name(own);
    void api<{ card: { title: string } | null }>("GET", withQuery("/chat/link", { u: at }))
      .then((r) => name(placeInTitle(r.card?.title ?? "")))
      .catch(() => undefined); // 抓不到名稱就自己打，不用說。
  };
  return (
    <>
      {rows.map((r, i) => (
        <Card key={i} gap={8}>
          <View style={{ flexDirection: "row", alignItems: "center" }}>
            <Text bold style={{ flex: 1 }}>
              第 {i + 1} 個
            </Text>
            {locked ? null : (
              <>
                <IconButton icon="arrow-up" label="往上移" disabled={i === 0} onPress={() => move(i, -1)} />
                <IconButton icon="arrow-down" label="往下移" disabled={i === rows.length - 1} onPress={() => move(i, 1)} />
                <IconButton icon="trash-outline" label={`刪除${r.name || "這一個"}`} danger onPress={() => onChange((old) => old.filter((_, n) => n !== i))} />
              </>
            )}
          </View>
          {locked ? (
            <Text>{r.name}</Text>
          ) : (
            <>
              <Field label="地圖網址（可以不填）" value={r.url} onChange={(v) => url(i, v)} kind="url" max={300} placeholder="貼上 Google 地圖的分享網址" hint="貼上會自動寫名稱" />
              <Field label="名稱或提醒" value={r.name} onChange={(v) => set(i, { name: v })} max={60} placeholder="某某停車場，或「大樓沒有停車位」" />
            </>
          )}
          {walk ? <Field label="走到中心幾分鐘（可以不填）" value={r.min} onChange={(v) => set(i, { min: v.replace(/\D/g, "").slice(0, 2) })} kind="number" max={2} /> : null}
        </Card>
      ))}
      {!locked && rows.length < PARKING_MAX ? <Button variant="secondary" icon="add" label="加一個停車場" onPress={() => onChange((old) => [...old, { name: "", url: "", min: "" }])} /> : null}
    </>
  );
}
