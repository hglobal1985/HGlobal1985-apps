import { router } from "expo-router";
import { Linking, Platform, View } from "react-native";
import type { ActivityCard } from "@homework/contract";
import { deleteAccount, devSignOut, openMemberCenter, signOutAll, webLoginAvailable } from "@/central/auth";
import { APP_VERSION, INTEGRATED_VERSION, PRIVACY_URL } from "@/central/config";
import { useFeature } from "@/lib/app-mode";
import { setMusicOn, setSfxOn, useMusicOn, useSfxOn } from "@/lib/sound";
import { useData, useSession } from "@/state/session";
import { PushCard } from "@/features/push-card";
import { detachPush } from "@/lib/web-push";
import { Tour } from "@/farm/tour";
import { LevelCard } from "@/features/level-card";
import { useState } from "react";
import { InstallCard } from "@/ui/install-card";
import { Avatar, Btn, Card, confirmSheet, flash, flashError, Screen, Section, T, Toggle } from "@/kit";

export default function MePage() {
  const { me } = useSession();
  const home = useData<ActivityCard[]>("/home");
  const canDelete = useFeature("deleteAccount");
  const [tour, setTour] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false); // 個人資訊卡預設收合（杜杜龍 2026-12-02）
  const music = useMusicOn();
  const sfx = useSfxOn();
  return (
    <Screen title="我的" back={false}>
        <LevelCard />
        {/* 個人資訊（杜杜龍 2026-12-02）：頭像＋暱稱、中心、獎銜、安麗編號、上手白金、上手鑽石；整張點一下直接到中央會員中心。上方的動畫橫幅已移除。 */}
        <Card onPress={() => setInfoOpen((v) => !v)} style={{ gap: 12 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
            <Avatar name={me?.name || "會員"} url={me?.avatarUrl} sizePx={64} />
            <View style={{ flex: 1 }}>
              <T bold>{me?.profile?.nickname || me?.name || "會員"}</T>
              <T tiny muted>{me?.superAdmin ? "超級管理員・" : ""}資料來自會員中心，點一下{infoOpen ? "收合" : "展開"}</T>
            </View>
            <T muted>{infoOpen ? "▲" : "▼"}</T>
          </View>
          {infoOpen ? [
            ["暱稱", me?.profile?.nickname || me?.name],
            ["中心", me?.profile?.center],
            ["獎銜", me?.profile?.rank],
            ["安麗編號", me?.profile?.memberNo],
            ["上手白金", me?.profile?.uplinePlatinum],
            ["上手鑽石", me?.profile?.uplineDiamond],
          ].map(([k, v]) => (
            <View key={k} style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
              <T small muted style={{ width: 72 }}>{k}</T>
              <T style={{ flex: 1 }}>{v || "—"}</T>
            </View>
          )) : null}
          {infoOpen ? <Btn flex={false} kind="grey" label="前往會員中心修改" onPress={() => openMemberCenter().catch(flashError)} /> : null}
        </Card>
        <Section title="我的作業檔案" />
        {(home.data ?? []).map((a) => (
          <Card key={a.id} onPress={() => router.push(`/files/${a.id}`)} style={{ flexDirection: "row", alignItems: "center" }}>
            <View style={{ flex: 1 }}>
              <T bold>{a.title}</T>
              <T tiny muted>{a.filesPurged ? "檔案已刪除，成績保留" : "下載我的作業備份"}</T>
            </View>
            <T muted>›</T>
          </Card>
        ))}
        {me?.superAdmin ? (
          <>
            <Section title="管理" />
            <Card onPress={() => router.push("/settings/upload")} style={{ flexDirection: "row", alignItems: "center" }}>
              <View style={{ flex: 1 }}>
                <T bold>上傳設定</T>
                <T tiny muted>照片、影片壓縮畫質（與行動大學共用同一份）</T>
              </View>
              <T muted>›</T>
            </Card>
            <Card onPress={() => router.push("/settings/levels")} style={{ flexDirection: "row", alignItems: "center" }}>
              <View style={{ flex: 1 }}>
                <T bold>等級規則</T>
                <T tiny muted>調整經驗值算法與升級門檻（等級跨課程累積、無上限）</T>
              </View>
              <T muted>›</T>
            </Card>
            <Card onPress={() => router.push("/settings/coins")} style={{ flexDirection: "row", alignItems: "center" }}>
              <View style={{ flex: 1 }}>
                <T bold>金幣獎勵</T>
                <T tiny muted>調整每次繳交與各任務的金幣數量</T>
              </View>
              <T muted>›</T>
            </Card>
            <Card onPress={() => router.push("/settings/music")} style={{ flexDirection: "row", alignItems: "center" }}>
              <View style={{ flex: 1 }}>
                <T bold>背景音樂</T>
                <T tiny muted>新增遊戲背景音樂，所有人隨機播放（音量原曲的 5%）</T>
              </View>
              <T muted>›</T>
            </Card>
            <Card onPress={() => router.push("/settings/backups")} style={{ flexDirection: "row", alignItems: "center" }}>
              <View style={{ flex: 1 }}>
                <T bold>備份還原</T>
                <T tiny muted>每週備份的預覽與還原（還原正式資料須杜杜龍核准）</T>
              </View>
              <T muted>›</T>
            </Card>
          </>
        ) : null}
        <Btn kind="grey" flex={false} icon="help-circle-outline" label="再看一次新手導覽" onPress={() => setTour(true)} />
        <Tour forceOpen={tour} onClose={() => setTour(false)} />
        <Section title="音樂與音效" />
        <Card>
          <Toggle label="背景音樂" value={music} onChange={setMusicOn} />
          <Toggle label="音效" note="點一下、滑動國旗的聲音" value={sfx} onChange={setSfxOn} />
          <T tiny muted>網頁版第一次點畫面後開始播放。</T>
        </Card>
        <Section title="通知" />
        <InstallCard />
        <PushCard />
        <Section title="帳號" />
        <Card style={{ gap: 10 }}>
          <Btn kind="grey" flex={false} label="編輯會員資料" onPress={() => openMemberCenter().catch(flashError)} />
          <Btn kind="grey" flex={false} label="隱私權政策" onPress={() => (Platform.OS === "web" ? window.open(PRIVACY_URL, "_blank") : Linking.openURL(PRIVACY_URL))} />
          <Btn
            kind="grey"
            flex={false}
            label="登出所有 App"
            onPress={async () => {
              if (!(await confirmSheet("登出所有 App？", "這支裝置上所有寰宇 App 都會一起登出。", "登出"))) return;
              if (!webLoginAvailable()) return devSignOut();
              await detachPush(); // 這支裝置不再收這位會員的通知
              await signOutAll();
            }}
          />
          {canDelete ? <Btn
            kind="cancel"
            flex={false}
            label="刪除帳號"
            onPress={async () => {
              if (!(await confirmSheet("刪除帳號？", "會刪除你在所有寰宇 App 的帳號與資料，無法復原。", "刪除", true, true))) return;
              try {
                const r = await deleteAccount();
                if (r === "done") flash("帳號已刪除");
              } catch (e) {
                flashError(e);
              }
            }}
          /> : null}
        </Card>
        <T tiny muted style={{ textAlign: "center" }}>寰宇繳作業系統 {APP_VERSION}・串接 {INTEGRATED_VERSION}</T>
    </Screen>
  );
}
