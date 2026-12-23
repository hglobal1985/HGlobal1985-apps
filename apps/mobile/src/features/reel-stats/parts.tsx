/** 短影音成效的各個區塊（杜杜龍 2026-12-22）：兩種樣式共用同一份，只是排法和外觀不同。 */
import { useState, type ReactNode } from "react";
import { Pressable, Text, View } from "react-native";
import { PLAT_NAME, REC_WHO, REEL_PLATS, startView, STAT_PERIODS, STAT_WHO, type ReelPlat, type StartNums, type StatBar, type StatWho } from "@/api/client";
import { VideoRow } from "@/features/reel-rec/parts";
import { Btn, Card, Head, Layer, Meter, Segs, T, Tag, Toggle, usePal } from "@/features/skin/kit";
import { RANKS, rankOf, type Stats } from "./use-stats";

const num = (n: number) => n.toLocaleString("en-US");
/** 五個要放在同一列：名稱用短的。 */
const WHO_ALL: { key: StatWho | "all"; label: string }[] = [{ key: "all", label: "大家" }, { key: "non", label: "非安麗" }, { key: "guest", label: "訪客" }, { key: "con", label: "消費者" }, { key: "biz", label: "經營者" }];

export function Filters({ s }: { s: Stats }) {
  return (
    <View style={{ gap: 8 }}>
      <Segs label="期間" items={STAT_PERIODS} value={s.days} onPick={s.setDays} />
      <Segs label="身分" items={WHO_ALL} value={s.who} onPick={s.setWho} />
    </View>
  );
}

/** 一句話結論。 */
export function Headline({ s, size = 34 }: { s: Stats; size?: number }) {
  const p = usePal();
  const { best, worst, total } = s.view;
  const who = s.who === "all" ? "大家" : STAT_WHO.find((w) => w.key === s.who)!.label;
  const style = { fontSize: size, lineHeight: Math.round(size * 1.42), fontWeight: "900", color: p.statInk } as const;
  const under = (t: string, c: string) => <Text style={{ textDecorationLine: "underline", textDecorationColor: c, textDecorationThickness: 5, textUnderlineOffset: 7 } as object}>{t}</Text>;
  if (!total.shows) return <Text style={style}>這段時間{s.who === "all" ? "" : `${who}`}還沒有人滑短影音。</Text>;
  if (!best) return <Text style={style}>{who}滑過 {num(total.shows)} 支，還太少，再累積一陣子才看得準。</Text>;
  return (
    <Text style={style} accessibilityRole="header">
      {who}最愛看{under(best.name, p.statGood)}
      {worst ? <>，最常滑走{under(worst.name, p.statBad)}</> : null}。
    </Text>
  );
}

/** 重點數字。 */
export function Kpis({ s }: { s: Stats }) {
  const p = usePal();
  const t = s.view.total;
  const pc = (a: number) => (t.shows ? `${Math.round((a / t.shows) * 100)}%` : "–");
  const items: [string, string][] = [
    ["滑過", `${num(t.shows)} 支`],
    ["3 秒內滑走", pc(t.skips)],
    ["看完一整段", pc(t.fulls)],
    ["平均看", t.shows ? `${Math.round(t.secs / t.shows)} 秒` : "–"],
    ["點看完整版", `${num(t.opens)} 次`],
    ["按讚", `${num(Math.max(0, t.likes))} 個`],
  ];
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", rowGap: 14 }}>
      {items.map(([k, v]) => (
        <View key={k} style={{ width: "33.33%" }}>
          <T size={14} color={p.statInk} style={{ opacity: 0.75 }}>{k}</T>
          <T size={24} w="800" color={p.statInk}>{v}</T>
        </View>
      ))}
    </View>
  );
}

