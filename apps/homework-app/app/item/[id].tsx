import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { KINDS, LIMITS, MODES, pointsFor, type ItemView, type Kind } from "@homework/contract";
import { api, upload } from "@/api/client";
import { Comments, FileGrid } from "@/features/files";
import { itemRule, StatusChip } from "@/features/items";
import { pickFiles, pickPhotos, pickVideo, takePhoto, type Picked } from "@/features/upload";
import { UploadProgress } from "@/features/uploads/upload-progress";
import { dueText, leftText } from "@/format";
import { useApplyTheme } from "@/farm/themes";
import { useUnsavedPrompt } from "@/lib/settings-page";
import { useData } from "@/state/session";
import { HarvestOverlay } from "@/farm/harvest";
import { Pop } from "@/farm/anim";
import { F } from "@/farm/palette";
import { Sprite } from "@/farm/sprite";
import { Coin, Crop, FarmPanel, GameText, SoilBed, type CropState } from "@/farm/ui";
import { Avatar, Btn, Card, Check, Chip, confirmSheet, Field, flash, flashError, Loading, Note, Screen, Section, Seg, Sheet, Stepper, T } from "@/kit";

export default function ItemPage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: v, error, reload, set } = useData<ItemView>(`/items/${id}`);
  useApplyTheme(v?.theme);
  const [mine, setMine] = useState(false);
  if (!v) return <Screen title="作業">{error ? <Note tone="bad">{error}</Note> : <Loading />}</Screen>;
  // 老師、管理員、組長、學員都能上傳自己的作業（杜杜龍 2026-12-02）；老師另有「批改名單」畫面（切換鈕）
  return v.role === "student" || mine ? <StudentItem v={v} set={set} reload={reload} onTeacher={v.role === "student" ? undefined : () => setMine(false)} /> : <TeacherItem v={v} reload={reload} onMine={() => setMine(true)} />;
}

function Header({ v, own = true }: { v: ItemView; own?: boolean }) {
  const state = (own ? (v.my?.status ?? "none") : "none") as CropState;
  return (
    <Card>
      {own ? (
        <SoilBed style={{ height: 72, alignItems: "center", justifyContent: "flex-end", paddingBottom: 4 }}>
          <Crop state={state} size={48} />
        </SoilBed>
      ) : null}
      <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
        <T small muted style={{ flex: 1 }}>
          {v.lesson.title}・截止 {dueText(v.lesson.dueAt)}
          {v.lesson.dueAt ? `（${leftText(v.lesson.dueAt)}）` : ""}
        </T>
        {own ? <StatusChip status={v.my?.status ?? "none"} points={v.my?.points} late={v.my?.late} /> : <Chip label={MODES[v.item.mode]} />}
      </View>
      <T bold>{itemRule(v.item)}</T>
      {v.deadlinePassed && own ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <Sprite name="wilt" px={2} />
          <T small muted style={{ flex: 1 }}>{v.lateAllowed ? "作物過季了，仍可補交（會標示逾期）" : "作物過季了，不開放補交"}</T>
        </View>
      ) : null}
    </Card>
  );
}

