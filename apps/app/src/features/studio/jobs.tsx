/** 上台者的傳統職業：一個一個的膠囊標籤，長按可以拖著換順序（電腦按左右鍵也可以）。是會員的，改了一起寫進會員資料；拿掉他原本就有的要再問一次（杜杜龍 2026-12-30）。 */
import { useState } from "react";
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { ChipSort, confirmAsk, Field, Press, Text } from "@kit/ui";
import { fitJobs, jobsAfter, titlesOf } from "@shared/rank-short.ts";
import type { PersonPick } from "@shared/studio-api.ts";
import { LIMITS, type PersonDoc } from "@shared/studio.ts";
import { useMemberSync } from "./member-sync.ts";
import { Group, Hint } from "./parts.tsx";

export function Jobs({ p, known, why, onPut }: { p: PersonDoc; known: PersonPick | undefined; why?: string | undefined; onPut: (patch: Partial<PersonDoc>) => void }) {
  const { c, sz, sp } = useTheme();
  const [text, setText] = useState("");
  const list = titlesOf(p.title);
  const sync = useMemberSync(known?.who ?? p.member ?? null, p.name);
  const mine = known?.jobs ?? [];
  const rest = mine.filter((x) => !list.includes(x));
  const long = (l: string[]) => l.join("、").length > LIMITS.personTitle;
  /** 先存會員資料，成功了這一場才跟著改，兩邊不會不一樣。 */
  const put = async (next: string[], say: string) => {
    if (sync.can && !(await sync.save({ job_title: jobsAfter(mine, list, next) }, say))) return;
    onPut({ title: fitJobs(next) });
  };
  const add = () => {
    const next = [...new Set([...list, ...titlesOf(text)])];
    if (next.length === list.length || long(next)) return;
    setText("");
    void put(next, `已加入${p.name}的會員資料`);
  };
  const drop = async (x: string) => {
    if (sync.can && mine.includes(x) && !(await confirmAsk(`要刪除「${x}」嗎？`, `${p.name}的會員資料也會一起刪除。`, "刪除"))) return;
    void put(list.filter((y) => y !== x), `已從${p.name}的會員資料刪除「${x}」`);
  };
  const full = long([...list, ...titlesOf(text)]);
  return (
    <Group title="上台時的傳統職業">
      {list.length ? <ChipSort items={list} disabled={!!why} onDrop={(x) => void drop(x)} onChange={(next) => void put(next, `已更新${p.name}會員資料的順序`)} /> : null}
      {why ? null : (
        <Field
          value={text}
          onChange={setText}
          onEnter={add}
          placeholder={list.length ? "再加一個" : "例如：國小老師、護理師"}
          max={LIMITS.personTitle}
          error={full && text ? `全部加起來最多 ${LIMITS.personTitle} 個字` : undefined}
          right={
            text.trim() ? (
              <Press label="加入" onPress={add} style={{ minHeight: sz(40), justifyContent: "center", paddingHorizontal: sp(12), marginRight: -6, borderRadius: 12, backgroundColor: c.accent }}>
                <Text variant="callout" bold tone="onAccent">
                  加入
                </Text>
              </Press>
            ) : null
          }
        />
      )}
      {why || !rest.length || !list.length ? null : <Hint>{`會員資料還有：${rest.join("、")}`}</Hint>}
      {why ? null : <Hint>{sync.can ? `長按標籤可以換順序。這裡改了，會一起寫進${p.name}的會員資料。` : known?.who || p.member ? "長按標籤可以換順序。你不能改他的會員資料，這裡只改這一場。" : "長按標籤可以換順序。"}</Hint>}
    </Group>
  );
}
