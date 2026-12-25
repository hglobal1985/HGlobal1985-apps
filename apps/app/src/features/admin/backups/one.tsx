/** 某一天的備份裡有什麼：一類一張卡，點進去和現在比，再決定要不要放回去。 */
import { useState } from "react";
import { useLocalSearchParams } from "expo-router";
import { useApi } from "@kit/data";
import { Card, CardGrid, ErrorView, Icon, lazyPart, SkeletonRows, Text, type IconName } from "@kit/ui";
import { useTheme } from "@kit/theme";
import type { BackupDetail, BackupPart } from "@shared/backup.ts";
import { sizeText } from "@shared/text.ts";
import { whenText } from "@shared/time.ts";
import { AdminScreen } from "../screen.tsx";
import { backupName, BACKUPS, num } from "./part.ts";

const PartSheet = lazyPart(() => import("./part-sheet.tsx"));

export default function BackupOne() {
  const { day } = useLocalSearchParams<{ day: string }>();
  const path = `${BACKUPS}/${encodeURIComponent(day)}`;
  const { data, fail, loading, reload } = useApi<BackupDetail>(path);
  const [open, setOpen] = useState<BackupPart | null>(null);
  const b = data?.backup;
  return (
    <AdminScreen code="backups" title={backupName(day, b?.at ?? "")} sub={b ? `${whenText(b.at)}・${num(b.rows)} 筆・${sizeText(b.bytes)}` : undefined} up={BACKUPS} onRefresh={reload}>
      {!data ? (
        loading ? <SkeletonRows /> : <ErrorView fail={fail!} onRetry={reload} />
      ) : (
        <>
          <Text tone="muted">點一類，先看那時候和現在差在哪裡，再決定要不要放回去。只是看，不會改到任何東西。</Text>
          <CardGrid min={158} max={4}>
            {data.parts.map((p) => (
              <Part key={p.key} p={p} onPress={() => setOpen(p)} />
            ))}
          </CardGrid>
        </>
      )}
      {open && b ? <PartSheet path={path} name={backupName(b.id, b.at)} p={open} onClose={() => setOpen(null)} /> : null}
    </AdminScreen>
  );
}
function Part({ p, onPress }: { p: BackupPart; onPress: () => void }) {
  const { c } = useTheme();
  return (
    <Card onPress={onPress} label={p.label} gap={8} style={{ height: "100%" }}>
      <Icon name={p.icon as IconName} size={30} color={c.accentText} />
      <Text bold>{p.label}</Text>
      <Text variant="callout" tone="muted">
        {num(p.rows)} 筆・{p.tables.length} 種
      </Text>
    </Card>
  );
}
