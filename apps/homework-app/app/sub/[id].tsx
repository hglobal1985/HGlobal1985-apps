import { useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { View } from "react-native";
import type { ItemCard, SubmissionView } from "@homework/contract";
import { api } from "@/api/client";
import { Comments, FileGrid } from "@/features/files";
import { gradeBody, GradePanel, gradeReady, initialGrade, type GradeInput } from "@/features/grade";
import { itemRule, StatusChip } from "@/features/items";
import { PageHead } from "@/farm/ui";
import { useUnsavedPrompt } from "@/lib/settings-page";
import { useData } from "@/state/session";
import { Avatar, Btn, Card, Field, flash, flashError, Loading, Note, Screen, Sheet, T } from "@/kit";

type V = { submission: SubmissionView; item: ItemCard; canGrade: boolean; canLeaderReview: boolean };

/** 看一份繳交（老師可評分；組長可確認或退回；同組組員只能看）。 */
export default function SubmissionPage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: v, error, reload } = useData<V>(`/submissions/${id}`);
  const [g, setG] = useState<GradeInput | null>(null);
  const [busy, setBusy] = useState(false);
  const [ret, setRet] = useState(false);
  const [retText, setRetText] = useState("");
  useEffect(() => {
    if (v) setG(initialGrade(v.submission));
  }, [v?.submission.id, v?.submission.status]);
  const dirty = !!v && v.canGrade && !!g && JSON.stringify(g) !== JSON.stringify(initialGrade(v.submission));
  useUnsavedPrompt({
    dirty,
    save: async () => {
      if (!v || !g) return true;
      if (!gradeReady(v.item, g)) {
        flash("還不能儲存", "分數或星數還沒填完整，請先填好或選「放棄修改」", true);
        return false;
      }
      try {
        await api("POST", `/submissions/${v.submission.id}/grade`, gradeBody(v.item, g));
        flash("已儲存評分");
        return true;
      } catch (err) {
        flashError(err);
        return false;
      }
    },
    discard: () => v && setG(initialGrade(v.submission)),
  });
  if (!v) return <Screen title="作業">{error ? <Note tone="bad">{error}</Note> : <Loading />}</Screen>;
  const s = v.submission;
  const canReturn = v.canGrade || (v.canLeaderReview && s.status === "submitted");
  const act = async (fn: () => Promise<unknown>, msg: string) => {
    setBusy(true);
    try {
      await fn();
      flash(msg);
      await reload();
    } catch (e) {
      flashError(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Screen
      title={`${s.name}・${v.item.name}`}
      footer={
        canReturn ? (
          <>
            <Btn label="退回重交" kind="cancel" onPress={() => { setRetText(""); setRet(true); }} />
            {v.canGrade && g ? (
              <Btn label={s.status === "graded" ? "修改評分" : "儲存評分"} busy={busy} disabled={!gradeReady(v.item, g)} onPress={() => act(() => api("POST", `/submissions/${s.id}/grade`, gradeBody(v.item, g)), "已儲存")} />
            ) : (
              <Btn label="確認沒問題" busy={busy} onPress={() => act(() => api("POST", `/submissions/${s.id}/leader-ok`, { note: "" }), "已確認")} />
            )}
          </>
        ) : undefined
      }
    >
      <PageHead title={`${s.name} 的小屋`} sub="來拜訪，留句話打氣" />
      <Card>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <Avatar name={s.name} />
          <T bold style={{ flex: 1 }}>{s.name}</T>
          <StatusChip status={s.status} points={s.points} late={s.late} />
        </View>
        <T small muted>{itemRule(v.item)}{s.declared != null ? `・申報 ${s.declared} ${v.item.unit}` : ""}</T>
      </Card>
      {v.canGrade ? <ShowcaseToggle id={s.id} /> : null}
      <FileGrid files={s.files} owner={s.name} />
      {s.note ? <Note>{`說明：${s.note}`}</Note> : null}
      {s.comment && s.status !== "draft" ? <Note tone={s.status === "returned" ? "bad" : "ok"}>{`老師評語：${s.comment}`}</Note> : null}
      {v.canGrade && g ? <GradePanel item={v.item} sub={s} value={g} onChange={setG} /> : null}
      <Card>
        <Comments submissionId={s.id} comments={s.comments} onChange={reload} canModerate={v.canGrade} />
      </Card>
      <Sheet
        open={ret}
        onClose={() => setRet(false)}
        dirty={!!retText.trim()}
        title={`退回 ${s.name} 的作業`}
        footer={
          <>
            <Btn label="取消" kind="cancel" onPress={() => setRet(false)} />
            <Btn label="退回" disabled={!retText.trim()} onPress={async () => { setRet(false); await act(() => api("POST", `/submissions/${s.id}/return`, { comment: retText }), "已退回重交"); }} />
          </>
        }
      >
        <Field value={retText} onChangeText={setRetText} placeholder="告訴學員要怎麼改（必填）" multiline />
      </Sheet>
    </Screen>
  );
}

/** 老師：把這份作品放進（或拿出）鎮上展覽館。 */
function ShowcaseToggle({ id }: { id: string }) {
  const { data, reload } = useData<{ on: boolean }>(`/submissions/${id}/showcase`);
  if (!data) return null;
  return (
    <Btn
      small
      flex={false}
      kind={data.on ? "grey" : "soft"}
      icon="trophy-outline"
      label={data.on ? "已在展覽館（點一下撤下）" : "放進鎮上展覽館"}
      onPress={async () => {
        try {
          await api("POST", `/submissions/${id}/showcase`, { on: !data.on });
          flash(data.on ? "已撤下" : "已放進展覽館", data.on ? undefined : "學員會收到通知");
          await reload();
        } catch (e) {
          flashError(e);
        }
      }}
    />
  );
}