function StudentItem({ v, set, reload, onTeacher }: { v: ItemView; set: (d: ItemView) => void; reload: () => Promise<void>; onTeacher?: () => void }) {
  const my = v.my;
  const files = my?.files ?? [];
  const [declared, setDeclared] = useState(my?.declared ?? 0);
  const [note, setNote] = useState(my?.note ?? "");
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ label: string; pct: number | null } | null>(null);
  const [entry, setEntry] = useState<"link" | "text" | null>(null);
  const [photoMenu, setPhotoMenu] = useState(false);
  const [harvest, setHarvest] = useState<{ count: number; note: string } | null>(null);
  useEffect(() => {
    if (my?.declared != null) setDeclared(my.declared);
  }, [my?.declared]);
  // 離開前的保護：「給老師的說明」與申報數量還沒存（照片、檔案一選就即時上傳，不算）。申報數量被照片自動加上去的不算修改。
  const savedDeclared = Math.max(my?.declared ?? 0, v.item.mode === "count" ? files.length : 0);
  const dirty = v.canEdit && (note.trim() !== (my?.note ?? "").trim() || (v.item.mode === "count" && declared !== savedDeclared));
  useUnsavedPrompt({
    dirty,
    save: async () => {
      try {
        set(await api<ItemView>("POST", `/items/${v.item.id}/draft`, { declared, note }));
        flash("已儲存草稿");
        return true;
      } catch (e) {
        flashError(e);
        return false;
      }
    },
    discard: () => {
      setNote(my?.note ?? "");
      setDeclared(savedDeclared);
    },
  });
  const needsConsent = files.some((f) => f.kind === "photo" || f.kind === "video");
  const room = LIMITS.entries - files.length;

  const sendPicked = async (list: Picked[]) => {
    if (!list.length) return;
    setProgress({ label: "上傳中，請不要關閉畫面", pct: 0 });
    try {
      let last: ItemView | null = null;
      for (let i = 0; i < list.length; i++) {
        const p = list[i];
        const q = `kind=${p.kind}&name=${encodeURIComponent(p.name)}${p.durationSec ? `&dur=${p.durationSec}` : ""}`;
        last = await upload<ItemView>(`/items/${v.item.id}/files?${q}`, p.blob, (x) => setProgress({ label: `上傳中（${i + 1}/${list.length}），請不要關閉畫面`, pct: Math.round(((i + x) / list.length) * 100) }));
      }
      if (last) set(last);
      if (v.item.mode === "count" && list[0].kind === "photo" && declared < files.length + list.length) setDeclared(files.length + list.length);
      flash("已上傳", `${list.length} 個檔案`);
    } catch (e) {
      flashError(e);
      await reload();
    } finally {
      setProgress(null);
    }
  };
  const pick = async (kind: Kind) => {
    if (room <= 0) return flash(`最多 ${LIMITS.entries} 個`, "請先刪掉一些再加", true);
    try {
      if (kind === "photo") return setPhotoMenu(true);
      if (kind === "video") {
        const vids = await pickVideo((label, pct) => setProgress({ label, pct }));
        setProgress(null);
        return await sendPicked(vids);
      }
      if (kind === "file") return await sendPicked(await pickFiles(room));
      setEntry(kind);
    } catch (e) {
      setProgress(null);
      flashError(e);
    }
  };
  const footer = v.canEdit ? (
    <>
      <Btn label="返回" kind="cancel" onPress={() => router.back()} />
      <Btn
        label={my?.status === "returned" ? "修改後重新送出" : "送出作業"}
        busy={busy}
        disabled={!files.length || (needsConsent && !agree) || (v.item.mode === "count" && declared < 1)}
        onPress={async () => {
          setBusy(true);
          try {
            set(await api<ItemView>("POST", `/items/${v.item.id}/submit`, { declared, note }));
            // 送出成功：播「出貨」動畫（作物飛進出貨箱、金幣飛走），動畫結束前仍可點一下跳過
            setHarvest({ count: files.length, note: v.item.mode === "count" ? `預估 ${pointsFor(v.item, { approved: declared })} 分，老師核定後才算` : "老師批改後會通知你" });
          } catch (e) {
            flashError(e);
          } finally {
            setBusy(false);
          }
        }}
      />
    </>
  ) : my && (my.status === "submitted" || my.status === "leader_ok") && (!v.deadlinePassed || v.lateAllowed) ? (
    <Btn
      label="收回修改"
      kind="grey"
      onPress={async () => {
        try {
          set(await api<ItemView>("POST", `/items/${v.item.id}/unsubmit`));
          flash("已收回", "改好後再送出一次");
        } catch (e) {
          flashError(e);
        }
      }}
    />
  ) : undefined;
  return (
    <Screen title={v.item.name} footer={footer}>
      {onTeacher ? <Btn small flex={false} kind="grey" label="看繳交名單" onPress={onTeacher} /> : null}
      <Header v={v} />
      {my && my.status !== "draft" ? <Btn small flex={false} kind="soft" icon="book-outline" label="農場日誌" onPress={() => router.push(`/journal/${v.item.id}`)} /> : null}
      {my?.status === "graded" ? (
        <Pop>
          <FarmPanel tone="wood">
            <T small muted>出貨結算</T>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
              <Coin size={34} />
              <Text style={{ color: F.text, fontSize: 30, fontWeight: "800" }}>{`+${my.points} 分`}</Text>
              {my.stars ? <Text style={{ color: F.goldDark, fontSize: 20 }}>{"★".repeat(my.stars)}</Text> : null}
            </View>
            {v.item.inTotal ? null : <T small muted>（另計，不加入總分）</T>}
            <FarmPanel gap={4}>
              <T tiny muted>老師的便條</T>
              <T>{my.comment || "老師沒有留評語"}</T>
            </FarmPanel>
          </FarmPanel>
        </Pop>
      ) : null}
      {my?.status === "returned" ? (
        <Pop>
          <FarmPanel tone="red">
            <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
              <Sprite name="letter" px={3} />
              <GameText size={18} light>郵差把作物退回來了</GameText>
            </View>
            <FarmPanel gap={4}>
              <T tiny muted>便條</T>
              <T>{my.comment || my.leaderNote || "請修改後重新送出"}</T>
            </FarmPanel>
          </FarmPanel>
        </Pop>
      ) : null}
      {my?.status === "leader_ok" ? <Note>{`組長已確認，等老師評分。${my.leaderNote ? `組長：${my.leaderNote}` : ""}`}</Note> : null}
      {my?.status === "submitted" ? (
        <FarmPanel tone="wood">
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <Sprite name="chest" px={3} />
            <T style={{ flex: 1 }}>作物已放進出貨箱，等老師批改。截止前可以按「收回修改」。</T>
          </View>
        </FarmPanel>
      ) : null}
      {v.item.mode === "onsite" ? <Note>這一項由老師在課堂現場登錄成績，不需要上傳。</Note> : null}

      {v.item.mode !== "onsite" && (
        <>
          <FarmPanel tone="wood" gap={4}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
              <Sprite name="chest" px={3} />
              <View style={{ flex: 1 }}>
                <GameText size={18}>我的出貨箱</GameText>
                <T small muted>{`已放入 ${files.length} / ${LIMITS.entries} 格`}</T>
              </View>
            </View>
          </FarmPanel>
          <FileGrid
            files={files}
            onRemove={
              v.canEdit
                ? async (f) => {
                    try {
                      set(await api<ItemView>("DELETE", `/files/${f.id}`));
                    } catch (e) {
                      flashError(e);
                    }
                  }
                : undefined
            }
          />
          {progress !== null ? <UploadProgress label={progress.label} pct={progress.pct} /> : null}
          {v.canEdit ? (
            <>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                {(Object.keys(KINDS) as Kind[])
                  .filter((k) => v.item.kinds.includes(k))
                  .map((k) => (
                    <Btn key={k} small flex={false} kind="soft" icon="add" label={KINDS[k]} disabled={progress !== null} onPress={() => pick(k)} />
                  ))}
              </View>
              <T tiny muted>
                這一項收：{v.item.kinds.map((k) => KINDS[k]).join("、")}。照片 {LIMITS.photoMB}MB、檔案 {LIMITS.fileMB}MB 內；短影片 3 分鐘內。
              </T>
              {v.item.mode === "count" ? (
                <Card>
                  <Stepper label={`我完成的${v.item.unit}數`} hint={`預估 ${pointsFor(v.item, { approved: declared })} 分，老師核定後才算`} unit={v.item.unit} value={declared} onChange={setDeclared} />
                </Card>
              ) : null}
              <Field value={note} onChangeText={setNote} placeholder="給老師的說明（選填）" multiline />
              {needsConsent ? <Check value={agree} onChange={setAgree} label="照片或影片裡如果有其他人，我已取得對方同意或已遮住臉與個資。" /> : null}
            </>
          ) : null}
        </>
      )}

      {v.peers.length ? (
        <>
          <Section title={`同組已送出（${v.peers.length}）`} />
          <Card>
            {v.peers.map((p) => (
              <Btn key={p.submissionId} kind="grey" flex={false} label={`${p.name}・${p.files} 個`} onPress={() => router.push(`/sub/${p.submissionId}`)} />
            ))}
          </Card>
        </>
      ) : null}
      {(v.isLeader || v.isVice) && v.roster && v.role === "student" ? <Roster v={v} /> : null}
      {my && my.status !== "draft" ? <Comments submissionId={my.id} comments={my.comments} onChange={reload} /> : null}

      <HarvestOverlay show={!!harvest} count={harvest?.count ?? 1} note={harvest?.note ?? ""} onDone={() => setHarvest(null)} />
      <EntrySheet kind={entry} onClose={() => setEntry(null)} itemId={v.item.id} onDone={(d) => { set(d); setEntry(null); }} />
      <Sheet open={photoMenu} onClose={() => setPhotoMenu(false)} title="加照片" footer={<Btn label="取消" kind="cancel" onPress={() => setPhotoMenu(false)} />}>
        <Btn kind="grey" flex={false} icon="images-outline" label="從相簿選（可多選）" onPress={async () => { setPhotoMenu(false); try { await sendPicked(await pickPhotos(room)); } catch (e) { flashError(e); } }} />
        <Btn kind="grey" flex={false} icon="camera-outline" label="拍照" onPress={async () => { setPhotoMenu(false); try { await sendPicked(await takePhoto()); } catch (e) { flashError(e); } }} />
      </Sheet>
    </Screen>
  );
}