/** 各色的比例（看完一整段／3 秒內滑走）。 */
export function ColorBars({ s, bare }: { s: Stats; bare?: boolean }) {
  const p = usePal();
  const [by, setBy] = useState<"full" | "skip">("full");
  const { best, worst } = s.view;
  const bars = [...s.view.bars].sort((a, b) => b[by] - a[by]);
  const color = (b: StatBar) => (b.key === best?.key ? p.statGood : b.key === worst?.key ? p.statBad : p.statInk);
  const body = (
    <>
      <View style={{ flexDirection: "row", gap: 8 }}>
        <Tag label="看完一整段" on={by === "full"} onPress={() => setBy("full")} />
        <Tag label="3 秒內滑走" on={by === "skip"} onPress={() => setBy("skip")} />
      </View>
      {bars.map((b) => (
        <View key={b.key} style={{ gap: 6 }}>
          <View style={{ flexDirection: "row", alignItems: "baseline", gap: 8 }}>
            <T size={19} w="800" color={p.statInk} lines={1} style={{ flexShrink: 1 }}>{b.name}</T>
            <T size={13} color={p.statInk} style={{ opacity: 0.7, flex: 1 }}>滑到 {num(b.n.shows)} 次</T>
            <T size={19} w="800" color={p.statInk}>{b[by]}%</T>
          </View>
          <Meter pct={b[by]} color={color(b)} track={p.statTrack} h={16} />
        </View>
      ))}
      {!bars.length ? <T size={15} color={p.statInk}>還沒有紀錄</T> : null}
    </>
  );
  return bare ? <View style={{ gap: 14 }}>{body}</View> : <Section title="每一色的反應">{body}</Section>;
}

/** 建議：要不要把某一色調多或調少。 */
export function Tip({ s }: { s: Stats }) {
  const p = usePal();
  const t = s.view.tip;
  if (!t) return null;
  const who = REC_WHO.find((w) => w.key === t.who)!;
  return (
    <Card>
      <T size={20} w="800">要不要把{who.short}的「{t.name}」改成「{t.less ? "少一點" : "多一點"}」？</T>
      <T size={18} w="700">每 100 支從 {t.from} 變 {t.to}。</T>
      <T size={15} color={p.sub}>{t.why}</T>
      <View style={{ flexDirection: "row", gap: 10 }}>
        <Btn flex={1} kind="soft" label="先不要" disabled={s.busy} onPress={() => void s.answer(t.key, false)} />
        <Btn flex={1.4} label="好，改" busy={s.busy} onPress={() => void s.answer(t.key, true)} />
      </View>
    </Card>
  );
}

export function Section({ title, note, children, right }: { title: string; note?: string; children: ReactNode; right?: ReactNode }) {
  const p = usePal();
  return (
    <Card>
      <Head title={title} right={right} />
      {note ? <T size={14} color={p.sub}>{note}</T> : null}
      {children}
    </Card>
  );
}

/** 排行榜：最常滑走（預設）、最多人看完、最常重看、最常點看完整版、最多讚、滑到最多次。 */
export function Ranking({ s }: { s: Stats }) {
  const p = usePal();
  const [key, setKey] = useState("skip");
  const [n, setN] = useState(5);
  const r = RANKS.find((x) => x.key === key)!;
  const list = rankOf(s.view.lines, r);
  return (
    <Section title={r.label} note={r.hint}>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>{RANKS.map((x) => <Tag key={x.key} label={x.label} on={x.key === key} onPress={() => (setKey(x.key), setN(5))} />)}</View>
      <View>
        {list.slice(0, n).map((x, i) => {
          const w = s.weights[x.video.id] ?? 1;
          return (
            <View key={x.video.id} style={{ borderBottomWidth: 1, borderColor: p.line, paddingBottom: key === "skip" ? 12 : 0 }}>
              <VideoRow v={x.video} no={i + 1} group={x.group} note={r.say(x.n)} bare right={<T size={22} w="800" color={key === "skip" ? p.bad : p.ink} right style={{ minWidth: 52 }}>{x.v}{r.pct ? "%" : ""}</T>} />
              {key === "skip" ? (
                <View style={{ flexDirection: "row", gap: 8, paddingLeft: 38 }}>
                  {w !== 1 ? (
                    <>
                      <T size={15} w="700" color={p.sub} style={{ flex: 1, alignSelf: "center" }}>{w === 0 ? "不會再出現了" : "以後會少出現"}</T>
                      <Btn small kind="soft" label="復原" onPress={() => void s.weigh(x.video.id, 1)} />
                    </>
                  ) : (
                    <>
                      <Btn small flex={1} kind="soft" label="少出現" onPress={() => void s.weigh(x.video.id, 0.3)} />
                      <Btn small flex={1} kind="bad" label="不要出現" onPress={() => void s.weigh(x.video.id, 0)} />
                    </>
                  )}
                </View>
              ) : null}
            </View>
          );
        })}
        {!list.length ? <T size={16} color={p.sub}>{s.view.total.shows ? (r.pct ? "同一支要滑到 5 次以上才列進來，現在還沒有。" : "這段時間還沒有。") : "這段時間還沒有紀錄。"}</T> : null}
      </View>
      {list.length > n ? <Btn small kind="soft" label={`再看 10 支（還有 ${list.length - n} 支）`} onPress={() => setN(n + 10)} /> : null}
    </Section>
  );
}

