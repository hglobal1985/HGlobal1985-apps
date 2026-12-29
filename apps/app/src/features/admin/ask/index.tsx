/** 後台「問 AI」首頁：開關、今天問了多少、等你處理的，下面六個分頁各管一種設定（杜杜龍 2026-12-28）。 */
import { useState } from "react";
import { View } from "react-native";
import { useApi } from "@kit/data";
import { useTheme } from "@kit/theme";
import { Button, Card, CountPill, EditSheet, Field, IconButton, type IconName, lazyPart, ListRow, Section, SwitchRow, Text } from "@kit/ui";
import { type AskHome } from "@shared/asks.ts";
import { ASK_SAY_MAX } from "@shared/ask-rules.ts";
import { AskScreen, HOME_AT } from "./part.tsx";

const LogSheet = lazyPart(() => import("../setting/log-sheet"));
const PAGES: { to: string; icon: IconName; title: string; sub: string }[] = [
  { to: "answers", icon: "ph-sparkle", title: "回答方式", sub: "AI 讀哪些課、答案重複使用、用哪一個 AI" },
  { to: "counts", icon: "time-outline", title: "次數", sub: "每天可以問幾次、什麼時候不扣" },
  { to: "room", icon: "ph-chats-circle-fill", title: "聊天室", sub: "公告、附加功能、提示文字" },
  { to: "guard", icon: "shield-checkmark-outline", title: "安全把關", sub: "敏感話題、不給 AI 讀的課" },
  { to: "qs", icon: "ph-magic-wand", title: "AI 出題", sub: "扭蛋裡的題目：每一堂至少幾題，查、改、加" },
  { to: "bank", icon: "book-outline", title: "問答庫", sub: "大家問過的，看、改、固定、重新回答" },
];
const TODO = [
  { key: "fresh", title: "講師有新內容", sub: "固定的答案要不要更新" },
  { key: "bad", title: "會員覺得沒幫助", sub: "看一下要不要改" },
  { key: "none", title: "課裡沒講到", sub: "可以請講師補充，或排進下一場" },
] as const;

export default function AskAdmin() {
  const { data, reload } = useApi<AskHome>(HOME_AT, { fresh: 0, poll: 60 });
  const [why, setWhy] = useState<string | null>(null);
  const [log, setLog] = useState(false);
  const todo = TODO.filter((x) => data?.todo[x.key]);
  return (
    <AskScreen home title="問 AI" onRefresh={reload} right={<IconButton icon="time-outline" label="修改紀錄" onPress={() => setLog(true)} />}>
      {(v, change, busy) => (
        <>
          <Card gap={8}>
            <SwitchRow label={v.on ? "問 AI 開放中" : "問 AI 暫停中"} sub={v.on ? "關掉就全站暫停，問過的紀錄還是看得到" : `會員看到：${v.offWhy}`} value={v.on} disabled={busy} onChange={(on) => void change({ on })} />
            {v.on ? null : <Button size="small" variant="secondary" label="改暫停時的說明" onPress={() => setWhy(v.offWhy)} />}
            {data?.rest ? (
              <Text variant="callout" bold tone="danger">
                {`現在問不了新的問題：${data.rest}`}
              </Text>
            ) : null}
          </Card>
          <Card>
            <View style={{ flexDirection: "row" }}>
              <Num n={data?.today.all} label="今天提問" />
              <Num n={data?.today.free} label="免扣次數" />
              <Num n={data?.today.ai} label="花到額度" />
            </View>
          </Card>
          {todo.length ? (
            <Section title="等你處理" look="plain">
              <Card gap={0}>
                {todo.map((x, i) => (
                  <ListRow key={x.key} line={i < todo.length - 1} title={x.title} subtitle={x.sub} right={<CountPill count={data!.todo[x.key]} tone="danger" />} href={`/admin/ask/bank?f=${x.key}`} />
                ))}
              </Card>
            </Section>
          ) : null}
          <Section title="設定" look="plain">
            <Card gap={0}>
              {PAGES.map((x, i) => (
                <ListRow key={x.to} line={i < PAGES.length - 1} icon={x.icon} title={x.title} subtitle={x.to === "qs" && !v.makes ? "還沒開始出題，按進去看要花多少" : x.sub} href={`/admin/ask/${x.to}`} />
              ))}
            </Card>
          </Section>
          {why !== null ? (
            <EditSheet title="暫停時的說明" dirty={why.trim() !== v.offWhy} onSave={() => change({ offWhy: why })} onClose={() => setWhy(null)}>
              <Field label="會員看到這一句" value={why} max={ASK_SAY_MAX} onChange={setWhy} />
            </EditSheet>
          ) : null}
          {log ? <LogSheet group="ask" path="/admin/settings/ask" onClose={() => setLog(false)} /> : null}
        </>
      )}
    </AskScreen>
  );
}
function Num({ n, label }: { n?: number; label: string }) {
  const { sp } = useTheme();
  return (
    <View style={{ flex: 1, alignItems: "center", gap: sp(2) }}>
      <Text variant="title">{n === undefined ? "–" : String(n)}</Text>
      <Text variant="caption" tone="muted">
        {label}
      </Text>
    </View>
  );
}
