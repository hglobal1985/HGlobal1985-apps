import { useEffect, useRef, useState } from "react";
import { StyleSheet, TextInput, View } from "react-native";
import { api } from "@/api/client";
import { canUseSuperPage } from "@/features/perm/access";
import { NO_AUTOFILL } from "@/lib/no-autofill";
import { useUnsavedPrompt } from "@/lib/settings-page";
import { useApi, useSession } from "@/state/session";
import { useTheme } from "@/theme/theme";
import { radius, space, type } from "@/theme/tokens";
import { AppText, EmptyState, ErrorView, Fold, LoadingView, NoticeBox, Screen, SettingsFooter } from "@/ui";
import { flashText } from "@/ui/flash-notice";

/** 自動判斷的規則（杜杜龍 2026-12-15）：畫面上的說明只寫在這裡；程式在 apps/launch/src/phonetic-search.ts（nameRelated、nameTypoMatch、nameSoundPart、nameVariant）。 */
const RULES: { no: string; title: string; body: string; eg: string }[] = [
  { no: "1", title: "名字裡有你打的字", body: "打的字出現在名字裡就列出來（不分全形半形、空白、英文大小寫）。這一種排最前面。", eg: "打「采婕」→ 曾采婕；打「renee」→ 謝婉如Renee" },
  { no: "2", title: "整個名字同音字", body: "字數一樣、每個字讀音都一樣。近音視為相同：ㄓㄗ、ㄔㄘ、ㄕㄙ、ㄣㄥ不分，也不分聲調。", eg: "打「陳太榮」→ 陳泰榮" },
  { no: "3", title: "打到一半的同音字", body: "打的字（2 個字以上）每個字依序和名字裡連在一起的幾個字讀音都一樣。", eg: "打「陳太」→ 陳泰榮；打「太容」→ 陳泰榮" },
  { no: "4", title: "錯一個字", body: "3 個字以上的名字，只有 1 個字寫錯、其他字一字不差。2 個字的名字不算（太容易誤認）。", eg: "打「增采婕」→ 曾采婕" },
];
const NOT: string[] = ["讀音只是相近、不是同音（打「陳怡傑」不會跳出陳宜觀）", "只有一個字讀音一樣（打「陳太」不會跳出小太陽咖咖爸）", "會員中心查回來、但和打的字沒有關聯的名字"];
const WHERE = "上手白金、上手鑽石、會後會小組白金領導人、哪一位朋友介紹、教材上台者、夫妻管理、人物清單搜尋、設定 › 上台者管理的搜尋。";
const SAME = "判斷兩個名字是不是「同一個人的不同寫法」（「你是指 X 嗎？」提醒、合併人名）比較嚴格：只差空白或全形半形、整個名字同音字、3 個字以上錯一個字或多打少打一個字，才算同一人；打到一半的同音字不算。";

/**
 * 設定 › 人名關聯規則（超級管理員，杜杜龍 2026-12-15）：上半部只能看——輸入人名時跳出關聯詞的自動判斷規則；
 * 下半部「特殊關聯詞」可以改——自動規則判斷不到的同一個人（中文名、英文名、稱呼），一行一組、名字用＝隔開，
 * 打到其中一個名字，同一組的其他名字都會列在關聯詞最前面。整頁一個「儲存」（SettingsFooter＋useUnsavedPrompt）。
 */
