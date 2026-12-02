import { router } from "expo-router";
import { useState } from "react";
import { Text, View } from "react-native";
import type { ActivityCard } from "@homework/contract";
import { api } from "@/api/client";
import { dateOnly, leftText, parseTw, shortDue } from "@/format";
import { LevelBadge } from "@/farm/fx-game";
import { useData, useSession } from "@/state/session";
import { Btn, Chip, Empty, Field, flash, flashError, Loading, Note, Progress, Screen, Sheet, T } from "@/kit";
import { Bob } from "@/farm/anim";
import { F } from "@/farm/palette";
import { setFarmTheme, ThemeScope } from "@/farm/themes";
import { Tour } from "@/farm/tour";
import { CoinBadge, FarmBanner, FarmPanel, Mci } from "@/farm/ui";

export default function Home() {
  const { me } = useSession();
  const { data, loading, error } = useData<ActivityCard[]>("/home");
  const [adding, setAdding] = useState(false);
  return (
    <Screen title="我的作業" back={false} right={me?.superAdmin ? <Btn small flex={false} label="＋新增作業" onPress={() => setAdding(true)} /> : undefined}>
        <FarmBanner title="我的作業農場" sub="種下作業，收成成長" />
        <Tour />
        {loading && !data ? <Loading /> : null}
        {error && !data ? <Note tone="bad">{error}</Note> : null}
        {data && !data.length ? <Empty title="目前沒有作業" note="請點作業管理員給你的加入連結，加入後就會出現在這裡。" /> : null}
        {data?.map((a) => <ThemeScope key={a.id} theme={a.theme}><ActivityHero a={a} /></ThemeScope>)}
      <NewActivity open={adding} onClose={() => setAdding(false)} onDone={(id) => { setAdding(false); router.push(`/manage/${id}`); }} />
    </Screen>
  );
}

function ActivityHero({ a }: { a: ActivityCard }) {
  // 點進這份作業前先換成它的風格，畫面不會先閃一下別的風格
  const open = () => {
    setFarmTheme(a.theme);
    router.push(`/activity/${a.id}`);
  };
  const teacher = a.role !== "student";
  if (a.pending)
    return (
      <FarmPanel>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Bob><Mci name="timer-sand" size={26} color={F.goldDark} /></Bob>
          <T bold>{a.title}</T>
        </View>
        <Note tone="wait">已送出加入申請，小屋還在興建（等管理員核准）。核准後會通知你。</Note>
      </FarmPanel>
    );
  return (
    <FarmPanel tone="wood" onPress={open}>
      <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 8 }}>
        <View style={{ flex: 1 }}>
          <T small muted>{[dateOnly(a.startsOn), dateOnly(a.endsOn)].filter(Boolean).join(" – ")}</T>
          <Text style={{ color: F.text, fontSize: 20, fontWeight: "800" }}>{a.title}</Text>
        </View>
        <Chip tone="gold" label={a.status === "draft" ? "草稿" : a.status === "closed" ? "已結束" : "進行中"} />
      </View>
      {teacher ? (
        <>
          <T small muted>{a.role === "manager" ? "管理員" : "老師"}</T>
          <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap" }}>
            <Tag label={`待批改 ${a.toReview}`} />
            {a.nextDue ? <Tag label={`${a.nextDue.lessonTitle} ${shortDue(a.nextDue.dueAt)} 截止`} /> : null}
          </View>
        </>
      ) : (
        <>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <CoinBadge value={a.total} label="我的總分" />
            <View style={{ flex: 1, alignItems: "flex-end" }}>
              <T small muted>{a.groupName ? `${a.groupName}${a.isLeader ? "・組長" : ""}` : "尚未分組"}</T>
              {a.nextDue ? <T bold>{`${a.nextDue.lessonTitle}・${leftText(a.nextDue.dueAt)}`}</T> : null}
            </View>
          </View>
          <Progress value={a.total / 100} />
          <LevelBadge total={a.total} />
          <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap" }}>
            <Tag label={`待繳 ${a.todo}`} />
            {a.returned ? <Tag label={`退回 ${a.returned}`} /> : null}
            {a.isLeader && a.toReview ? <Tag label={`組員待確認 ${a.toReview}`} /> : null}
            {a.nextDue ? <Tag label={`最近截止 ${shortDue(a.nextDue.dueAt)}`} /> : null}
          </View>
        </>
      )}
      {a.filesPurged ? <T small muted>檔案已刪除，成績保留</T> : null}
    </FarmPanel>
  );
}
function Tag({ label }: { label: string }) {
  return <Chip label={label} />;
}

function NewActivity({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: (id: string) => void }) {
  const [title, setTitle] = useState("");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [busy, setBusy] = useState(false);
  const toDate = (s: string) => (s.trim() ? (parseTw(s)?.slice(0, 10) ?? "x") : "");
  return (
    <Sheet
      open={open}
      onClose={onClose}
      dirty={!!(title.trim() || start.trim() || end.trim())}
      title="新增作業"
      footer={
        <>
          <Btn label="取消" kind="cancel" onPress={onClose} />
          <Btn
            label="建立"
            busy={busy}
            disabled={!title.trim()}
            onPress={async () => {
              const s = toDate(start);
              const e = toDate(end);
              if (s === "x" || e === "x") return flash("日期格式不正確", "例如 2026/12/05", true);
              setBusy(true);
              try {
                const { id } = await api<{ id: string }>("POST", "/activities", { title, startsOn: s, endsOn: e });
                flash("已建立", "先是草稿，設定好再開放");
                onDone(id);
              } catch (err) {
                flashError(err);
              } finally {
                setBusy(false);
              }
            }}
          />
        </>
      }
    >
      <Field label="作業名稱" value={title} onChangeText={setTitle} placeholder="例如：美力之星 第二屆" />
      <Field label="開始日期（選填）" value={start} onChangeText={setStart} placeholder="2026/12/05" />
      <Field label="結束日期（選填）" value={end} onChangeText={setEnd} placeholder="2027/02/20" />
      <T small muted>建立後先是草稿，只有你和老師看得到。設定好每一堂與作業項目再開放。</T>
    </Sheet>
  );
}
