import { splitTitles } from "@/lib/rotate";
import { useRef, useState, type ReactNode } from "react";
import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import { NO_LEGAL_NAME, type Member } from "@/api/client";
import { useTheme } from "@/theme/theme";
import { space } from "@/theme/tokens";
import { useLayout } from "@/theme/layout";
import { elderTextScale } from "@/lib/elder-mode";
import { UI_SCALE } from "@/theme/ui-scale";
import { AppText, Icon } from "@/ui";
import { AvatarManageSheet } from "@/features/avatar/avatar-manage";
import { PersonAvatar } from "@/features/sharers/person-avatar";
import { useApi } from "@/state/session";
import { centerTitle } from "@/features/format";
import { BADGE_COL, BADGE_W, RankBadge, badgeBox } from "./rank-badge";

/** 至尊模式頁獎章放大倍數（杜杜龍 2026-11-26：1.4→1.8，圖案本身只佔畫布約 64% 高，原本太小）。 */
const BADGE_STACK_SCALE = 1.8;
const AVATAR = 56; // 大頭照尺寸（杜杜龍 2026-12-07 預覽圖：48→56）；徽章在版面上只佔這個高度

/** 年資（杜杜龍 2026-12-07）：用加入日期（"YYYY-MM-DD"）推算到今天（台灣時間）滿幾年；未滿 1 年顯示「未滿1年」，沒填或格式不對回空字串。 */
/** 年資的整數年（未滿 1 年＝0；沒有或格式不對＝null）。人物清單的「等級」泡泡用（杜杜龍 2026-12-13）。 */
export function seniorityYears(joinDate: string | null | undefined, now = Date.now()): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(joinDate ?? "");
  if (!m) return null;
  const today = new Date(now + 8 * 3600_000).toISOString().slice(0, 10);
  const y = Number(today.slice(0, 4)) - Number(m[1]) - (today.slice(5) < `${m[2]}-${m[3]}` ? 1 : 0);
  return y < 0 ? null : y;
}
export function seniorityText(joinDate: string | null | undefined, now = Date.now()): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(joinDate ?? "");
  if (!m) return "";
  const today = new Date(now + 8 * 3600_000).toISOString().slice(0, 10);
  const [ty, tmd] = [Number(today.slice(0, 4)), today.slice(5)];
  const y = ty - Number(m[1]) - (tmd < `${m[2]}-${m[3]}` ? 1 : 0);
  if (y < 0) return "";
  return y >= 1 ? `${y}年` : "未滿1年";
}

/**
 * 等級泡泡（杜杜龍 2026-12-13 從十款選 E 款，不要頭像外圈）：頭像右下角的數字＝加入安麗的整數年資；
 * 沒填加入年份或未滿 1 年顯示 0（杜杜龍 2026-12-13「顯示0」）。人物清單、全站會員資訊卡（首頁、「我」、「認識他」、至尊模式）共用這一個。
 * scale＝跟著頭像放大的倍數。
 */
/** 等級泡泡統一灰色、縮小（杜杜龍 2026-12-13 晚上，取代依段位五種顏色）。 */
const LEVEL_BG = "#7A807C";
export function LevelBubble({ level, scale = 1, style, left }: { level: number; scale?: number; style?: object; /** 放左下角（右下角有相機圖示時）。 */ left?: boolean }) {
  const r = (n: number) => Math.round(n * scale);
  return (
    <View
      accessibilityLabel={`等級 ${level}`}
      style={[{ position: "absolute", ...(left ? { left: r(-3) } : { right: r(-3) }), bottom: r(-1), minWidth: r(17), height: r(15), paddingHorizontal: r(4), borderRadius: r(8), borderWidth: 1.5, borderColor: "#fff", alignItems: "center", justifyContent: "center", backgroundColor: LEVEL_BG }, style]}
    >
      <Text style={{ color: "#fff", fontSize: r(10), fontWeight: "800", lineHeight: r(12) }}>{level}</Text>
    </View>
  );
}