function EntrySheet({ kind, onClose, itemId, onDone }: { kind: "link" | "text" | null; onClose: () => void; itemId: string; onDone: (v: ItemView) => void }) {
  const [a, setA] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => setA(""), [kind]);
  return (
    <Sheet
      open={!!kind}
      onClose={onClose}
      dirty={!!a.trim()}
      title={kind === "link" ? "貼上連結" : "寫文字心得"}
      footer={
        <>
          <Btn label="取消" kind="cancel" onPress={onClose} />
          <Btn
            label="加入"
            busy={busy}
            disabled={!a.trim()}
            onPress={async () => {
              setBusy(true);
              try {
                onDone(await api<ItemView>("POST", `/items/${itemId}/entries`, kind === "link" ? { kind, url: a } : { kind, body: a }));
              } catch (e) {
                flashError(e);
              } finally {
                setBusy(false);
              }
            }}
          />
        </>
      }
    >
      {kind === "link" ? (
        <Field value={a} onChangeText={setA} placeholder="例如 YouTube 不公開影片的網址" autoCapitalize="none" keyboardType="url" />
      ) : (
        <Field value={a} onChangeText={setA} placeholder="寫下你的心得" multiline style={{ minHeight: 160 }} maxLength={LIMITS.textChars} />
      )}
    </Sheet>
  );
}

