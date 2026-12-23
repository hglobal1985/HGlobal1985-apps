import { useEffect, useState } from "react";
import { StyleSheet, Switch, TextInput, View } from "react-native";
import { canUseSuperPage } from "@/features/perm/access";
import { api, DEFAULT_SHARE_SETTINGS, reelShareMessage, reviewerInviteMessage, shareMessage, shareTypeLead, SHARE_TYPE_KEYS, SHARE_TYPE_RULES, type ShareMedia, type UiConfig } from "@/api/client";
import { confirmSheet } from "@/features/confirm";
import { useUnsavedPrompt } from "@/lib/settings-page";
import { useSession } from "@/state/session";
import { useUiConfig } from "@/state/ui-config";
import { useTheme } from "@/theme/theme";
import { minTouch, radius, space, type } from "@/theme/tokens";
import { AppText, Button, Card, EmptyState, NoticeBox, Screen, Section, SettingsFooter } from "@/ui";
import { NO_AUTOFILL } from "@/lib/no-autofill";

type Share = UiConfig["share"];

/**
 * 設定 > 分享預設值（只有超級管理員）：把所有「分享」相關的文字集中在這一頁——
 * ① 分享文字（杜杜龍 2026-12-12 統一成一種格式：系列 - 卡片 - 區塊 - 教材（寰宇行動大學））② 邀請審核人員 ③ LINE 等分享預覽卡片的標題與備註格式 ④ 食譜。
 * 下方有即時預覽。存檔後：分享選單文字重新開啟 APP 套用；預覽卡片立刻套用（LINE 會快取舊的預覽，已分享過的網址要換新網址或等它過期）。
 * 新增任何分享相關的文字，一律放在這一頁（contract.ts ShareSettings）。
 */
