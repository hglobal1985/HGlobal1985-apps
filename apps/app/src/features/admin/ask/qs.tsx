/** 問 AI › AI 出題：扭蛋和「全部題目」裡的題目。總開關、每一堂至少幾題、每一位講師有哪些；點一位進去改（qs-person.tsx）。 */
import { useLocalSearchParams } from "expo-router";
import { type ReactNode, useEffect, useState } from "react";
import { View } from "react-native";
import { useApi, withQuery } from "@kit/data";
import { useQuiet } from "@kit/feel";
import { usePrefs } from "@kit/store";
import { useTheme } from "@kit/theme";
import { Avatar, Button, Card, EmptyState, ErrorView, Field, FormBlock, ListRow, Pill, Section, SkeletonRows, Slider, Stepper, SwitchRow, Text } from "@kit/ui";
import { moneyText } from "@shared/ai-models.ts";
import { ASK_LEAST, ASK_RULES, type AskRules, GACHA_RANGE, SHAKE_SAY, SHAKE_SEC, VOLUME } from "@shared/ask-rules.ts";
import type { AskQHome } from "@shared/asks.ts";
import { norm } from "@shared/text.ts";
import { useLate } from "../../chat/late.ts";
import { createSound } from "../../ask/gacha/sound";
import { AskScreen, type Change } from "./part.tsx";
import { QsPerson } from "./qs-person.tsx";

