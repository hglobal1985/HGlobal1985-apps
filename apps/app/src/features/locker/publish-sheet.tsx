/** 把雲端檔案裡的照片直接上架到中心頁：中心海報，或哪一個月的課表。 */
import { useState } from "react";
import { api, refresh, useApi } from "@kit/data";
import { useTheme } from "@kit/theme";
import { EditSheet, Img, Select, SkeletonRows, Text, today, undoBar, type UndoInfo } from "@kit/ui";
import type { LockerFile, LockerOptions } from "@shared/locker.ts";
import { monthsAround } from "./core.ts";

type Done = { undo?: UndoInfo | null; path: string; text: string };
export function PublishSheet({ kind, file, onClose }: { kind: "poster" | "schedule"; file: LockerFile; onClose: () => void }) {
  const { sp } = useTheme();
  const { data } = useApi<LockerOptions>("/locker/options", { fresh: 600 });
  const desks = data?.desks ?? [];
  const [unit, setUnit] = useState<string | null>(null);
  const [month, setMonth] = useState(today().slice(0, 7));
  const at = unit ?? (desks.length === 1 ? desks[0]!.id : null);
  const save = async () => {
    const done = await api<Done>("POST", `/locker/files/${file.id}/publish`, { kind, unit: at, ...(kind === "schedule" ? { month } : {}) });
    refresh("/centers");
    if (done.undo) undoBar({ ...done.undo, label: done.text || done.undo.label }, () => refresh("/centers"));
  };
  return (
    <EditSheet title={kind === "poster" ? "放到中心海報" : "上架成課表"} subtitle={file.name} always dirty={!!unit} saveLabel="上架" why={at ? undefined : "先選一個中心"} onSave={save} onClose={onClose}>
      {data ? null : <SkeletonRows count={2} />}
      <Img src={file.thumb} w={160} ratio={file.width && file.height ? file.width / file.height : 1} radius={12} style={{ width: 160, alignSelf: "center" }} />
      <Select label="中心" value={at} options={desks.map((d) => ({ key: d.id, label: d.name }))} onChange={setUnit} />
      {kind === "schedule" ? (
        <>
          <Select label="哪一個月的課表" value={month} options={monthsAround(today()).map((m) => ({ key: m, label: `${m.slice(0, 4)} 年 ${Number(m.slice(5))} 月` }))} onChange={setMonth} />
          <Text tone="muted" style={{ marginTop: -sp(6) }}>
            那個月已經有課表的話，會換成這一張；按錯了可以復原。
          </Text>
        </>
      ) : null}
    </EditSheet>
  );
}
