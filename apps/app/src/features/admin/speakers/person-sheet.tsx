/** 上台的一位：看個人頁、認成會員、改名字和獎銜、傳統職業、人物照、問 AI、和另一位合併。每一步都能復原。 */
import { useState } from "react";
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { Avatar, BottomSheet, EditSheet, Field, flashText, lazyPart, Select, SheetRow, SwitchRow, Text } from "@kit/ui";
import { SPEAKER_NAME, SPEAKER_TITLE, type SpeakerList, type SpeakerRow } from "@shared/people.ts";
import { PersonPick } from "../parts/person-pick.tsx";
import { send } from "./act.ts";
import { alike, countText, linkText, pick, splitNames, whyNot } from "./say.ts";

const PersonPhotos = lazyPart(() => import("../../people/photos"));
type Step = "edit" | "link" | "photos" | "merge";

export default function PersonSheet({ x, list, onClose }: { x: SpeakerRow; list: SpeakerList; onClose: () => void }) {
  const { sp } = useTheme();
  const [step, setStep] = useState<Step | null>(null);
  const back = () => setStep(null);
  const link = (member: string | null) => send("PUT", `/${x.id}/member`, { member });
  return (
    <BottomSheet title={x.name} subtitle={linkText(x)} onClose={onClose}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: sp(12) }}>
        <Avatar name={x.name} src={x.pic} size={64} />
        <View style={{ flex: 1 }}>
          <Text variant="callout" tone="muted">
            {countText(x)}
          </Text>
          {x.others.length ? (
            <Text variant="callout" tone="muted">
              其他寫法：{x.others.join("、")}
            </Text>
          ) : null}
        </View>
      </View>
      <View>
        <SheetRow icon="ph-user-circle-bold" title="看他的個人頁" href={x.path} />
        <SheetRow icon="ph-link-bold" title={x.member ? "換一位會員" : "認成哪一位會員"} subtitle={x.member ? `現在是 ${x.member.name}` : "獎銜、中心、訂閱、聊天都會跟著會員資料"} onPress={() => setStep("link")} />
        {x.member ? <SheetRow icon="ph-link-break-bold" title="解除，先不認" subtitle="上台的紀錄和照片都留著" onPress={() => void link(null)} /> : null}
        <SheetRow icon="create-outline" title="名字、獎銜、傳統職業" subtitle="改了名字，每一筆教材跟著換" onPress={() => setStep("edit")} />
        <SheetRow icon="image-outline" title="人物照" count={x.photos || null} subtitle="全站的頭像會一張一張輪流換" onPress={() => setStep("photos")} />
        <SheetRow icon="git-merge-outline" title="和另一位合併" subtitle="同一個人有兩種寫法時用" onPress={() => setStep("merge")} />
        {x.member ? null : <SheetRow icon="book-outline" title={x.book ? "看他在人名簿上的資料" : "人名簿"} href={x.book ? `/admin/book?id=${x.id}` : "/admin/book"} />}
      </View>
      <SwitchRow
        label="可以問 AI"
        sub="AI 照他講過的逐字稿回答。關掉以後，個人頁就沒有那一塊"
        value={!x.askOff}
        onChange={(on) => void send("PUT", `/${x.id}`, { askOff: !on })}
      />
      {step === "edit" ? <Edit x={x} ranks={list.ranks} onClose={back} /> : null}
      {step === "photos" ? (
        <BottomSheet title={`${x.name}的人物照`} onClose={back}>
          <PersonPhotos person={x.id} />
        </BottomSheet>
      ) : null}
      {step === "link" ? (
        <BottomSheet title={`「${x.name}」是哪一位會員`} tall onClose={back}>
          <Link x={x} onDone={back} link={link} />
        </BottomSheet>
      ) : null}
      {step === "merge" ? (
        <BottomSheet title={`和「${x.name}」是同一個人`} tall onClose={back}>
          <Merge x={x} list={list.items} onDone={onClose} />
        </BottomSheet>
      ) : null}
    </BottomSheet>
  );
}
function Link({ x, link, onDone }: { x: SpeakerRow; link: (member: string) => Promise<boolean>; onDone: () => void }) {
  return (
    <PersonPick
      autoFocus
      label="打他在會員資料上的名字"
      onPick={(p) => {
        if (p.id === x.member?.id) return flashText("現在就是這一位", "plain");
        void link(p.id).then((ok) => ok && onDone());
      }}
    />
  );
}
function Edit({ x, ranks, onClose }: { x: SpeakerRow; ranks: SpeakerList["ranks"]; onClose: () => void }) {
  const was = { name: x.name, others: x.others.join("、"), rank: x.rank, title: x.title };
  const [v, setV] = useState(was);
  const dirty = (Object.keys(was) as (keyof typeof was)[]).some((k) => v[k].trim() !== was[k]);
  const save = async () => {
    if (!(await send("PUT", `/${x.id}`, { name: v.name.trim(), others: splitNames(v.others), rank: v.rank, title: v.title.trim() }))) throw new Error("");
  };
  return (
    <EditSheet title="名字、獎銜、傳統職業" subtitle={x.name} dirty={dirty} why={v.name.trim() ? undefined : "請輸入名字"} onSave={save} onClose={onClose}>
      <Field label="名字" value={v.name} onChange={(name) => setV({ ...v, name })} max={SPEAKER_NAME} hint="改了以後，舊的寫法會自動留在「其他寫法」，以前的教材照樣認得他。" />
      <Field label="其他寫法" value={v.others} onChange={(others) => setV({ ...v, others })} placeholder="例如：王小明老師、小明" hint="教材上寫過的別種寫法，用頓號分開。" />
      <Select label="預設的獎銜" value={v.rank || null} options={ranks.map((r) => ({ key: r.code, label: r.name }))} placeholder={x.member ? "照會員資料" : "沒有獎銜"} onChange={(rank) => setV({ ...v, rank })} onClear={v.rank ? () => setV({ ...v, rank: "" }) : undefined} />
      <Field label="預設的傳統職業" value={v.title} onChange={(title) => setV({ ...v, title })} max={SPEAKER_TITLE} hint="新增教材時自動帶出來；以前上台的紀錄不會變。" />
    </EditSheet>
  );
}
/** 先選是哪一位，再選留哪一個名字。 */
function Merge({ x, list, onDone }: { x: SpeakerRow; list: SpeakerRow[]; onDone: () => void }) {
  const { sp } = useTheme();
  const [q, setQ] = useState("");
  const [other, setOther] = useState<SpeakerRow | null>(null);
  const rows = q.trim() ? pick(list, "all", q).filter((y) => y.id !== x.id) : alike(x, list);
  const merge = (from: SpeakerRow, into: SpeakerRow) => void send("POST", `/${from.id}/merge`, { into: into.id }).then((ok) => ok && onDone());
  if (other)
    return (
      <View style={{ gap: sp(6) }}>
        <Text>兩位的教材、照片、寫法都會放在一起。留哪一個名字？</Text>
        {[
          [other, x],
          [x, other],
        ].map(([from, into]) => (
          <SheetRow key={into!.id} leading={<Avatar name={into!.name} src={into!.pic} size={42} />} title={`留「${into!.name}」`} subtitle={`「${from!.name}」變成他的其他寫法`} onPress={() => merge(from!, into!)} />
        ))}
        <SheetRow icon="arrow-back" title="重新選" onPress={() => setOther(null)} />
      </View>
    );
  return (
    <View style={{ gap: sp(8) }}>
      <Field kind="search" value={q} onChange={setQ} placeholder="找另一位上台的人" />
      <Text variant="callout" tone="muted">
        {q.trim() ? (rows.length ? "選一位" : "找不到這一位") : rows.length ? "名字有點像的，先列在這裡" : "沒有名字很像的，打名字找找看"}
      </Text>
      {rows.slice(0, 40).map((y) => (
        <SheetRow key={y.id} leading={<Avatar name={y.name} src={y.pic} size={42} />} title={y.name} subtitle={`${linkText(y)}・${countText(y)}`} why={whyNot(x, y)} onPress={() => setOther(y)} />
      ))}
    </View>
  );
}