export const QS_AT = "/admin/ask/qs";
const personAt = (id: string): string => `/admin/ask/qs?who=${encodeURIComponent(id)}`;
export default function AskQs() {
  const { who } = useLocalSearchParams<{ who?: string }>();
  return who ? <QsPerson key={who} id={who} /> : <All />;
}
/** 差多少、要花多少：打開以前先看得到金額。 */
const bill = (x: AskQHome): string => `${x.lack.talks} 堂還沒出夠，總共差 ${x.lack.qs} 題，全部出完大約 ${moneyText(Math.max(0.01, x.usd))}`;
function All() {
  const [q, setQ] = useState("");
  const late = useLate(q.trim());
  const path = withQuery(QS_AT, { q: late });
  const { data, fail, loading, reload } = useApi<AskQHome>(path, { fresh: 0, poll: 60, keep: true });
  const people = (data?.people ?? []).filter((x) => !late || norm(x.name).includes(norm(late)));
  return (
    <AskScreen title="AI 出題" onRefresh={reload}>
      {(v, change, busy) =>
        !data ? (
          loading ? <SkeletonRows /> : <ErrorView fail={fail!} onRetry={reload} />
        ) : (
          <>
            <Card gap={10}>
              <SwitchRow label={v.makes ? "AI 自動出題中" : "AI 還沒開始出題"} sub={v.makes ? "有新的課就自己讀逐字稿、自己出題" : "打開以後，AI 會讀每一堂的逐字稿，把題目出夠"} value={v.makes} disabled={busy} onChange={(makes) => void change({ makes }).then(() => reload())} />
              <Text bold tone={data.lack.talks && !v.makes ? "danger" : undefined}>
                {!data.lack.talks ? "每一堂都出夠了" : v.makes ? `正在出題，每十分鐘出 12 堂：${bill(data)}` : `${bill(data)}。打開才會開始花，用 Claude 的額度。`}
              </Text>
              {data.rest ? (
                <Text variant="callout" bold tone="danger">
                  {data.rest}
                </Text>
              ) : null}
              <Text variant="callout" tone="muted">
                {`現在有 ${data.all.talks} 堂、${data.all.qs} 題。${data.lack.done ? `另外 ${data.lack.done} 堂內容太短，出不到 ${v.least} 題，可以自己加。` : ""}`}
              </Text>
            </Card>
            <Least key={v.least} least={v.least} on={v.makes} change={change} done={reload} />
            <Shake key={`${v.shakeHard}-${v.shakeSec}`} hard={v.shakeHard} sec={v.shakeSec} change={change} />
            <Eggs key={GACHA_KEYS.map((k) => v[k]).join("-")} v={v} change={change} />
            <Loud key={`${v.songVol}-${v.sfxVol}`} song={v.songVol} sfx={v.sfxVol} change={change} />
            <Field kind="search" placeholder="找講師、題目" value={q} onChange={setQ} />
            {data.found?.length ? (
              <Section title={`題目裡有「${late}」`} look="plain">
                <Card gap={0}>
                  {data.found.map((x, i) => (
                    <ListRow key={x.id} line={i < data.found!.length - 1} title={x.q} subtitle={x.name} href={`${personAt(x.person)}&q=${encodeURIComponent(late)}`} />
                  ))}
                </Card>
              </Section>
            ) : null}
            {people.length ? (
              <Section title="講師" look="plain">
                <Card gap={0}>
                  {people.map((x, i) => (
                    <ListRow
                      key={x.id} line={i < people.length - 1} title={x.name} subtitle={`${x.talks} 堂・${x.qs} 題`} href={personAt(x.id)}
                      leading={<Avatar name={x.name} src={x.avatar} size={40} />} right={x.lack ? <Pill tone="warning" label={`還差 ${x.lack} 堂`} /> : <Pill tone="success" label="出夠了" />}
                    />
                  ))}
                </Card>
              </Section>
            ) : data.found?.length ? null : (
              <EmptyState icon="chatbubbles-outline" title={late ? `找不到「${late}」` : "還沒有可以出題的課"} body={late ? undefined : "課程要有逐字稿，講師的獎銜也要到「安全把關」設的那一級。"} />
            )}
          </>
        )
      }
    </AskScreen>
  );
}
/** 搖一搖抽扭蛋：多用力、搖多久才抽。拿真的手機試過再調。 */
function Shake({ hard, sec, change }: { hard: number; sec: number; change: Change }) {
  const [now, setNow] = useState({ hard, sec });
  const other = now.hard !== hard || now.sec !== sec;
  return (
    <FormBlock title="搖一搖" say={`${SHAKE_SAY[now.hard - 1]}，連續搖 ${now.sec} 秒`}>
      <Stepper label="搖一搖要多用力" hint="太容易抽到就調高，搖很久都沒反應就調低" value={now.hard} min={1} max={SHAKE_SAY.length} say={(n) => SHAKE_SAY[n - 1]!} onChange={(x) => setNow({ ...now, hard: x })} />
      <Stepper label="要連續搖幾秒才抽" hint="中間停下來會重新算，不小心碰到不會抽" value={now.sec} min={SHAKE_SEC[0]} max={SHAKE_SEC[1]} step={0.5} unit=" 秒" onChange={(x) => setNow({ ...now, sec: x })} />
      {other ? <Button size="small" label="儲存" onPress={() => void change({ shakeHard: now.hard, shakeSec: now.sec })} /> : null}
    </FormBlock>
  );
}
const GACHA_KEYS = ["eggs", "tapBoom", "tapGap", "tapGift", "tapPer", "tapGive", "tapDay", "tapRank", "tapTop", "rankGift", "rank1", "rank2", "rank3"] as const;
type Eggy = Pick<AskRules, (typeof GACHA_KEYS)[number]>;
/** 放幾顆蛋、連點怎麼算、送幾次問 AI（杜杜龍 2027-01-01）：改好按儲存才生效。 */
function Eggs({ v, change }: { v: AskRules; change: Change }) {
  const { sp } = useTheme();
  const was = Object.fromEntries(GACHA_KEYS.map((k) => [k, v[k]])) as Eggy;
  const [now, setNow] = useState(was);
  const put = (x: Partial<Eggy>) => setNow({ ...now, ...x });
  const row = (key: keyof typeof GACHA_RANGE, label: string, unit: string, hint?: string, step = 1) => <Stepper label={label} hint={hint} value={now[key]} min={GACHA_RANGE[key][0]} max={GACHA_RANGE[key][1]} step={step} unit={unit} onChange={(n) => put({ [key]: n })} />;
  const other = GACHA_KEYS.some((k) => now[k] !== was[k]);
  return (
    <FormBlock title="扭蛋顆數、連點送次數、排行榜" say={`${now.eggs} 顆；${now.tapGift ? `連點 ${now.tapPer} 下送 ${now.tapGive} 次，一天最多 ${now.tapDay} 次` : "連點不送次數"}`}>
      {row("eggs", "畫面上放幾顆扭蛋", "顆", "越多顆，每一顆會小一點")}
      {row("tapBoom", "連點幾下放一次煙火", "下")}
      {row("tapGap", "隔幾秒以內算連續點", "秒", "點得慢的人容易斷掉，就調高一點", 0.1)}
      <SwitchRow label="連點送問 AI 次數" sub={now.tapGift ? `連點 ${now.tapPer} 下送 ${now.tapGive} 次，${now.tapPer * 2} 下一共送 ${now.tapGive * 2} 次，這樣一直加；一個人一天最多送 ${now.tapDay} 次` : "關著：連點只有好玩的效果，不送次數"} value={now.tapGift} onChange={(tapGift) => put({ tapGift })} />
      {now.tapGift ? (
        <>
          {row("tapPer", "連點幾下送一次", "下")}
          {row("tapGive", "一次送幾次", "次")}
          {row("tapDay", "一個人一天最多送", "次", "送的次數當天用完才會用到，沒用完的會留著")}
        </>
      ) : null}
      <SwitchRow label="連點排行榜" sub={now.tapRank ? "扭蛋上面看得到這一週誰點最多，每週一重新開始；點過的人都會上榜" : "關著：扭蛋上面不會出現排行榜"} value={now.tapRank} onChange={(tapRank) => put({ tapRank })} />
      {now.tapRank ? (
        <>
          {row("tapTop", "排行榜列前幾名", "名")}
          <SwitchRow label="每週前三名送問 AI 次數" sub={now.rankGift ? `每週一自動送，沒用完的會留著；一週一共最多送 ${now.rank1 + now.rank2 + now.rank3} 次` : "關著：只有名次，不送次數"} value={now.rankGift} onChange={(rankGift) => put({ rankGift })} />
          {now.rankGift ? (
            <>
              {row("rank1", "第一名送幾次", "次")}
              {row("rank2", "第二名送幾次", "次")}
              {row("rank3", "第三名送幾次", "次")}
            </>
          ) : null}
        </>
      ) : null}
      {other ? (
        <View style={{ flexDirection: "row", gap: sp(8) }}>
          <Button size="small" variant="secondary" label="不改了" onPress={() => setNow(was)} />
          <Button size="small" label="儲存" onPress={() => void change(now)} />
        </View>
      ) : null}
    </FormBlock>
  );
}
/** 扭蛋的音樂、音效預設多大聲：兩個分開，邊拉邊聽，按儲存才生效。 */
function Loud({ song, sfx, change }: { song: number; sfx: number; change: Change }) {
  const { sp } = useTheme();
  const [now, setNow] = useState({ song, sfx });
  const [sound] = useState(createSound);
  const [on, setOn] = useState(false);
  // 試聽時網站自己的背景音樂先讓開。
  useQuiet(on);
  useEffect(() => sound.volume({ song: now.song / 100, sfx: now.sfx / 100 }), [sound, now]);
  useEffect(() => sound.music(on), [sound, on]);
  useEffect(() => () => sound.stop(), [sound]);
  const other = now.song !== song || now.sfx !== sfx;
  const toStep = (x: number): number => Math.round((x * VOLUME.max) / VOLUME.step) * VOLUME.step;
  const mute = !usePrefs().sound;
  const row = (key: "song" | "sfx", label: string, button: ReactNode) => (
    <View>
      <View style={{ flexDirection: "row", alignItems: "center", gap: sp(8) }}>
        <Text variant="callout" bold style={{ flex: 1 }}>{`${label}　${now[key] ? `${now[key]}%` : "沒有聲音"}`}</Text>
        {button}
      </View>
      <Slider label={label} value={now[key] / VOLUME.max} valueText={`${now[key]}%`} step={VOLUME.step / VOLUME.max} onDrag={(x) => setNow({ ...now, [key]: toStep(x) })} onChange={(x) => setNow({ ...now, [key]: toStep(x) })} />
    </View>
  );
  return (
    <FormBlock title="扭蛋的音量" say={`音樂 ${now.song}%、音效 ${now.sfx}%`}>
      {row("song", "扭蛋音樂的音量", <Button size="small" variant="secondary" icon={on ? "stop" : "play"} label={on ? "停止" : "試聽"} onPress={() => setOn(!on)} />)}
      {row("sfx", "扭蛋音效的音量", <Button size="small" variant="secondary" icon="play" label="試聽" disabled={mute} why={mute ? "現在是靜音，先按右上角的喇叭打開聲音" : undefined} onPress={() => sound.play("open")} />)}
      <Text variant="caption" tone="muted">
        {`大家進扭蛋時的音量。音效 100% 是現在的大小；建議音樂 ${ASK_RULES.songVol}%、音效 ${ASK_RULES.sfxVol}%。`}
      </Text>
      {other ? (
        <View style={{ flexDirection: "row", gap: sp(8) }}>
          <Button size="small" variant="secondary" label="不改了" onPress={() => setNow({ song, sfx })} />
          <Button size="small" label="儲存" onPress={() => void change({ songVol: now.song, sfxVol: now.sfx })} />
        </View>
      ) : null}
    </FormBlock>
  );
}
/** 每一堂至少幾題：先看改了要多花多少，按儲存才生效。 */
function Least({ least, on, change, done }: { least: number; on: boolean; change: Change; done: () => unknown }) {
  const { sp } = useTheme();
  const [n, setN] = useState(least);
  const late = useLate(String(n));
  const other = n !== least;
  const { data } = useApi<AskQHome>(other ? withQuery(QS_AT, { least: late }) : null, { fresh: 0 });
  return (
    <FormBlock title="出幾題" say={`每一堂至少 ${n} 題`}>
      <Stepper label="每一堂至少幾題" hint="內容比較短的課，AI 試過還是不夠就停，不會硬湊" value={n} min={ASK_LEAST[0]} max={ASK_LEAST[1]} unit="題" onChange={setN} />
      {other ? (
        <View style={{ gap: sp(8) }}>
          <Text bold>{!data || late !== String(n) ? "算一下要多少…" : data.lack.talks ? `改成 ${n} 題：${bill(data)}${on ? "，儲存就會開始出" : ""}` : `改成 ${n} 題：每一堂都夠了，不用再出`}</Text>
          <View style={{ flexDirection: "row", gap: sp(8) }}>
            <Button size="small" variant="secondary" label="不改了" onPress={() => setN(least)} />
            <Button size="small" label="儲存" disabled={!data || late !== String(n)} onPress={() => void change({ least: n }).then(() => done())} />
          </View>
        </View>
      ) : null}
    </FormBlock>
  );
}