function Roster({ v, onsite }: { v: ItemView; onsite?: (m: { memberId: string; name: string }) => void }) {
  const [f, setF] = useState<"all" | "wait" | "done" | "none">("all");
  const list = (v.roster ?? []).filter((r) => f === "all" || (f === "wait" && (r.status === "submitted" || r.status === "leader_ok")) || (f === "done" && r.status === "graded") || (f === "none" && (r.status === "none" || r.status === "draft")));
  return (
    <>
      <Section title={v.role === "student" ? "本組繳交狀況" : "繳交狀況"} />
      <Seg items={[["all", "全部"], ["wait", "待批改"], ["done", "已批改"], ["none", "未繳"]]} value={f} onChange={setF} />
      <Card style={{ gap: 0 }}>
        {list.length ? (
          list.map((r) => (
            <View key={r.memberId} style={{ flexDirection: "row", alignItems: "center", gap: 10, minHeight: 56 }}>
              <Avatar name={r.name} />
              <Pressable accessibilityRole={v.role !== "student" ? "button" : undefined} onPress={v.role !== "student" ? () => router.push(`/student/${v.activityId}?m=${encodeURIComponent(r.memberId)}`) : undefined} style={{ flex: 1 }}>
                <T bold>{r.name}</T>
                <T tiny muted>{r.groupName ?? "尚未分組"}</T>
              </Pressable>
              {onsite ? (
                <Btn small flex={false} kind={r.status === "graded" ? "grey" : "main"} label={r.status === "graded" ? `${r.points} 分` : "登錄"} onPress={() => onsite(r)} />
              ) : r.submissionId && r.status !== "draft" ? (
                <Btn small flex={false} kind="grey" label={r.status === "graded" ? `${r.points} 分` : "查看"} onPress={() => router.push(`/sub/${r.submissionId}`)} />
              ) : (
                <StatusChip status={r.status} late={r.late} />
              )}
            </View>
          ))
        ) : (
          <T small muted>沒有符合的學員</T>
        )}
      </Card>
    </>
  );
}