/** 第二行的分隔點：半形「･」、前後不留空（杜杜龍 2026-12-07）。 */
const DOT = "\uFF65";
/**
 * 頭像資訊卡第二行（杜杜龍 2026-12-11 改）：「系統＋中心完整名稱（兩個相連不空格）･年資X年」；**會員編號永不顯示**。
 * 中心用完整名稱（centerTitle：只拿掉尾巴的數字代碼），不再縮成四個字；沒有的項目就不顯示，全部沒有＝空字串。
 */
export function memberInfoLine(m: { joinDate?: string | null; center?: string | null; system?: string | null }): string {
  const center = (m.center ?? "").trim() ? centerTitle((m.center ?? "").trim()) : "";
  const sys = (m.system ?? "").trim();
  const where = `${sys && !center.startsWith(sys) ? sys : ""}${center}` || sys;
  // 年資改成頭像右下角的等級泡泡（右下角有相機圖示時放左下；以前用 right: undefined 覆蓋，網頁版左右都生效、泡泡被拉成整條，2026-12-13 修正）（杜杜龍 2026-12-13），第二行不再寫「年資X年」。
  return where;
}
/** 估算一行字的寬度（以字級為單位）：中文、全形≈1、數字英文≈0.58、半形點≈0.5（網頁不支援自動縮字，自己算）。 */
const widthEm = (t: string) => [...t].reduce((n, ch) => n + (/[\u2E80-\u9FFF\uF900-\uFAFF\uFF00-\uFF60\u3000-\u303F\u2026]/.test(ch) ? 1 : ch === DOT ? 0.5 : 0.58), 0);

/**
 * 會員頭像資訊卡（全站共用，杜杜龍 2026-12-07 改版）：頭像在左；右邊第一行「名字＋獎銜」、第二行「年資・會員編號・中心」；獎章在最右邊。
 * 要改外觀只改這個檔案。有傳 onPress 才可點（點名字那一塊：開啟資料編輯）。
 * editAvatar（本人的資訊卡：首頁、「我」、至尊模式頁）：點頭像＝更換大頭照（拍照／相簿＋裁切）；還沒在行動大學換過的人，頭像右下角有相機小圖示，換過一次就不再顯示（功能照常、可無限次更換）。
 */