/** 滑到第幾秒離開。 */
export function Leave({ s }: { s: Stats }) {
  const p = usePal();
  const all = s.view.total.shows;
  return (
    <Section title="看到第幾秒就滑走" note="每 100 次滑到，大約有幾次在這時候離開">
      {s.view.leave.map((x, i) => {
        const v = all ? Math.round((x.n / all) * 100) : 0;
        return (
          <View key={x.label} style={{ flexDirection: "row", alignItems: "center", gap: 12, minHeight: 34 }}>
            <T size={15} style={{ width: 92 }}>{x.label}</T>
            <View style={{ flex: 1 }}><Meter pct={v} color={i === 0 ? p.bad : i === 4 ? p.good : p.blue} /></View>
            <T size={16} w="800" right style={{ width: 34 }}>{v}</T>
          </View>
        );
      })}
    </Section>
  );
}

/**
 * 幾秒開始播（杜杜龍 2026-12-23：很多 iPhone 會員反應瓢蟲轉很久）：分 iPhone、安卓、iPad、電腦看，改版後有沒有變快一看就知道。
 * 不分身分（會員、訪客都算），上方的身分篩選不影響這一塊。
 */
export function Starts({ s }: { s: Stats }) {
  const p = usePal();
  const [plat, setPlat] = useState<ReelPlat>("iphone");
  const v = startView(s.starts, plat);
  const avg = (x: StartNums) => (x.n ? `${Math.round((x.secs / x.n) * 10) / 10} 秒` : "–");
  const n = v.next;
  const all = n.n + n.fails;
  const bars: [string, number, string][] = [
    ["1 秒內", n.b1, p.good],
    ["1～2 秒", n.b2, p.good],
    ["2～4 秒", n.b4, p.blue],
    ["4～8 秒", n.b8, p.bad],
    ["超過 8 秒", n.n - n.b1 - n.b2 - n.b4 - n.b8, p.bad],
    ["等不到就滑走", n.fails, p.bad],
  ];
  const name = new Map(s.videos.map((x) => [x.id, x]));
  return (
    <Section title="影片幾秒開始播" note="從滑到這一支，到影片真的開始動，等了多久">
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>{REEL_PLATS.map((x) => <Tag key={x} label={PLAT_NAME[x]} on={x === plat} onPress={() => setPlat(x)} />)}</View>
      {all || v.first.n || v.first.fails ? (
        <>
          <View style={{ flexDirection: "row" }}>
            {([["滑到下一支", avg(n)], ["剛打開第一支", avg(v.first)], ["等不到就滑走", `${num(n.fails + v.first.fails)} 次`]] as const).map(([k, x]) => (
              <View key={k} style={{ flex: 1 }}>
                <T size={14} color={p.sub}>{k}</T>
                <T size={22} w="800">{x}</T>
              </View>
            ))}
          </View>
          {all ? bars.map(([k, x, color]) => {
            const pct = Math.round((x / all) * 100);
            return (
              <View key={k} style={{ flexDirection: "row", alignItems: "center", gap: 12, minHeight: 34 }}>
                <T size={15} style={{ width: 96 }}>{k}</T>
                <View style={{ flex: 1 }}><Meter pct={pct} color={color} /></View>
                <T size={16} w="800" right style={{ width: 46 }}>{pct}%</T>
              </View>
            );
          }) : null}
          {v.slowest.length ? <T size={16} w="700">最慢的幾支</T> : null}
          {v.slowest.map((x, i) => (name.has(x.id) ? <VideoRow key={x.id} v={name.get(x.id)!} no={i + 1} note={`播 ${x.n} 次${x.fails ? `，等不到 ${x.fails} 次` : ""}`} right={<T size={18} w="800" right style={{ minWidth: 58 }}>{x.n ? `${x.avg} 秒` : "–"}</T>} /> : null))}
        </>
      ) : (
        <T size={15} color={p.sub}>這段時間還沒有{PLAT_NAME[plat]}的紀錄。</T>
      )}
    </Section>
  );
}

