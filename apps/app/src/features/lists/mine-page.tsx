/** 我的收藏（/me/lists）：一列一份清單。第一列是「新增清單」；收藏過 AI 回答的，自動多一份「AI 問問題」。 */
import { useState } from "react";
import { View } from "react-native";
import { api, errorText, mutate, useApi } from "@kit/data";
import { go } from "@kit/layers";
import { useSession } from "@kit/session";
import { useTheme } from "@kit/theme";
import { BottomSheet, Card, EditSheet, ErrorView, Field, flashText, ListRow, LoginPrompt, Screen, SkeletonRows, SortList, Text, TopBarButton } from "@kit/ui";
import { count } from "@shared/text.ts";
import { LIST_TITLE_MAX, type ListHead, type MyLists } from "@shared/walk/list.ts";
import { freshLists } from "./add.tsx";
import { ListCoverView } from "./cover.tsx";

const PATH = "/lists";
export default function MyListsPage() {
  const { viewer } = useSession();
  const { data, fail, loading, reload } = useApi<MyLists>(viewer ? PATH : null, { fresh: 20 });
  const [open, setOpen] = useState<"new" | "sort" | null>(null);
  const tools = data ? (
    <>
      <TopBarButton icon="add" label="新增清單" onPress={() => setOpen("new")} />
      {data.items.length > 1 ? <TopBarButton icon="swap-vertical" label="調整順序" onPress={() => setOpen("sort")} /> : null}
    </>
  ) : undefined;
  return (
    <Screen title="我的收藏" up="/me" onRefresh={viewer ? reload : undefined} right={tools}>
      {!viewer ? (
        <LoginPrompt title="登入後就能收藏" body="把喜歡的課收進自己的清單，還可以整份分享給朋友。" icon="ph-bookmark-simple-bold" />
      ) : loading ? (
        <SkeletonRows count={8} picture />
      ) : !data ? (
        <ErrorView fail={fail!} onRetry={reload} />
      ) : (
        <>
          <Card gap={0}>
            <ListRow dense line={data.asks > 0 || data.items.length > 0} icon="add" title="新增清單" onPress={() => setOpen("new")} />
            {data.asks ? <ListRow dense line={data.items.length > 0} icon="ph-sparkle-fill" title="AI 問問題" subtitle={`${data.asks} 個回答`} href="/me/lists/ask" /> : null}
            {data.items.map((l, i) => (
              <One key={l.id} l={l} line={i < data.items.length - 1} />
            ))}
          </Card>
          {data.items.length || data.asks ? null : (
            <Text tone="muted" center>
              在課程、教材、系列、中心或食譜按「收藏」，就能放進自己的清單。
            </Text>
          )}
        </>
      )}
      {open === "new" ? <NewSheet onClose={() => setOpen(null)} /> : null}
      {open === "sort" && data ? <SortSheet items={data.items} onClose={() => setOpen(null)} /> : null}
    </Screen>
  );
}
function One({ l, line }: { l: ListHead; line: boolean }) {
  const { sz } = useTheme();
  return (
    <ListRow
      dense
      line={line}
      href={`/me/lists/${l.id}`}
      title={l.title}
      subtitle={[`${l.count} 個內容`, l.clicks ? `${count(l.clicks)} 次點閱` : ""].filter(Boolean).join("・")}
      // 小縮圖不疊字：名稱就寫在旁邊。
      leading={
        <View style={{ width: sz(40), height: sz(40) }}>
          <ListCoverView cover={{ ...l.cover, text: "" }} w={sz(40)} ratio={1} radius={12} />
        </View>
      }
    />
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