export default function NameRulesScreen() {
  const { c } = useTheme();
  const { member } = useSession();
  const can = canUseSuperPage(member, "admin/name-rules");
  const res = useApi<{ text: string }>(can ? "/admin/name-aliases" : null);
  const [text, setText] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const saved = useRef("");
  useEffect(() => {
    if (res.data && text === null) {
      saved.current = res.data.text;
      setText(res.data.text);
    }
  }, [res.data, text]);
  const dirty = text !== null && text !== saved.current;
  const commit = async (): Promise<boolean> => {
    if (text === null) return true;
    setSaving(true);
    try {
      const r = await api<{ groups: number }>("PUT", "/admin/name-aliases", { text });
      saved.current = text;
      res.reload();
      setText(null);
      flashText(`已儲存 ${r.groups} 組`);
      return true;
    } catch (e) {
      flashText(e instanceof Error ? e.message : "儲存失敗");
      return false;
    } finally {
      setSaving(false);
    }
  };
  const commitRef = useRef(commit);
  commitRef.current = commit;
  useUnsavedPrompt({ dirty, save: () => commitRef.current(), discard: () => setText(saved.current) });
  if (!can)
    return (
      <Screen header={false}>
        <EmptyState icon="lock-closed-outline" title="只有超級管理員可以看人名關聯規則" />
      </Screen>
    );
  return (
    <Screen header={false} footer={<SettingsFooter dirty={dirty} saving={saving} onSave={() => void commit()} onDiscard={() => setText(saved.current)} />}>
      <AppText variant="caption" tone="muted">
        輸入人名時，下方會跳出「關聯詞」讓你點選。上面是自動判斷的規則（只能看）；最下面的「特殊關聯詞」可以自己設定。
      </AppText>
      <Fold title="自動判斷：哪些名字會列出來" subtitle="① 有打的字 → ② 整名同音 → ③ 打到一半的同音 → ④ 錯一個字">
        {RULES.map((r) => (
          <View key={r.no} style={styles.step}>
            <View style={[styles.no, { backgroundColor: c.accent }]}>
              <AppText variant="callout" style={{ color: "#fff", fontWeight: "800" }}>
                {r.no}
              </AppText>
            </View>
            <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
              <AppText variant="callout" style={{ fontWeight: "800" }}>
                {r.title}
              </AppText>
              <AppText variant="caption" tone="muted">
                {r.body}
              </AppText>
              <AppText variant="caption" style={{ color: c.accentText }}>
                {`例：${r.eg}`}
              </AppText>
            </View>
          </View>
        ))}
      </Fold>
      <Fold title="不會列出來的" subtitle="避免跳出不相關的名字">
        {NOT.map((t) => (
          <AppText key={t} variant="callout">{`・${t}`}</AppText>
        ))}
      </Fold>
      <Fold title="用在哪些欄位" subtitle="全站人名欄位共用同一套規則">
        <AppText variant="callout">{WHERE}</AppText>
        <AppText variant="caption" tone="muted">
          {SAME}
        </AppText>
        <AppText variant="caption" tone="muted">
          不用 AI。會員中心的名字清單只能用字面查，所以會用你打的每一個字分別去查，再用上面的規則篩選；名字裡有打的字少於 5 個時才另外找同音字、錯字。
        </AppText>
      </Fold>
      <Fold title="特殊關聯詞（可以修改）" subtitle="自動規則判斷不到的同一個人，例：王老師＝王儷凱＝Tracy" defaultOpen>
        {res.error && text === null ? (
          <ErrorView message={res.error} onRetry={res.reload} />
        ) : text === null ? (
          <LoadingView />
        ) : (
          <View style={{ gap: space.sm }}>
            <NoticeBox text="一行一組，名字之間用「＝」隔開。打到同一組裡任何一個名字（也適用上面的同音字、錯字規則），同一組的其他名字都會列在關聯詞最前面。改完請按下方「儲存」。" />
            <TextInput
              {...NO_AUTOFILL}
              value={text}
              onChangeText={setText}
              multiline
              autoCapitalize="none"
              autoCorrect={false}
              accessibilityLabel="特殊關聯詞，一行一組，名字之間用等號隔開"
              placeholder={"王老師 = 王儷凱 = Tracy = 王淑貞 = Tracy Wang"}
              placeholderTextColor={c.textMuted}
              style={[styles.input, { color: c.text, borderColor: c.border, backgroundColor: c.surface }]}
            />
            <AppText variant="callout" style={{ color: dirty ? c.warning : c.accentText, fontWeight: "700" }}>
              {dirty ? "有修改還沒儲存" : "已儲存"}
            </AppText>
            <AppText variant="caption" tone="muted">
              每組至少兩個名字；最多 300 組，每個名字最長 30 字。
            </AppText>
          </View>
        )}
      </Fold>
    </Screen>
  );
}

const styles = StyleSheet.create({
  step: { flexDirection: "row", gap: space.md, alignItems: "flex-start", paddingVertical: space.xs },
  no: { width: 28, height: 28, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  input: { minHeight: 200, borderWidth: 1, borderRadius: radius.md, padding: space.md, textAlignVertical: "top", ...type.body },
});
