/** 某一類檔案：這是什麼、刪不刪得掉、最大的有哪些。 */
import { BottomSheet, Card, ListRow, Text } from "@kit/ui";
import type { FileRole, StoragePage } from "@shared/storage.ts";
import { partOf, roleOf, size, typesText } from "./part.ts";

export default function RoleSheet({ p, role, onClose }: { p: StoragePage; role: FileRole; onClose: () => void }) {
  const r = p.roles.find((x) => x.key === role)!;
  const what = roleOf(role);
  const big = p.big.filter((b) => b.role === role);
  return (
    <BottomSheet title={what.label} subtitle={`${size(r.bytes)}，占全部的 ${partOf(r.bytes, p.bytes)}・${r.files.toLocaleString("en-US")} 個檔案`} onClose={onClose}>
      <Text>{what.hint}</Text>
      {typesText(r) ? <Text tone="muted">{typesText(r)}</Text> : null}
      {big.length ? (
        <>
          <Text variant="headline">最大的 {big.length} 個</Text>
          <Card gap={0}>
            {big.map((b, i) => (
              <ListRow key={i} dense line={i < big.length - 1} title={b.name} subtitle={b.sub || undefined} href={b.path ?? undefined} right={<Text variant="callout" bold>{size(b.bytes)}</Text>} />
            ))}
          </Card>
        </>
      ) : null}
    </BottomSheet>
  );
}