export function MemberHeader({ member, onPress, scale = 1, stacked = false, editAvatar = false, photos, onAvatarPress, avatarA11y, jobTitle, hideInfo = false, below }: { /** 頭像正下方要放的東西（訂閱鈕＋訂閱人數，杜杜龍 2026-12-17；寬度＝頭像寬、置中）。 */ below?: ReactNode; /** 不顯示名字下方的「系統＋中心」那一行（「我」頁下方已有中心膠囊，杜杜龍 2026-12-15）。 */ hideInfo?: boolean; /** 點頭像的無障礙說明（超級管理員點了是「幫他改基本資料」）。 */ avatarA11y?: string; member: Member; /** 職稱（杜杜龍 2026-12-10）：第三行，全部列出、寫不下自動換行，不加「職稱：」。 */ jobTitle?: string | null; onPress?: () => void; scale?: number; /** 姓名一列、獎銜＋獎章一列（至尊模式頁，杜杜龍 2026-11-24）。 */ stacked?: boolean; /** 本人：點頭像可更換大頭照。 */ editAvatar?: boolean; /** 「認識他」頁首用人物封面照時（杜杜龍 2026-12-08）：這個人全部的人物照（還沒加網域的原始網址，第一張＝先顯示的）；用小縮圖、多張自動輪播。 */ photos?: string[]; /** 別人的資訊卡（「認識他」頁）：點頭像要做的事；photo＝點下去那一刻輪播顯示的那張（photos 裡的原始網址）。 */ onAvatarPress?: (photo?: string) => void }) {
  const { c, scheme } = useTheme();
  // 換了新大頭照（網址變了）要重新嘗試載入，所以「載入失敗」記的是哪一個網址。
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const failed = !!member.avatarUrl && failedUrl === member.avatarUrl;
  const setFailed = () => setFailedUrl(member.avatarUrl ?? null);
  const [sheet, setSheet] = useState(false);
  const av = Math.round(AVATAR * scale * (stacked ? 1.5 : 1)); // 至尊模式頁的頭像與獎章放大 1.5 倍（杜杜龍 2026-11-24）
  const fs = (n: number) => Math.round(n * scale);
  // 檢視身份（member.viewAs）雖然是示範身份，畫面要和會員本人看到的一模一樣（相機小圖示、人物照輪播都照樣顯示；寫入由伺服器擋下，杜杜龍 2026-12-15）。
  const real = !member.demo || !!member.viewAs;
  const canEdit = editAvatar && real;
  // 第二行強制一行（杜杜龍 2026-12-07）：先用原本字級；放不下就縮小字（最小到 0.8 倍）；還放不下就把中心縮成前四個字＋「…」，字再依寬度縮小。
  const [lineW, setLineW] = useState(0);
  const [rowW, setRowW] = useState(0);
  const [topH, setTopH] = useState(0); // 名字＋第二行那一塊的高度（職稱從這裡往下排）
  const [nameNat, setNameNat] = useState(0); // 名字在原本字級（25）時的實際寬度（看不見的量尺量出來）
  // 每一頁的資訊卡都一樣寬（杜杜龍 2026-12-10：首頁和「我」頁的獎銜一邊 2 行一邊 3 行）：首頁左右留白 12、其他頁 16，
  // 差 8 點就讓獎銜的折行判斷不同。資訊卡最寬＝螢幕寬扣掉標準留白（lay.gutter）、最多 560，不跟著外框變，哪一頁算出來都一樣。
  const lay = useLayout();
  const rowMax = Math.max(0, Math.min(560, lay.width - lay.gutter * 2));
  const baseFs = fs(stacked ? 15 : 13);
  // 畫字時全站還會再乘「平板倍數 × 至尊字體倍數」（lib/global-scale.ts），所以先除掉再算。
  const k = UI_SCALE * elderTextScale();
  const fitFs = (t: string) => (lineW ? Math.min(baseFs, Math.floor(((lineW - 2) / (widthEm(t) * k)) * 10) / 10) : baseFs);
  // 中心名稱一律只留前四個字，超過加「…」（杜杜龍 2026-12-07）。
  // 三行排版（杜杜龍 2026-12-10，全站統一：「我」頁、我的最愛、首頁、至尊模式、「認識他」頁都一樣）：
  // 第一行 名字＋獎銜；第二行「年資･會員編號･中心」強制一行（放不下自動縮字）；第三行 所有職稱，寫不下就在職稱之間自動換行，不截斷、不輪播。
  const titleList = splitTitles(jobTitle);
  const titleLine = titleList.join("、");
  const info = hideInfo ? "" : memberInfoLine(member);
  const infoFs = Math.max(9, fitFs(info));
  const cam = Math.max(20, Math.round(av * 0.36));
  // 本人的資訊卡（首頁、「我」、至尊模式頁）也和課程列表的大頭照一樣：有人物照就輪播（杜杜龍 2026-12-10；2026-12-13 起一秒一張、隨機順序）。
  // 輪播不放 Google 帳號預設的大頭照（可能不是本人照片）；自己在行動大學換過的大頭照才一起輪播。
  const mine = useApi<{ names: string[]; photos?: string[] }>(editAvatar && real && !photos ? "/my/sharer-names" : null).data?.photos ?? [];
  const selfList = mine.length ? [...new Set([...(member.avatarChanged && member.avatarUrl ? [member.avatarUrl] : []), ...mine])] : [];
  const rotate = photos?.length ? photos : selfList;
  const shownAt = useRef(0); // 輪播目前顯示第幾張（點頭像打開那張的原始大圖，杜杜龍 2026-12-13）
  const face = rotate.length ? (
    <PersonAvatar url={rotate[0]!} urls={rotate} size={av} name={member.name} onShow={(i) => (shownAt.current = i)} />
  ) : member.avatarUrl && !failed ? (
      <Image source={{ uri: member.avatarUrl }} onError={setFailed} style={[styles.avatar, { width: av, height: av, borderRadius: av / 2, backgroundColor: c.surfaceMuted }]} accessibilityIgnoresInvertColors />
    ) : (
      <View style={[styles.avatar, { width: av, height: av, borderRadius: av / 2, backgroundColor: c.accentSoft, alignItems: "center", justifyContent: "center" }]}>
        <AppText variant="title" style={{ color: c.accentText, fontSize: fs(stacked ? 28 : 22), lineHeight: fs(stacked ? 36 : 30) }}>
          {member.name.trim().slice(0, 1) || "?"}
        </AppText>
      </View>
    );
  const avatarCore = canEdit ? (
    <Pressable onPress={() => setSheet(true)} accessibilityRole="button" accessibilityLabel="管理我的大頭照" hitSlop={6} style={{ width: av, height: av }}>
      {face}
      {!member.avatarChanged ? (
        <View style={[styles.cam, { width: cam, height: cam, borderRadius: cam / 2, backgroundColor: c.accent, borderColor: c.surface }]}>
          <Icon name="camera" size={Math.round(cam * 0.58)} color="#fff" />
        </View>
      ) : null}
    </Pressable>
  ) : onAvatarPress ? (
    <Pressable onPress={() => onAvatarPress([...new Set(rotate)][shownAt.current] ?? rotate[0])} accessibilityRole="button" accessibilityLabel={avatarA11y ?? `看${member.name}的所有大頭照`} hitSlop={6} style={{ width: av, height: av }}>
      {face}
    </Pressable>
  ) : (
    face
  );
  // 頭像右下角的等級泡泡（杜杜龍 2026-12-13：「我」頁、「認識他」頁也要；沒填年份＝0）。
  // 本人還沒換過大頭照時右下角是相機小圖示，泡泡就改放左下角，兩個不重疊。
  const camShown = canEdit && !member.avatarChanged;
  const lvScale = av / 54;
  const avatar = (
    <View style={{ width: av, height: av }}>
      {avatarCore}
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <LevelBubble level={seniorityYears(member.joinDate) ?? 0} scale={lvScale} left={camShown} />
      </View>
    </View>
  );
  // 姓名顯示本名（杜杜龍 2026-12-09：不是暱稱；中央沒填本名才用暱稱）、粗體、一定完整顯示不出現「…」。
  // 名字字級固定 25（杜杜龍 2026-12-10 指定；之前是「字高＝橘色獎銜框一行時的高度」約 29）。
  const rawName = (member.legalName ?? "").trim() || member.name;
  // 自己的資訊卡（可點開資料編輯）沒填本名時，改寫「按這裡填資料」引導去填（杜杜龍 2026-12-13）；看別人的仍顯示「（未填本名）」。
  const shownName = onPress && (!rawName.trim() || rawName === NO_LEGAL_NAME) ? "按這裡填資料" : rawName;
  const RANK_BOX_H = Math.round(fs(14) * 1.4) + fs(2) * 2 + 2; // 獎銜框一行時的高度：字行高＋上下內距＋框線
  const NAME_FS = fs(25); // 本名字級＝25（杜杜龍 2026-12-10 指定；原本由獎銜框高度推算＝29）
  // 名字太長時，獎銜框改成最多 3 行並自動縮小字體：先算文字欄可用寬度（整列寬 − 頭像 − 獎章 − 間距），扣掉名字寬，剩下的給獎銜框。
  const badgeColW = member.rankBadge ? Math.max(badgeBox(member.rankBadgeArt).w, BADGE_COL) : 0;
  const textW = rowW ? rowW - av - badgeColW - space.md * (member.rankBadge ? 2 : 1) : 0;
  // 名字強制一行、完整顯示不出現「…」也不折行（杜杜龍 2026-12-10）：放不下就自動縮小字級；獎銜框放不下就換到下一行。
  // 2026-12-10 再調：用字數估寬度會高估英文字寬，名字縮太小、結尾離獎章太遠；改成實際量名字在 25 號字時的寬度（nameNat），照比例縮到剛好塞滿。
  const estFs = textW ? Math.min(NAME_FS, Math.floor((textW - 2) / (widthEm(shownName) * k))) : NAME_FS;
  const nameFs = textW && nameNat ? Math.min(NAME_FS, Math.floor(((NAME_FS * (textW - 2)) / nameNat) * 10) / 10) : estFs;
  const nameW = nameNat ? (nameNat * nameFs) / NAME_FS : widthEm(shownName) * nameFs * k;
  const rankPad = fs(8) * 2 + 2;
  const rankAvail = textW ? Math.floor(textW - nameW - space.sm - rankPad) : 0;
  const rankFit = (() => {
    const t = member.rankLabel ?? "";
    if (!t || !rankAvail) return { size: fs(14), lines: 1 };
    // 名字佔滿整行、獎銜框換到下一行時，框有整行可用：維持原本字級一行（杜杜龍 2026-12-10）。
    if (rankAvail < widthEm("創辦") * fs(10) * k) return { size: fs(14), lines: 1 };
    // 每行平均字數的寬度放得下才算（框寬就是照這個設，所以折出來剛好是這幾行）。
    const em = widthEm(t);
    const fits = (f: number, lines: number) => Math.ceil(em / lines) * fs(f) * k <= rankAvail;
    if (fits(14, 1)) return { size: fs(14), lines: 1 };
    // 能排 2 行就不排 3 行（杜杜龍 2026-12-10：不要「創辦／人白／金」）：先試 2 行（字級 13→11），真的放不下才 3 行。
    for (const lines of [2, 3]) for (const f of [13, 12, 11]) if (fits(f, lines)) return { size: fs(f), lines };
    return { size: fs(10), lines: 3 };
  })();
  // 剩下的寬度連兩個字都放不下（名字非常長）：獎銜框整個換到下一行。
  const rankOwnLine = !!textW && rankAvail < widthEm("創辦") * fs(10) * k;
  // 獎銜變成 2～3 行時行高要非常緊密、文字在框內置中（杜杜龍 2026-12-10）：行高一律＝字級 × 1.05；
  // 一行時框的高度維持原本的 RANK_BOX_H（minHeight＋上下置中，名字的字高靠它對齊），多行時框只比文字多上下內距。
  const rankLine = Math.ceil(rankFit.size * 1.05);
  // 折成多行時每行字數平均（「創辦人／白金」，不要「創辦人白／金」）：框寬＝每行平均字數的寬度。
  const rankBalW = !stacked && rankFit.lines >= 2 ? Math.ceil(Math.ceil(widthEm(member.rankLabel ?? "") / rankFit.lines) * rankFit.size * k) + 2 : 0;
  const rankTag = member.rankLabel ? (
    <View style={[styles.rank, { paddingHorizontal: fs(8), paddingVertical: fs(2) }, !stacked && { minHeight: RANK_BOX_H, alignItems: "center", justifyContent: "center" }, !stacked && rankAvail > 0 && !rankOwnLine ? { flexShrink: 1, maxWidth: (rankBalW ? Math.min(rankAvail, rankBalW) : rankAvail) + rankPad } : null, scheme === "dark" && { borderColor: "#6b5424", backgroundColor: "#3a2e17" }]}>
      <AppText variant="callout" numberOfLines={stacked ? 1 : 3} style={{ color: scheme === "dark" ? "#f0a050" : "#cc6c0c", fontWeight: stacked ? "700" : "400", fontSize: stacked ? fs(14) : rankFit.size, lineHeight: stacked ? Math.round(fs(14) * 1.4) : rankLine, textAlign: "center" }}>
        {member.rankLabel}
      </AppText>
    </View>
  ) : null;
  // 第三行：完整列出所有職稱（杜杜龍 2026-12-10）：原本字級，放不下就在「、」之間換行（每個職稱盡量不拆開），不截斷。
  const titleFs = baseFs;
  const titleText = titleLine ? (
    <View accessibilityRole="text" accessibilityLabel={titleLine} style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: stacked ? "center" : "flex-start" }}>
      {titleList.map((t, i) => (
        <AppText key={t} variant="caption" tone="muted" style={{ fontSize: titleFs, lineHeight: Math.round(titleFs * 1.35), letterSpacing: -0.2 }}>
          {t}
          {i < titleList.length - 1 ? "、" : ""}
        </AppText>
      ))}
    </View>
  ) : null;
  const infoText = info ? (
    <View onLayout={(e) => setLineW(Math.floor(e.nativeEvent.layout.width))} style={{ alignSelf: "stretch" }}>
      <AppText variant="caption" tone="muted" numberOfLines={1} style={{ fontSize: infoFs, lineHeight: Math.round(infoFs * 1.35), letterSpacing: -0.2, textAlign: stacked ? "center" : "left" }}>
        {info}
      </AppText>
    </View>
  ) : null;
  // 點大頭照＝大頭照管理（人物照也在這裡管理，杜杜龍 2026-12-12；共用模組 AvatarManageSheet）。
  const avatarSheet = sheet ? <AvatarManageSheet onClose={() => setSheet(false)} /> : null;
  const label = `${shownName}${member.rankLabel ? `，${member.rankLabel}` : ""}${info ? `，${info}` : ""}${titleLine ? `，${titleLine}` : ""}`;
  if (stacked) {
    // 有獎章時（杜杜龍 2026-11-24）：姓名字體縮小一點，獎章放在右邊、高度與頭像一樣大。
    const hasBadge = !!member.rankBadge;
    return (
      // 直排（杜杜龍 2026-12-12 回報至尊模式頁字體放大後，姓名與職稱被擠成一個字一行）：
      // 第一列＝頭像＋獎章置中並排；第二列＝姓名、獎銜、資訊、職稱用整個寬度置中，不再夾在頭像和獎章中間。
      <View style={styles.stackCol}>
        <View style={styles.stackTop}>
        {avatar}
        {hasBadge ? (
          // 獎章放大用 transform（不佔版面），列高只等於頭像高度，上下不留大片空白（杜杜龍 2026-11-24）。
          <View style={{ width: Math.round(Math.max(BADGE_W, badgeBox(member.rankBadgeArt).w) * BADGE_STACK_SCALE), height: av, alignItems: "center", justifyContent: "center" }}>
            <View style={{ transform: [{ scale: BADGE_STACK_SCALE }] }}>
              <RankBadge url={member.rankBadge!} label={member.rankLabel} art={member.rankBadgeArt} layoutHeight={badgeBox(member.rankBadgeArt).h} />
            </View>
          </View>
        ) : null}
        </View>
        <Pressable onPress={onPress} disabled={!onPress} accessibilityRole={onPress ? "button" : undefined} accessibilityLabel={label} style={styles.stackTextFull}>
          <AppText variant="title" numberOfLines={2} style={{ fontSize: fs(20), lineHeight: fs(28), textAlign: "center" }}>
            {shownName}
          </AppText>
          {rankTag ? <View style={styles.stackRank}>{rankTag}</View> : null}
          {infoText}
          {titleText}
        </Pressable>
        {avatarSheet}
      </View>
    );
  }
  // 職稱可以排到獎章下方、一直寫到最右邊（杜杜龍 2026-12-11）：獎章改成浮在文字欄右上角，
  // 名字、第二行照舊讓出獎章的寬度；職稱逐行排，某一行的高度還碰得到獎章「圖案本體」（透明背景不算）時讓出獎章寬度，
  // 低於圖案底部的行就用整個文字欄的寬度（到螢幕右邊）。
  const colW = rowW ? rowW - av - space.md : 0;
  const bb = member.rankBadge ? badgeBox(member.rankBadgeArt) : null;
  // 文字盡量貼近獎章、只要不重疊（杜杜龍 2026-12-15）：只讓出獎章「圖案本體」實際佔的寬度（透明背景不算），
  // 圖案在欄位裡左右置中、縮放以中心為準，再多算呼吸動畫最大 1.1 倍與 2 點距離；不再讓出整個欄位寬＋間距。
  const reserve = bb ? Math.ceil(badgeColW / 2 + (bb.w / 2) * scale * 1.1 + 2) : 0;
  const badgeColH = bb ? Math.max(AVATAR, bb.h) : 0;
  // 圖案在欄位裡上下置中；transform 縮放以中心為準，再多算呼吸動畫最大 1.1 倍與 1 點距離。
  const artBottom = bb ? badgeColH / 2 + (bb.h / 2) * scale * 1.1 + 1 : 0;
  const titleLH = Math.round(titleFs * 1.35);
  // 一行職稱「字」的上緣（行高上下的空白不算）：字的上緣已經低於圖案底部，這一行就可以寫到最右邊。
  const glyphPad = ((titleLH - titleFs) / 2) * k;
  const titleRows = (() => {
    if (!titleList.length || !colW || !topH) return null;
    const rows: { text: string; w: number }[] = [];
    let cur = "";
    for (let i = 0; i < titleList.length; i++) {
      const piece = titleList[i] + (i < titleList.length - 1 ? "、" : "");
      const top = topH + 2 + rows.length * titleLH * k;
      const avail = top + glyphPad < artBottom ? colW - reserve : colW;
      if (cur && widthEm(cur + piece) * titleFs * k > avail - 2) {
        rows.push({ text: cur, w: avail });
        cur = piece;
      } else cur += piece;
    }
    if (cur) rows.push({ text: cur, w: topH + 2 + rows.length * titleLH * k + glyphPad < artBottom ? colW - reserve : colW });
    return rows;
  })();
  const titleBlock = titleRows ? (
    <View accessibilityRole="text" accessibilityLabel={titleLine}>
      {titleRows.map((r, i) => (
        <AppText key={i} variant="caption" tone="muted" style={{ maxWidth: r.w, fontSize: titleFs, lineHeight: titleLH, letterSpacing: -0.2 }}>
          {r.text}
        </AppText>
      ))}
    </View>
  ) : titleText ? (
    <View style={{ paddingRight: reserve }}>{titleText}</View>
  ) : null;
  return (
    <View style={[styles.who, rowMax ? { maxWidth: rowMax } : null]} onLayout={(e) => setRowW(Math.floor(e.nativeEvent.layout.width))}>
      {below ? (
        <View style={{ width: av, alignItems: "center", gap: space.xs + 2 }}>
          {avatar}
          {below}
        </View>
      ) : (
        avatar
      )}
      <Pressable onPress={onPress} disabled={!onPress} accessibilityRole={onPress ? "button" : undefined} accessibilityLabel={onPress ? `${label}，完善與編輯會員基本資料` : label} style={[styles.textCol, { minHeight: badgeColH * scale }]}>
        <View style={{ paddingRight: reserve, gap: 2 }} onLayout={(e) => setTopH(Math.ceil(e.nativeEvent.layout.height))}>
          <View style={[styles.nameRow, rankOwnLine && { flexWrap: "wrap" }]}>
            {/* 名字＝本名、粗體、字級 25（杜杜龍 2026-12-10 指定），獎銜不粗體；完整顯示不省略；名字太長時是獎銜框變 2～3 行並縮小字體，不縮名字。 */}
            <AppText variant="callout" numberOfLines={1} ellipsizeMode="clip" style={{ flexShrink: 0, maxWidth: textW || undefined, fontWeight: "800", fontSize: nameFs, lineHeight: Math.max(RANK_BOX_H, Math.round(nameFs * 1.25)) }}>
              {shownName}
            </AppText>
            {/* 獎銜框換到名字下一行時置中（杜杜龍 2026-12-10）。 */}
            {rankOwnLine && rankTag ? <View style={{ width: "100%", alignItems: "center" }}>{rankTag}</View> : rankTag}
          </View>
          {/* 看不見的量尺：量名字在原本字級時的實際寬度，用來把名字縮到剛好塞滿一行。 */}
          <View pointerEvents="none" aria-hidden style={styles.ruler}>
            <View style={{ alignSelf: "flex-start" }} onLayout={(e) => setNameNat(Math.ceil(e.nativeEvent.layout.width))}>
              <AppText variant="callout" numberOfLines={1} style={{ fontWeight: "800", fontSize: NAME_FS, lineHeight: Math.round(NAME_FS * 1.25) }}>
                {shownName}
              </AppText>
            </View>
          </View>
          {infoText}
        </View>
        {titleBlock}
        {/* 獎章浮在文字欄右上角（杜杜龍 2026-12-07 預覽圖：最右邊）；點了和點名字一樣（編輯基本資料，杜杜龍 2026-12-10）。 */}
        {member.rankBadge ? (
          <View style={[styles.badge, { transform: [{ scale }] }]}>
            <RankBadge url={member.rankBadge} label={member.rankLabel} art={member.rankBadgeArt} layoutHeight={AVATAR} />
          </View>
        ) : null}
      </Pressable>
      {avatarSheet}
    </View>
  );
}

