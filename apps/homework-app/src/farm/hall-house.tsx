/** 小屋：分組名單與分享（從 ada-hall.tsx 拆出，杜杜龍 2026-12-03，內容不變）。 */
import { View } from "react-native";
import { type ActivityView, type GroupView, type PeopleView, type Person } from "@homework/contract";
import { api } from "@/api/client";
import { courseLabel, joinText, shareLink } from "@/features/share";
import { shareIconName } from "@/ui/share-icon";
import { FarmPanel, GameText } from "@/farm/ui";
import { useData } from "@/state/session";
import { Avatar, Btn, Chip, flashError, Loading, Note, RoleTag, T, LoadFail } from "@/kit";


/** 小屋（美國總部亞達城風格：選小屋、本組名單、確認組員作業、花園日誌，以及所有「分享」功能集中在這裡；杜杜龍 2026-12-02）。 */
export function MyHouse({ id, v, error, go }: { id: string; v: ActivityView | null; error: string | null; go: (path: string) => void }) {
  const people = useData<PeopleView>(`/activities/${id}/people`);
  if (!v) return error ? <LoadFail message={error} /> : <Loading />;
  return (
    <>
      <FarmPanel tone="wood" gap={8}>
        <GameText size={18}>{v.groupName ? `我的小屋：${v.groupName}${v.isLeader ? "（組長）" : v.isVice ? "（副組長）" : ""}` : "我還沒有小屋"}</GameText>
        {v.activity.groupMode === "self" && !v.groupId ? <Btn flex={false} icon="home-outline" label="選一間小屋" onPress={() => go(`/houses/${id}`)} /> : null}
        {v.groupId ? <Btn flex={false} kind="grey" label={v.isLeader || v.isVice ? "本組名單與分組" : "本組名單"} onPress={() => go(`/groups/${id}`)} /> : null}
        <Btn flex={false} kind="grey" label="花園日誌" onPress={() => go(`/journal/${id}`)} />
      </FarmPanel>
      <Roster people={people} mineGroupId={v.groupId} />
      <ShareSection id={id} v={v} people={people} />
    </>
  );
}

/** 詳細分組名單（杜杜龍 2026-12-02）：班主任與助教看得到全部小屋（每位成員、組長、副組長、目前總分）、尚未分組的人與班主任；學員只看得到自己這一組。 */
function Roster({ people, mineGroupId }: { people: { data: PeopleView | null; error: string | null }; mineGroupId: string | null }) {
  const p = people.data;
  if (!p) return people.error ? <Note tone="bad">{people.error}</Note> : <Loading />;
  const row = (m: Person) => (
    <View key={m.memberId} style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 2 }}>
      <Avatar name={m.name} url={m.avatarUrl} sizePx={32} />
      <T bold style={{ flexShrink: 1 }}>{m.name}</T>
      <RoleTag isLeader={m.isLeader} isVice={m.isVice} />
      <View style={{ flex: 1 }} />
      {m.total != null ? <T small muted>{`${m.total} 分`}</T> : null}
    </View>
  );
  const lead = (g: GroupView) => [...g.members].sort((a, b) => Number(b.isLeader) - Number(a.isLeader) || Number(b.isVice) - Number(a.isVice));
  return (
    <>
      <FarmPanel tone="wood" gap={2}>
        <GameText size={18}>{mineGroupId && p.groups.length === 1 ? "本組名單" : "全部小屋的分組名單"}</GameText>
        <T small muted>{p.groups.length ? `${p.groups.length} 間小屋・${p.groups.reduce((n, g) => n + g.members.length, 0)} 位學員` : "班主任建好分組後這裡就會出現。"}</T>
      </FarmPanel>
      {p.groups.map((g) => (
        <FarmPanel key={g.id} tone={g.id === mineGroupId ? "gold" : "cream"} gap={4}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <GameText size={16}>{g.name}</GameText>
            {g.id === mineGroupId ? <Chip tone="ok" label="我的小屋" /> : null}
            <T small muted style={{ marginLeft: "auto" }}>{`${g.members.length} 人`}</T>
          </View>
          {g.members.length ? lead(g).map(row) : <T small muted>還沒有人加入。</T>}
        </FarmPanel>
      ))}
      {p.unassigned.length ? (
        <FarmPanel gap={4}>
          <GameText size={16}>{`尚未分組（${p.unassigned.length} 人）`}</GameText>
          {p.unassigned.map(row)}
        </FarmPanel>
      ) : null}
      {p.staff.length ? (
        <FarmPanel gap={4}>
          <GameText size={16}>班主任與助教</GameText>
          {p.staff.map(row)}
        </FarmPanel>
      ) : null}
    </>
  );
}

/** 分享：組長發送分組連結（邀請組員）、助教邀請組長／班主任、分享作業加入連結——全部集中在小屋（杜杜龍 2026-12-02）。 */
function ShareSection({ id, v, people }: { id: string; v: ActivityView; people: { data: PeopleView | null; error: string | null } }) {
  const p = people.data;
  if (!p) return people.error ? <Note tone="bad">{people.error}</Note> : <Loading />;
  const groups = p.groups.filter((g) => p.canManage || p.canEditGroupId === g.id);
  const joinCode = (v.activity as { joinCode?: string }).joinCode;
  if (!groups.length && !p.canManage) return null;
  const run = async (f: () => Promise<void>) => {
    try {
      await f();
    } catch (e) {
      flashError(e);
    }
  };
  return (
    <FarmPanel gap={8}>
      <GameText size={18}>分享連結</GameText>
      {p.canManage && joinCode ? <Btn flex={false} icon={shareIconName()} label="分享作業加入連結" onPress={() => run(() => shareLink(`/join/${joinCode}`, joinText("學員", courseLabel(v.activity))))} /> : null}
      {groups.map((g) => (
        <View key={g.id} style={{ gap: 6 }}>
          {g.joinCode ? <Btn flex={false} kind="grey" icon={shareIconName()} label={`分享「${g.name}」加入連結`} onPress={() => run(() => shareLink(`/join/${g.joinCode}`, joinText("學員", courseLabel(v.activity, g.name))))} /> : null}
          {p.canManage ? (
            <Btn
              flex={false}
              kind="grey"
              icon="person-add-outline"
              label={g.members.some((m) => m.isLeader) ? `「${g.name}」換組長（邀請連結）` : `邀請「${g.name}」的組長`}
              onPress={() =>
                run(async () => {
                  const r = await api<{ code: string }>("POST", `/activities/${id}/invites`, { role: "leader", groupId: g.id });
                  await shareLink(`/${r.code}`, joinText("組長", courseLabel(v.activity, g.name), "（7 天內有效，只能一人使用）"));
                })
              }
            />
          ) : null}
        </View>
      ))}
      {p.canManage ? (
        <Btn
          flex={false}
          kind="grey"
          icon="school-outline"
          label="產生班主任邀請連結"
          onPress={() =>
            run(async () => {
              const r = await api<{ code: string }>("POST", `/activities/${id}/invites`, { role: "teacher" });
              await shareLink(`/${r.code}`, joinText("班主任", courseLabel(v.activity), "（24 小時內有效，只能一人使用）"));
            })
          }
        />
      ) : null}
      {!p.canManage ? <T small muted>組員點這個連結登入，就會直接加入你這一組；你會收到通知。</T> : <T small muted>班主任邀請連結 24 小時有效、只能一人使用；組長邀請連結 7 天有效。</T>}
    </FarmPanel>
  );
}