function TeacherItem({ v, reload, onMine }: { v: ItemView; reload: () => Promise<void>; onMine: () => void }) {
  const [who, setWho] = useState<{ memberId: string; name: string } | null>(null);
  const [score, setScore] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <Screen
      title={v.item.name}
      footer={
        <>
          <Btn
            label="提醒沒交的人"
            kind="grey"
            onPress={async () => {
              try {
                const r = await api<{ reminded: number }>("POST", `/lessons/${v.lesson.id}/remind`);
                flash("已提醒", `${r.reminded} 位學員會收到通知`);
              } catch (e) {
                flashError(e);
              }
            }}
          />
        </>
      }
    >
      {v.item.mode !== "onsite" ? <Btn small flex={false} icon="cloud-upload-outline" label="上傳我的作業" onPress={onMine} /> : null}
      <Header v={v} own={false} />
      {v.item.mode === "onsite" ? <Note>這一項由老師現場登錄：點學員右邊的「登錄」輸入分數。</Note> : null}
      {v.item.mode === "fixed" || v.item.mode === "pass" ? (
        <Btn
          flex={false}
          kind="grey"
          label={`全部通過（${(v.roster ?? []).filter((r) => r.status === "submitted" || r.status === "leader_ok").length} 份等批改）`}
          disabled={!(v.roster ?? []).some((r) => r.status === "submitted" || r.status === "leader_ok")}
          onPress={async () => {
            const n = (v.roster ?? []).filter((r) => r.status === "submitted" || r.status === "leader_ok").length;
            if (!(await confirmSheet("全部通過？", `${n} 份等批改的繳交會一次評為通過並通知學員。要退回的請先個別處理。`, "全部通過"))) return;
            try {
              const r = await api<{ graded: number }>("POST", `/items/${v.item.id}/grade-all`, {});
              flash("已全部通過", `${r.graded} 份`);
              await reload();
            } catch (e) {
              flashError(e);
            }
          }}
        />
      ) : null}
      <Roster v={v} onsite={v.item.mode === "onsite" ? (m) => { setWho(m); setScore(""); } : undefined} />
      <Sheet
        open={!!who}
        onClose={() => setWho(null)}
        title={`登錄 ${who?.name ?? ""} 的成績`}
        footer={
          <>
            <Btn label="取消" kind="cancel" onPress={() => setWho(null)} />
            <Btn
              label="儲存"
              busy={busy}
              disabled={score === ""}
              onPress={async () => {
                setBusy(true);
                try {
                  await api("POST", `/items/${v.item.id}/onsite`, { memberId: who!.memberId, score: Number(score) });
                  flash("已登錄", `${who!.name} ${score} 分`);
                  setWho(null);
                  await reload();
                } catch (e) {
                  flashError(e);
                } finally {
                  setBusy(false);
                }
              }}
            />
          </>
        }
      >
        <Field value={score} onChangeText={(t) => setScore(t.replace(/[^\d.]/g, ""))} keyboardType="numeric" placeholder={`0～${v.item.fullScore ?? 100}`} />
      </Sheet>
    </Screen>
  );
}
