/** 我的收藏（/me/lists）：自己的每一份清單。順序：清單 → 新增 → 怎麼多幾份 → 收藏的 AI 回答。 */
import { useState } from "react";
import { View } from "react-native";
import { api, errorText, mutate, useApi } from "@kit/data";
import { go } from "@kit/layers";
import { useSession } from "@kit/session";
import { useTheme } from "@kit/theme";
import { BottomSheet, Button, Card, CardGrid, EditSheet, EmptyState, ErrorView, Field, flashText, Icon, lazyPart, LoginPrompt, Press, Screen, SkeletonRows, SortList, Text, TopBarButton } from "@kit/ui";
import { count } from "@shared/text.ts";
import { LIST_TITLE_MAX, type ListHead, type ListQuota, type MyLists } from "@shared/walk/list.ts";
import { freshLists } from "./add.tsx";
import { ListCoverView } from "./cover.tsx";

const KeptAsks = lazyPart(() => import("./kept-asks"));
const PATH = "/lists";
export default function MyListsPage() {
  const { viewer } = useSession();
  const { data, fail, loading, reload } = useApi<MyLists>(viewer ? PATH : null, { fresh: 20 });
  const [open, setOpen] = useState<"new" | "sort" | null>(null);
  const q = data?.quota;
  const full = !!q && q.used >= q.max;
  return (
    <Screen title="我的收藏" up="/me" width="wide" onRefresh={viewer ? reload : undefined} right={(data?.items.length ?? 0) > 1 ? <TopBarButton icon="swap-vertical" label="調整順序" onPress={() => setOpen("sort")} /> : undefined}>
      {!viewer ? (
        <LoginPrompt title="登入後就能收藏" body="把喜歡的課收進自己的清單，還可以整份分享給朋友。" icon="ph-bookmark-simple-bold" />
      ) : loading ? (
        <SkeletonRows count={4} picture />
      ) : !data || !q ? (
        <ErrorView fail={fail!} onRetry={reload} />
      ) : (
        <>
          {data.items.length ? (
            <CardGrid min={164} max={4} gap={12}>
              {data.items.map((l) => (
                <One key={l.id} l={l} />
              ))}
            </CardGrid>
          ) : (
            <EmptyState icon="ph-bookmark-simple-bold" title="還沒有清單" body="在課程、教材、系列、中心或食譜按「收藏」，就能放進自己的清單。" />
          )}
          <Button icon="add" label="新增清單" sub={`已用 ${q.used}／${q.max} 份`} why={full ? `份數用完了${q.more.some((m) => !m.done) ? "，拿到下面的徽章就能多幾份" : ""}` : undefined} onPress={() => setOpen("new")} />
          <More q={q} />
          <KeptAsks />
        </>
      )}
      {open === "new" ? <NewSheet onClose={() => setOpen(null)} /> : null}
      {open === "sort" && data ? <SortSheet items={data.items} onClose={() => setOpen(null)} /> : null}
    </Screen>
  );
}
function One({ l }: { l: ListHead }) {
  const { c, sp, look } = useTheme();
  return (
    <Press squeeze="row" href={`/me/lists/${l.id}`} label={l.title} style={{ flex: 1, backgroundColor: c.surface, borderRadius: look.card.radius, borderWidth: look.card.line ? 1 : 0, borderColor: c.border, overflow: "hidden" }}>
      <ListCoverView cover={l.cover} w={220} />
      <View style={{ padding: sp(10), gap: 2 }}>
        <Text bold lines={2}>
          {l.title}
        </Text>
        <Text variant="caption" tone="muted" lines={2}>
          {[`${l.count} 個內容`, l.clicks ? `${count(l.clicks)} 次點閱` : ""].filter(Boolean).join("・")}
        </Text>
      </View>
    </Press>
  );
}
/** 拿到哪些徽章可以多幾份。 */
function More({ q }: { q: ListQuota }) {
  const { c, sp } = useTheme();
  if (!q.more.length) return null;
  return (
    <Card gap={4}>
      <Text variant="headline">怎麼多幾份清單？</Text>
      {q.more.map((m) => (
        <Press key={m.badge} squeeze="row" href="/me/achievements" label={`${m.title}，${m.done ? "已解鎖" : `多 ${m.add} 份`}`} style={{ flexDirection: "row", alignItems: "center", gap: sp(10), minHeight: 56 }}>
          <Icon name={m.done ? "checkmark-circle" : "lock-closed"} size={24} color={m.done ? c.success : c.textMuted} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text bold lines={2}>
              {m.title}
            </Text>
            {m.about ? (
              <Text variant="caption" tone="muted" lines={2}>
                {m.about}
              </Text>
            ) : null}
          </View>
          <Text bold tone={m.done ? "muted" : "accent"}>
            {m.done ? "已解鎖" : `+${m.add} 份`}
          </Text>
        </Press>
      ))}
    </Card>
  );
}
function NewSheet({ onClose }: { onClose: () => void }) {
  const [title, setTitle] = useState("");
  const [made, setMade] = useState<string | null>(null);
  return (
    <EditSheet
      title="新增清單"
      dirty={!!title.trim() && !made}
      saveLabel="新增"
      onClose={() => {
        onClose();
        if (made) go(`/me/lists/${made}`);
      }}
      onSave={async () => {
        const { list } = await api<{ list: ListHead }>("POST", PATH, { title: title.trim() });
        setMade(list.id);
        await freshLists();
      }}
    >
      <Field label="清單名稱" value={title} onChange={setTitle} max={LIST_TITLE_MAX} autoFocus placeholder="例：新朋友先看這幾堂" />
    </EditSheet>
  );
}
function SortSheet({ items, onClose }: { items: ListHead[]; onClose: () => void }) {
  const [list, setList] = useState(items);
  const save = (next: ListHead[]) => {
    setList(next);
    void mutate<MyLists>(PATH, (d) => ({ ...d, items: next }), () => api("PUT", "/lists/order", { ids: next.map((l) => l.id) })).catch((e) => {
      setList(items);
      flashText(errorText(e), "bad");
    });
  };
  return (
    <BottomSheet title="調整順序" subtitle="拖左邊的把手，放開就存好了" onClose={onClose}>
      <SortList
        items={list}
        keyOf={(l) => l.id}
        label={(l) => l.title}
        onChange={save}
        render={(l) => (
          <View style={{ minHeight: 52, justifyContent: "center" }}>
            <Text lines={2}>{l.title}</Text>
          </View>
        )}
      />
    </BottomSheet>
  );
}
