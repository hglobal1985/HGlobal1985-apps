/** 人名簿的試算表：匯出全部、匯入改好的檔。一次送 100 列，邊送邊告訴他做到哪；結果一列一列看得到。 */
import { useState } from "react";
import { View } from "react-native";
import { api, errorText } from "@kit/data";
import { useTheme } from "@kit/theme";
import { BottomSheet, Button, FormBlock, flashText, pickFiles, saveMade, Text } from "@kit/ui";
import type { BookResult, PersonPage, PersonRow } from "@shared/id-api.ts";
import { twDay } from "@shared/time.ts";
import { freshId } from "../data.ts";
import { type BookLine, COLUMNS, decode, lineOfRow, readBook, toCsv } from "./csv.ts";

async function everyone(): Promise<PersonRow[]> {
  const all: PersonRow[] = [];
  for (let after: string | null | undefined; after !== null; ) {
    const page: PersonPage = await api<PersonPage>("POST", "/id/people/list", { book: true, names: true, ...(after ? { after } : {}) });
    all.push(...page.list);
    after = page.next;
  }
  return all;
}
const SAY: Record<BookResult["result"], string> = { added: "新增", changed: "改了", same: "一樣", skipped: "跳過", failed: "沒成功" };
export function Tools({ onClose }: { onClose: () => void }) {
  const { sp } = useTheme();
  const [busy, setBusy] = useState("");
  const [file, setFile] = useState<{ lines: BookLine[]; unknown: string[] } | null>(null);
  const [done, setDone] = useState<BookResult[] | null>(null);
  const run = async (key: string, fn: () => Promise<void>) => {
    setBusy(key);
    try {
      await fn();
    } catch (e) {
      flashText(errorText(e), "bad");
    }
    setBusy("");
  };
  const out = () => run("正在整理…", async () => void (await saveMade(toCsv((await everyone()).map(lineOfRow)), `人名簿-${twDay(Date.now())}.csv`, "text/csv;charset=utf-8")));
  const pick = () =>
    run("正在讀…", async () => {
      const [f] = await pickFiles({ accept: ".csv,text/csv,.tsv,.txt" });
      if (!f) return;
      const got = readBook(decode(await f.file.arrayBuffer()));
      if (!got?.lines.length) return flashText("這個檔讀不出人名。第一列要有「名字」這一欄，存成 CSV 再試一次。", "bad");
      setDone(null);
      setFile(got);
    });
  const send = (lines: BookLine[]) =>
    run("", async () => {
      const all: BookResult[] = [];
      for (let i = 0; i < lines.length; i += 100) {
        setBusy(`${i}/${lines.length}`);
        const r = await api<{ results: BookResult[] }>("POST", "/id/book/import", { rows: lines.slice(i, i + 100) });
        all.push(...r.results.map((x) => ({ ...x, row: x.row + i })));
      }
      setDone(all);
      setFile(null);
      freshId();
    });
  const count = (k: BookResult["result"]): number => done?.filter((x) => x.result === k).length ?? 0;
  const bad = done?.filter((x) => x.why) ?? [];
  return (
    <BottomSheet title="試算表" subtitle="一次整理很多人" onClose={onClose}>
      <FormBlock title="匯出" hint="只有人名簿的人，不含會員。Excel、Google 試算表都打得開。">
        <Button fullWidth variant="secondary" icon="download-outline" label="下載人名簿" loading={busy === "正在整理…"} disabled={!!busy} onPress={() => void out()} />
      </FormBlock>
      <FormBlock title="匯入" hint={`第一列是欄名：${COLUMNS.map((c) => c.label).join("、")}。空白的格子不會改到原本的資料。`}>
        {file ? (
          <View style={{ gap: sp(8) }}>
            <Text>
              檔案裡有 {file.lines.length} 個人：{file.lines.slice(0, 3).map((x) => x.name).join("、")}
              {file.lines.length > 3 ? "…" : ""}
            </Text>
            {file.unknown.length ? <Text tone="warning">這幾欄認不得，不會匯入：{file.unknown.join("、")}</Text> : null}
            <Button fullWidth label={busy ? `匯入中 ${busy}` : `匯入 ${file.lines.length} 個人`} loading={!!busy} onPress={() => void send(file.lines)} />
          </View>
        ) : (
          <Button fullWidth variant="secondary" icon="cloud-upload-outline" label="選檔案" loading={busy === "正在讀…"} disabled={!!busy} onPress={() => void pick()} />
        )}
        {done ? (
          <View style={{ gap: sp(4) }}>
            <Text bold>{(["added", "changed", "same", "skipped", "failed"] as const).filter((k) => count(k)).map((k) => `${SAY[k]} ${count(k)}`).join("、")}</Text>
            {bad.slice(0, 50).map((x) => (
              <Text key={x.row} variant="callout" tone={x.result === "failed" ? "danger" : "muted"}>
                第 {x.row + 2} 列 {x.name}：{x.why}
              </Text>
            ))}
          </View>
        ) : null}
      </FormBlock>
    </BottomSheet>
  );
}