/** 標籤排行（品牌、分類、系列、關鍵字）。 */
export function TagRank({ s }: { s: Stats }) {
  const p = usePal();
  const [by, setBy] = useState<"skip" | "full">("skip");
  const list = s.view.tags.filter((t) => t.name).sort((a, b) => b[by] - a[by] || b.n.shows - a.n.shows).slice(0, 8);
  return (
    <Section title="標籤排行" note="品牌、分類、系列、關鍵字一起比；滑到 20 次以上才列">
      <View style={{ flexDirection: "row", gap: 8 }}>
        <Tag label="最常滑走" on={by === "skip"} onPress={() => setBy("skip")} />
        <Tag label="最多人看完" on={by === "full"} onPress={() => setBy("full")} />
      </View>
      {list.map((t) => (
        <View key={t.key} style={{ flexDirection: "row", alignItems: "center", gap: 12, minHeight: 36 }}>
          <T size={16} w="700" lines={1} style={{ width: 118 }}>{t.name}</T>
          <View style={{ flex: 1 }}><Meter pct={t[by]} color={by === "skip" ? p.bad : p.good} /></View>
          <T size={16} w="800" right style={{ width: 46 }}>{t[by]}%</T>
        </View>
      ))}
      {!list.length ? <T size={15} color={p.sub}>紀錄還不夠多</T> : null}
    </Section>
  );
}

/** 直條圖：按一根（或滑鼠移上去）看那一根的數字；一開始停在最高的那一根。 */
function Cols({ data, marks }: { data: { label: string; n: number }[]; marks: (i: number) => string }) {
  const p = usePal();
  const [at, setAt] = useState<number | null>(null);
  const top = Math.max(1, ...data.map((d) => d.n));
  const i = at !== null && at < data.length ? at : data.findIndex((d) => d.n === top);
  const cur = data[i];
  return (
    <View style={{ gap: 6 }}>
      <T size={17} w="700">{cur ? `${cur.label}：${num(cur.n)} 支` : "還沒有紀錄"}</T>
      <View style={{ flexDirection: "row", alignItems: "flex-end", height: 120, gap: data.length > 40 ? 1 : 2, borderBottomWidth: 1, borderColor: p.line }}>
        {data.map((d, k) => (
          <Pressable key={k} accessibilityLabel={`${d.label} ${d.n} 支`} onPress={() => setAt(k)} onHoverIn={() => setAt(k)} style={{ flex: 1, height: 120, justifyContent: "flex-end" }}>
            <View style={{ height: d.n ? Math.max(3, (d.n / top) * 112) : 0, borderTopLeftRadius: 4, borderTopRightRadius: 4, backgroundColor: k === i ? p.ink : p.blue }} />
          </Pressable>
        ))}
      </View>
      <View style={{ flexDirection: "row" }}>
        {data.map((_, k) => {
          const m = marks(k);
          return <View key={k} style={{ flex: 1, alignItems: "center" }}>{m ? <View style={{ width: 48, alignItems: "center" }}><T size={12} color={p.sub}>{m}</T></View> : null}</View>;
        })}
      </View>
    </View>
  );
}
const hourText = (h: number) => `${h < 5 ? "凌晨" : h < 11 ? "早上" : h < 13 ? "中午" : h < 18 ? "下午" : "晚上"} ${h % 12 || 12} 點`;
export const Hours = ({ s }: { s: Stats }) => (
  <Section title="什麼時候在滑" note="台灣時間，按一根看數字">
    <Cols data={s.view.hours.map((n, h) => ({ label: hourText(h), n }))} marks={(h) => (h % 6 === 0 && h ? `${h} 點` : "")} />
  </Section>
);
export function Daily({ s }: { s: Stats }) {
  const d = s.view.daily;
  const every = Math.max(1, Math.ceil(d.length / 5));
  const md = (day: string) => `${Number(day.slice(5, 7))}/${Number(day.slice(8, 10))}`;
  return (
    <Section title="每天滑幾支">
      <Cols data={d.map((x) => ({ label: md(x.day), n: x.shows }))} marks={(i) => (d[i] && i % every === Math.floor(every / 2) ? md(d[i]!.day) : "")} />
    </Section>
  );
}