const styles = StyleSheet.create({
  // 頭像＋文字＋獎章作為一組、整組置中（杜杜龍 2026-12-07），跟下方職務標籤同一條中線。
  // 頭像、文字、獎章都靠上對齊名字（杜杜龍 2026-12-11：原本上下置中，職稱多行時頭像和獎章會掉到中間）。
  who: { flexDirection: "row", alignItems: "flex-start", justifyContent: "center", gap: space.md, minHeight: 64, width: "100%", maxWidth: 560, alignSelf: "center" }, // 實際最寬另外照 rowMax（每頁一樣寬）
  textCol: { flex: 1, minWidth: 0, gap: 2 },
  badge: { position: "absolute", right: 0, top: 0 },
  ruler: { position: "absolute", left: 0, top: 0, width: 0, height: 0, overflow: "hidden", opacity: 0 },
  nameRow: { flexDirection: "row", alignItems: "center", gap: space.sm, minWidth: 0 },
  rank: { borderWidth: 1, borderColor: "#e6c48c", backgroundColor: "#fdf0e3", borderRadius: 7, paddingHorizontal: 8, paddingVertical: 2, flexShrink: 0 },
  avatar: { width: AVATAR, height: AVATAR, borderRadius: AVATAR / 2 },
  cam: { position: "absolute", right: -2, bottom: -2, borderWidth: 2, alignItems: "center", justifyContent: "center" },
  stack: { flexDirection: "row", alignItems: "center", gap: space.md },
  stackCol: { alignItems: "center", gap: space.sm },
  stackTop: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: space.lg },
  stackTextFull: { alignSelf: "stretch", gap: space.xs, alignItems: "center" },
  stackText: { flex: 1, minWidth: 0, gap: space.xs, alignItems: "center" },
  stackRank: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: space.xs, flexWrap: "wrap" },
});

/** 「寰宇創辦人」職務名稱（畫面上的金黃色膠囊已移除，杜杜龍 2026-12-15；只用來把它從職務膠囊裡排除）。 */
export const FOUNDER_TITLE = "寰宇創辦人";
