/** 看 Excel：只顯示格子裡的字，工作表按下面的名稱切換。 */
import { useEffect, useState } from "react";
import { View } from "react-native";
import { errorText } from "@kit/data";
import { Chips, Text } from "@kit/ui";
import { type Book, COL_MAX, colName, openBook, ROW_MAX, type Sheet } from "./book.ts";
import { paper } from "./paper.ts";
import { Note } from "./parts.tsx";

const HEAD = { position: "sticky", background: paper.head, color: paper.headInk, fontWeight: 700, border: `1px solid ${paper.headLine}`, padding: "2px 6px", textAlign: "center" } as const;
const CELL = { border: `1px solid ${paper.line}`, padding: "4px 8px", maxWidth: 360, verticalAlign: "top", wordBreak: "break-word" } as const;
/** 這麼短的字（日期、名字、中心）不折行；更長的才折。 */
const SHORT = 20;
export function SheetView({ url }: { url: string }) {
  const [book, setBook] = useState<Book | null>(null);
  const [tab, setTab] = useState("0");
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let on = true;
    openBook(url).then((b) => on && setBook(b), (e: unknown) => on && setError(errorText(e)));
    return () => {
      on = false;
    };
  }, [url]);
  useEffect(() => {
    let on = true;
    book?.load(Number(tab)).then((s) => on && setSheet(s), (e: unknown) => on && setError(errorText(e)));
    return () => {
      on = false;
    };
  }, [book, tab]);
  if (error) return <Note text={`${error}。可以按右上角的「下載」。`} />;
  if (!book || !sheet) return <Note text="正在打開試算表…" />;
  const cols = Array.from({ length: Math.max(1, sheet.cols) }, (_, i) => i);
  return (
    <>
      <div style={{ flex: 1, minHeight: 0, overflow: "auto", background: paper.desk }}>
        <table style={{ borderCollapse: "collapse", fontFamily: "system-ui, sans-serif", fontSize: 15, color: paper.ink, background: paper.sheet }}>
          <thead>
            <tr>
              <th style={{ ...HEAD, top: 0, left: 0, zIndex: 3 }} />
              {cols.map((c) => (
                <th key={c} style={{ ...HEAD, top: 0, zIndex: 2 }}>
                  {colName(c)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sheet.rows.map((row, r) => (
              <tr key={r}>
                <th style={{ ...HEAD, left: 0, zIndex: 1 }}>{r + 1}</th>
                {cols.map((c) => (
                  <td key={c} style={{ ...CELL, whiteSpace: (row[c]?.length ?? 0) > SHORT ? "pre-wrap" : "pre", minWidth: (row[c]?.length ?? 0) > SHORT ? 240 : 48 }}>
                    {row[c] ?? ""}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {sheet.cut || book.names.length > 1 ? (
        <View style={{ padding: 8, gap: 6, backgroundColor: paper.strip }}>
          {sheet.cut ? <Text variant="caption" tone="onAccent">{`表格很大，只顯示前 ${ROW_MAX} 列、${COL_MAX} 欄`}</Text> : null}
          {book.names.length > 1 ? (
            <Chips
              scroll
              options={book.names.map((label, i) => ({ key: String(i), label }))}
              value={tab}
              onChange={(k) => {
                setSheet(null);
                setTab(k);
              }}
            />
          ) : null}
        </View>
      ) : null}
    </>
  );
}