/** 設定的和真的出現的差多少。 */
export function Mix({ s }: { s: Stats }) {
  const p = usePal();
  const m = s.view.mix;
  return (
    <Section title="設定的，和真的出現的" note={m ? "每 100 支：左邊是你設定的，右邊是這段時間真的出現的" : undefined}>
      {m ? m.map((x) => (
        <View key={x.id} style={{ flexDirection: "row", alignItems: "center", gap: 10, minHeight: 38, borderBottomWidth: 1, borderColor: p.line }}>
          <View style={{ width: 16, height: 16, borderRadius: 5, backgroundColor: x.color }} />
          <T size={16} w="600" lines={1} style={{ flex: 1, minWidth: 0 }}>{x.name}</T>
          <T size={16} right style={{ width: 40 }}>{x.want}</T>
          <T size={18} w="800" right style={{ width: 44 }}>{x.got}</T>
        </View>
      )) : <T size={15} color={p.sub}>{s.who === "all" ? "在最上面選一種身分，就能比較。" : "這種身分的紀錄還不夠多。"}</T>}
      {m ? <T size={14} color={p.sub}>設定改過不久，會有一段時間對不上，是正常的。</T> : null}
    </Section>
  );
}

/** 還沒出現過的影片。 */
export function Never({ s, onOpen }: { s: Stats; onOpen: () => void }) {
  const n = s.view.never.length;
  if (!n) return null;
  return (
    <Section title="還沒出現過的影片" right={<Btn small kind="soft" label="看清單" onPress={onOpen} />}>
      <T size={30} w="800">{num(n)} 支</T>
    </Section>
  );
}
export function NeverList({ s, onClose }: { s: Stats; onClose: () => void }) {
  const [n, setN] = useState(40);
  const list = s.view.never;
  return (
    <Layer title="還沒出現過的影片" onClose={onClose}>
      <View>{list.slice(0, n).map((v) => <VideoRow key={v.id} v={v} />)}</View>
      {list.length > n ? <Btn kind="soft" label={`再看 40 支（還有 ${list.length - n} 支）`} onPress={() => setN(n + 40)} /> : null}
    </Layer>
  );
}

/** 怎麼算的＋要不要把管理員自己滑的算進來。 */
export function HowCounted({ s }: { s: Stats }) {
  const p = usePal();
  return (
    <Card>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <View style={{ flex: 1 }}>
          <T size={17} w="700">把管理員自己滑的也算進來</T>
          <T size={14} color={p.sub}>你測試時滑很多，平常先不算，數字才準</T>
        </View>
        <Toggle label="把管理員自己滑的也算進來" on={s.withAdm} onPress={() => s.setWithAdm(!s.withAdm)} />
      </View>
      <T size={14} color={p.sub}>「看完一整段」＝這支短影音的片段看到九成以上。每 10 分鐘更新一次{s.since ? `，從 ${Number(s.since.slice(5, 7))}/${Number(s.since.slice(8, 10))} 開始有紀錄` : ""}。</T>
    </Card>
  );
}