export default function ShareDefaultsScreen() {
  const { c } = useTheme();
  const { member } = useSession();
  const { config, reload } = useUiConfig();
  const [s, setS] = useState<Share>(config.share);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "success" | "danger"; text: string } | null>(null);
  useEffect(() => setS(config.share), [config.share]);

  const set = <K extends keyof Share>(k: K, v: Share[K]) => setS((x) => ({ ...x, [k]: v }));
  const dirty = JSON.stringify(s) !== JSON.stringify(config.share);
  const save = async (next: Share): Promise<boolean> => {
    setBusy(true);
    setMsg(null);
    try {
      await api("PUT", "/admin/ui-config", { share: next });
      reload();
      setMsg({ tone: "success", text: "已儲存。預覽卡片立刻套用；分享選單的文字重新開啟 APP 後套用。" });
      return true;
    } catch (e) {
      setMsg({ tone: "danger", text: (e as Error).message });
      return false;
    } finally {
      setBusy(false);
    }
  };
  useUnsavedPrompt({ dirty, save: () => save(s), discard: () => setS(config.share) });
  if (!canUseSuperPage(member, "admin/share-defaults")) return <Screen header={false}><EmptyState icon="lock-closed-outline" title="只有超級管理員可以設定" /></Screen>;
  const restore = async () => {
    if (!(await confirmSheet({ title: "還原預設值", message: "分享的文字與預覽格式會全部改回出廠預設，確定嗎？", confirmLabel: "還原", cancelLabel: "先不要", danger: true, typeOk: true }))) return;
    setS(DEFAULT_SHARE_SETTINGS); // 只改畫面上的草稿，要按下方「儲存」才生效
  };

  const input = (label: string, hint: string, value: string, onChange: (v: string) => void, opts?: { multiline?: boolean; placeholder?: string }) => (
    <View style={{ gap: space.xs }}>
      <AppText variant="body" style={{ fontWeight: "600" }}>
        {label}
      </AppText>
      <AppText variant="caption" tone="muted">
        {hint}
      </AppText>
      <TextInput {...NO_AUTOFILL}
        value={value}
        onChangeText={onChange}
        multiline={opts?.multiline}
        placeholder={opts?.placeholder}
        placeholderTextColor={c.textMuted}
        autoCapitalize="none"
        accessibilityLabel={label}
        style={[styles.input, type.body, { color: c.text, borderColor: c.border, backgroundColor: c.surface }, opts?.multiline && { minHeight: 88, textAlignVertical: "top", paddingTop: space.sm }]}
      />
    </View>
  );
  const toggle = (label: string, hint: string, value: boolean, onChange: (v: boolean) => void) => (
    <View style={styles.row}>
      <View style={{ flex: 1 }}>
        <AppText variant="body">{label}</AppText>
        <AppText variant="caption" tone="muted">
          {hint}
        </AppText>
      </View>
      <Switch value={value} onValueChange={onChange} trackColor={{ false: c.border, true: c.accent }} accessibilityLabel={label} />
    </View>
  );

  // 即時預覽（範例資料）
  const card = (name: string, _address: string) => ({
    title: `${name}${s.titleSeparator}${s.siteName}${s.titleBadge && !s.siteName.includes(s.titleBadge) ? ` ${s.titleBadge}` : ""}`, // 名稱 | 站名 圖示
    desc: (s.showQuote ? "每天進步一點點，一年後強大 37 倍。" : "") || s.fallbackDescription || s.siteName, // 第二行只放一句隨機學習金句（不再放地址）
  });
  const center = { title: card("彰化中心", "").title, desc: s.showAddress ? `${s.addressIcon ? `${s.addressIcon} ` : ""}彰化市中山路 1 號` : card("彰化中心", "").desc }; // 中心卡第二行＝地址
  const hq = card(s.hqName, "");
  const sampleUrl = "https://learn.hglobal1985.com/136/wang-xiaoming-001";

  return (
    <Screen header={false} footer={<SettingsFooter dirty={dirty} saving={busy} onSave={() => void save(s)} onDiscard={() => setS(config.share)} />}>
      <AppText variant="callout" tone="muted">
        所有「分享」的文字與 LINE 預覽卡片格式集中在這裡。改完按最下面的「儲存」。
      </AppText>
      {msg ? <NoticeBox tone={msg.tone} text={msg.text} /> : null}

      <Section fold title="① 分享文字（全站統一一種格式）">
        <Card>
          <AppText variant="caption" tone="muted">
            {"所有分享鈕（課程、區塊、教材、清單、中心、系列、儲存櫃、名片…）都用同一個格式：\n第一行＝「（類型＋長度＋圖示）系列 - 卡片 - 區塊 - 教材」，沒有的段落自動略過、重複的名稱只寫一次（2026-12-21 起不再加「（寰宇行動大學）」）\n空一行\n引導文字（預設「按此開啟 👉」）\n網址"}
          </AppText>
          {input("第一行的格式", "{名稱} 會換成「系列 - 卡片 - 區塊 - 教材」；前後可以加固定文字（預設只有名稱）", s.shareLine, (v) => set("shareLine", v), { placeholder: "{名稱}" })}
          {input("名稱之間的分隔符號", "例如「 - 」（前後空白也會保留）", s.nameSeparator, (v) => set("nameSeparator", v))}
          {input("沒有任何名稱時的第一行", "例如首頁的邀請，沒有卡片、區塊、教材名稱時用這一行", s.emptyLine, (v) => set("emptyLine", v))}
          {input("網址前的引導文字", "自成一行，放在第一行（空一行後）與網址中間", s.linkLead, (v) => set("linkLead", v))}
          {input("中心頁分享的第一行", "{中心} 會換成中心名稱。中心頁「邀請」的分享鈕和 LINE 上架中心 EDM／課表後的回覆，都用這一行（改這裡兩邊一起變）", s.centerShareLine, (v) => set("centerShareLine", v), { placeholder: "{中心}活動EDM與課表" })}
        </Card>
      </Section>

      <Section fold title="①-2 標題前面的類型、長度、圖示">
        <Card>
          <AppText variant="caption" tone="muted">
            {"分享影片、音檔、簡報、連結、文章、檔案時，第一行最前面自動加上「類型＋長度＋圖示」，例：\n短片4分鐘 🎞️ 黃品歷-醫學營養系高材生…\n\n規則（杜杜龍 2026-12-21）：\n・影音長度只寫到分鐘、不寫秒（不滿 1 分鐘算 1 分鐘）；滿 1 小時寫「X小時Y分」。\n・超過「短片分界」的影片＝影片，分界以下（含）＝短片。\n・簡報讀得到頁數就寫「簡報X頁」（放在分鐘數的位置），讀不到只寫「簡報」。\n・連結、文章、檔案、照片不寫長度。\n・課程卡、系列、中心、清單、名片等不是單一檔案的分享，不加類型。\n・圖示只能用 emoji（各家手機顯示的樣子略有不同），填一般文字會自動換回預設圖示。"}
          </AppText>
          {toggle("在標題前面加類型", "關掉＝分享文字不加類型、長度、圖示", s.typeLead, (v) => set("typeLead", v))}
          {input("類型開頭的格式", "{類型}＝類型名稱、{長度}＝4分鐘／1小時5分／12頁（沒有就空白）、{圖示}＝emoji；後面自動空一格再接標題", s.typeLeadFormat, (v) => set("typeLeadFormat", v), { placeholder: "{類型}{長度} {圖示}" })}
          {input("短片分界（分鐘）", "這個分鐘數以下（含）算「短片」，超過算「影片」；預設 15", String(s.shortMaxMin), (v) => set("shortMaxMin", Math.max(1, Math.min(180, Number(v.replace(/\D/g, "")) || 1))))}
          {SHARE_TYPE_KEYS.map((k) => (
            <View key={k} style={[styles.line, { borderColor: c.border }]}>
              <View style={styles.row}>
                <View style={{ flex: 1 }}>
                  <AppText variant="caption" tone="muted">名稱</AppText>
                  <TextInput {...NO_AUTOFILL} value={s.shareTypes[k].label} onChangeText={(v) => set("shareTypes", { ...s.shareTypes, [k]: { ...s.shareTypes[k], label: v } })} accessibilityLabel={`${k} 的名稱`} style={[styles.input, type.body, { color: c.text, borderColor: c.border, backgroundColor: c.surface }]} />
                </View>
                <View style={{ width: 96 }}>
                  <AppText variant="caption" tone="muted">圖示（emoji）</AppText>
                  <TextInput {...NO_AUTOFILL} value={s.shareTypes[k].emoji} onChangeText={(v) => set("shareTypes", { ...s.shareTypes, [k]: { ...s.shareTypes[k], emoji: v } })} accessibilityLabel={`${s.shareTypes[k].label} 的圖示`} style={[styles.input, type.title, { color: c.text, borderColor: c.border, backgroundColor: c.surface, textAlign: "center" }]} />
                </View>
              </View>
              <AppText variant="caption" tone="muted">{SHARE_TYPE_RULES[k]}</AppText>
            </View>
          ))}
          <AppText variant="callout" tone="muted">範例：</AppText>
          {(
            [
              [{ kind: "video", seconds: 4 * 60 + 35 }, "4 分 35 秒的影片"],
              [{ kind: "video", seconds: 42 * 60 }, "42 分鐘的影片"],
              [{ kind: "video", seconds: 95 * 60 }, "1 小時 35 分的影片"],
              [{ kind: "audio", seconds: 28 * 60 }, "28 分鐘的音檔"],
              [{ kind: "slides", pages: 12 }, "12 頁的簡報"],
              [{ kind: "slides" }, "讀不到頁數的簡報（Canva、Google 簡報）"],
              [{ kind: "link" }, "網頁連結"],
              [{ kind: "article" }, "純文字 txt"],
              [{ kind: "file" }, "PDF、Word…"],
              [{ kind: "photo" }, "照片"],
            ] as [ShareMedia, string][]
          ).map(([m, label]) => (
            <AppText key={label} variant="body">{`${shareTypeLead(s, m) || "（不加）"}　← ${label}`}</AppText>
          ))}
        </Card>
      </Section>

      <Section fold title="①-3 短影音的分享文字">
        <Card>
          <AppText variant="caption" tone="muted">
            從首頁短影音按「分享」傳出去的文字，統一用這個格式：第一行、空一行、引導文字（和 ① 同一個）、網址。LINE 預覽卡的圖是那一段影片的畫面，不用設定。
          </AppText>
          {input("短影音分享的第一行", "{秒數}＝這一段幾秒；{名稱}＝影片名稱（可以不寫）", s.reelShareLine, (v) => set("reelShareLine", v), { multiline: true, placeholder: DEFAULT_SHARE_SETTINGS.reelShareLine })}
          <AppText variant="callout" tone="muted">範例：</AppText>
          <View style={[styles.line, { borderColor: c.border, backgroundColor: c.surfaceMuted }]}>
            <AppText variant="body">{reelShareMessage(s, "https://learn.hglobal1985.com/reel/Crown/2/23?at=8466-k7f", { seconds: 50, name: "會長翡翠鑽石會議 – 2024年1月" })}</AppText>
          </View>
        </Card>
      </Section>

      <Section fold title="② 邀請審核人員的文字">
        <Card>
          {input("邀請審核人員的文字", "課程「費用與審核 > 審核窗口」的「產生邀請網址並分享」：可用 {課程名稱}；後面接引導文字與 24 小時有效的邀請網址（這是邀請函，不套用 ① 的格式）", s.reviewerInviteText, (v) => set("reviewerInviteText", v), { multiline: true })}
        </Card>
      </Section>

      <Section fold title="③ LINE 預覽卡片（標題與備註）">
        <Card>
          {input("站名", "標題最後面固定的名稱，例如「寰宇行動大學」", s.siteName, (v) => set("siteName", v))}
          {input("站名後面的小圖示", "預設 🎓；清空＝不加圖示。圖示的樣子由每個人的手機系統決定", s.titleBadge, (v) => set("titleBadge", v))}
          {input("標題的分隔符號", "名稱與站名中間，例如「 | 」（前後空白也會保留）", s.titleSeparator, (v) => set("titleSeparator", v))}
                              {toggle("課程、系列、分類：第二行顯示學習金句", "第二行放一句隨機學習金句，每次 LINE 重新抓取都會重抽（金句在設定頁的學習金句編輯）", s.showQuote, (v) => set("showQuote", v))}
          {toggle("中心卡：第二行顯示地址", "中心卡（中心短網址與中心頁）的第二行固定是地址，不是金句；中心沒填地址才退回金句。地址在中心頁編輯", s.showAddress, (v) => set("showAddress", v))}
          {input("中心卡地址前的圖示", "放在地址最前面（可以清空＝不加圖示）。圖示的樣子由每個人的手機系統決定", s.addressIcon, (v) => set("addressIcon", v))}
          {input("總部主辦課程的名稱", "中心頁的名稱：總部（沒有主辦中心）時用這個名稱", s.hqName, (v) => set("hqName", v))}
          {input("備註的備用文字", "沒有金句（或關閉金句）時顯示；空白＝顯示站名", s.fallbackDescription, (v) => set("fallbackDescription", v))}
          <AppText variant="caption" tone="muted">
            一律格式：第一行＝「課程、系列或中心名稱＋分隔符號＋站名＋圖示」；第二行：課程、系列、分類＝一句隨機學習金句，中心卡＝地址。
          </AppText>

          <AppText variant="callout" style={{ fontWeight: "800", marginTop: 8 }}>下面這些不能在這一頁改，要這樣設定：</AppText>
          <AppText variant="caption" tone="muted">
            {"① 第一行的「名稱」：來自課程、系列、中心本身的名稱。課程／系列改名到該課程或系列的「基本資料」；中心名稱預設取自會員中心系統（去掉數字代碼），要自訂顯示名稱到「教育中心自訂名稱」。\n② 第二行：金句內容到「設定 › 編輯學習金句」新增、修改、刪除；中心卡的地址到該中心頁的「地址」編輯。\n③ 預覽卡的縮圖：課程用課程封面或 EDM、系列用系列 EDM、中心用中心封面，沒圖才用網站圖示。換圖到各自的封面或 EDM 設定。\n④ LINE 什麼時候重新抓取：由 LINE 決定，我們無法強制，所以同一個連結在 LINE 的快取期間看到的預覽（含金句）不會變。想讓某個連結立刻重抓：在連結最後面加「?」和任意字再分享，例如 learn.hglobal1985.com/amway/dd?v=2，LINE 會把它當新網址重新抓取。\n⑤ 說明文字太長時各平台（LINE、Facebook）會自己截斷，這個不能設定。"}
          </AppText>
        </Card>
      </Section>

      <Section fold title="④ 食譜的分享與短網址">
        <Card>
          {input("食譜短網址的路徑", "食譜分享出去的網址＝網域／這個路徑／流水號（例：learn.hglobal1985.com/icook/001，編號 3 位數，不夠再加位數）。只能用小寫英文字母與連字號（-），不可含數字。改了以後，舊路徑的網址仍然打得開", s.recipePrefix, (v) => set("recipePrefix", v.toLowerCase().replace(/[^a-z-]/g, "")), { placeholder: "icook" })}
          <AppText variant="caption" tone="muted">{`預覽：learn.hglobal1985.com/${s.recipePrefix || "icook"}/001`}</AppText>
          {input("食譜分享最後的說明與網址", "分享食譜時，接在食譜文字最後面（自成一段）：{網址} 會換成這道食譜的短網址", s.recipeText, (v) => set("recipeText", v), { multiline: true })}
          {input("食譜分享的上傳者說明", "接在網址下面（空一行）：{姓名}＝上傳者的本名、{中心}＝上傳者所屬中心（自動抓取、不可手動改；沒有中心時省略）", s.recipeUploaderText, (v) => set("recipeUploaderText", v))}
          {s.recipeAliases.length ? (
            <AppText variant="caption" tone="muted">{`以前用過、仍然有效的路徑：${s.recipeAliases.join("、")}`}</AppText>
          ) : null}
          <AppText variant="caption" tone="muted">
            分享食譜時一次只傳文字：食譜名稱、整篇食譜（含 YouTube 連結）、再加上面這段說明與短網址，不傳照片檔案（LINE 收到照片加文字會把文字丟掉）。照片由 LINE 預覽卡的縮圖呈現：預覽卡格式同 ③（標題＝食譜名稱＋站名，縮圖＝食譜封面照片，也就是第一張照片）。
          </AppText>
        </Card>
      </Section>

      <Section fold title="預覽（範例）">
        <Card>
          <AppText variant="callout" tone="muted">
            LINE 預覽卡片：中心／該中心主辦的單堂課程
          </AppText>
          <View style={[styles.line, { borderColor: c.border, backgroundColor: c.surfaceMuted }]}>
            <AppText variant="headline">{center.title}</AppText>
            <AppText variant="callout" tone="muted">
              {center.desc}
            </AppText>
          </View>
          <AppText variant="callout" tone="muted">
            LINE 預覽卡片：總部主辦的單堂課程
          </AppText>
          <View style={[styles.line, { borderColor: c.border, backgroundColor: c.surfaceMuted }]}>
            <AppText variant="headline">{hq.title}</AppText>
            <AppText variant="callout" tone="muted">
              {hq.desc}
            </AppText>
          </View>
          {(
            [
              ["課程裡某個區塊的教材", ["安麗表揚大會", "2026年安麗傑出創業者表揚大會", "高雄場", "新科創辦人鑽石"], "https://learn.hglobal1985.com/course/48?3"],
              ["系列卡整張", ["王老師小線對焦"], "https://learn.hglobal1985.com/TracyWang"],
              ["清單卡裡的影片", ["寰宇文化", "寰宇文化", "寰宇大會花絮回顧", "完整五天回顧（寰宇海上全球菁英會）2024/10/27"], "https://learn.hglobal1985.com/Culture?2"],
              ["沒有任何名稱（首頁邀請）", [], "https://learn.hglobal1985.com/"],
              ["雲頻道的 4 分鐘影片", ["黃品歷-醫學營養系高材生-為何小五就愛賺錢？竟為行善公益（台南羽捷&建全兒子）"], "https://learn.hglobal1985.com/TW9475831/2026-xf4?v=3", { kind: "video", seconds: 250 }],
            ] as [string, string[], string, ShareMedia?][]
          ).map(([label, parts, url, media]) => (
            <View key={label} style={{ gap: 4 }}>
              <AppText variant="callout" tone="muted">{`分享文字：${label}`}</AppText>
              <View style={[styles.line, { borderColor: c.border, backgroundColor: c.surfaceMuted }]}>
                <AppText variant="body">{shareMessage(s, url, parts, media)}</AppText>
              </View>
            </View>
          ))}
          <AppText variant="callout" tone="muted">
            邀請審核人員的文字（課程「翡翠達標班」）
          </AppText>
          <View style={[styles.line, { borderColor: c.border, backgroundColor: c.surfaceMuted }]}>
            <AppText variant="body">{reviewerInviteMessage(s, "https://learn.hglobal1985.com/review-invite/3f9a…", "翡翠達標班")}</AppText>
          </View>
        </Card>
      </Section>

      <AppText variant="caption" tone="muted">
        按「全部改回出廠預設」只會改畫面上的內容，要再按下方「儲存」才生效。
      </AppText>
      <Button variant="secondary" label="全部改回出廠預設" icon="refresh-outline" disabled={busy} onPress={restore} fullWidth />
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: space.sm, minHeight: minTouch },
  input: { minHeight: minTouch, borderWidth: 1, borderRadius: radius.md, paddingHorizontal: space.md },
  line: { borderWidth: 1, borderRadius: radius.md, padding: space.md, gap: 4 },
});
