import { useEffect, useState, type ReactNode } from "react";
import { api, type LockerMine } from "@/api/client";
import { chatPickSupported, pickChatFiles } from "@/features/chat/chat-pick";
import { CHAT_FILE_ACCEPT, ChatCoursePick, ChatLockerPick, ChatPlusSheet, ChatStagePick, type ChatPlusPick } from "@/features/chat/chat-plus";
import { ChatForward } from "@/features/chat/chat-forward";
import { uploadLockerFiles } from "@/features/locker/locker-upload";
import { startUploadTask } from "@/features/upload/upload-tasks";
import { useSession } from "@/state/session";
import { useUiConfig } from "@/state/ui-config";
import { flashText } from "@/ui/flash-notice";

// 我能不能傳檔案（有沒有自己的 Line雲端頻道）：這次開 App 只問一次。
let mineOnce: Promise<LockerMine> | null = null;
const lockerMine = () => (mineOnce ??= api<LockerMine>("GET", "/locker/mine").catch((e) => ((mineOnce = null), Promise.reject(e))));

/**
 * 聊天的「＋」整套（杜杜龍 2026-12-22：「總部秘書發送訊息，要跟一般會員聊天可＋的選項統一一致，共用元件模版才不會亂」）。
 * 聊天室輸入列左邊的＋、群發頁的＋都用這一個，不可以各寫各的：上拉選單（照片、影片、檔案、我的雲端、我的上台、課程教材、好友名片）、
 * 各自的挑選畫面、先存進自己 Line雲端頻道再傳（背景上傳）都在這裡。呼叫的畫面只要說「選好之後要做什麼」：
 * - onItems：選到／上傳好的檔案編號（自己 Line雲端頻道裡的）
 * - onText：課程教材、我的上台（名稱＋網址的一段文字）
 * - onContacts：好友名片（會員編號）
 * 回傳 open（打開＋選單）與 node（要放進畫面的面板，放在畫面最外層）。
 */
export function useChatPlus(o: { onItems: (itemIds: string[]) => Promise<void>; onText: (text: string) => Promise<void>; onContacts: (subs: string[]) => Promise<void> }): { open: () => void; node: ReactNode } {
  const { member } = useSession();
  const { config } = useUiConfig();
  const [canFile, setCanFile] = useState<{ ok: boolean; why: string } | null>(null);
  const [plus, setPlus] = useState(false);
  const [lockerPick, setLockerPick] = useState(false);
  const [coursePick, setCoursePick] = useState(false);
  const [stagePick, setStagePick] = useState(false);
  const [contactPick, setContactPick] = useState(false);
  // 能不能傳檔案：檔案只存在自己的 Line雲端頻道，所以要先有雲頻道（還沒有的人按鈕是灰色的，下面小字說明原因）。
  useEffect(() => {
    if (!chatPickSupported) return setCanFile({ ok: false, why: "手機 App 版還不能傳檔案，請用瀏覽器打開行動大學" });
    let alive = true;
    lockerMine()
      .then((m) => alive && setCanFile(m.locker?.can.edit ? { ok: true, why: "" } : { ok: false, why: m.eligibleUnsure ? "還在確認你的 Line雲端頻道資格，請稍後再試" : `傳送的檔案會存進你自己的 Line雲端頻道。你目前還沒有 Line雲端頻道（${m.minRankName || "指定獎銜"}以上才有），所以暫時不能傳檔案` }))
      .catch(() => alive && setCanFile(null));
    return () => {
      alive = false;
    };
  }, []);
  const attach = async (accept?: string) => {
    if (!member) return;
    if (canFile && !canFile.ok) return flashText(canFile.why);
    const files = await pickChatFiles(accept);
    if (!files.length) return;
    // 先存進自己的 Line雲端頻道「聊天檔案」資料夾（固定私密；同一個檔案已經存過就直接用那一個），再把檔案編號交出去。
    let folder = "";
    try {
      folder = (await api<{ id: string }>("POST", "/locker/chat-folder")).id;
    } catch (e) {
      return flashText((e as Error).message);
    }
    // 背景上傳（杜杜龍 2026-12-18）：登記成全站上傳工作，離開這一頁也繼續傳；進度在上方工具列正下方的狀態列。
    const job = startUploadTask(`上傳中：${files[0]!.name}`);
    const up = await uploadLockerFiles(member.sub, folder, files, config.app.lockerFileMaxMb, job.update, "private", undefined, true, job.signal).finally(job.done);
    if (job.signal.aborted) flashText("已取消上傳");
    if (up.ids.length) await o.onItems(up.ids);
    if (up.errors.length) flashText(up.errors[0]!);
  };
  const onPlus = (k: ChatPlusPick) => {
    setPlus(false);
    // 照片、影片直接打開手機的照片／影片挑選（不出現「檔案」等其他選項）。
    if (k === "photo") void attach("image/*");
    else if (k === "video") void attach("video/*");
    // 檔案：只列文件類（不給相機、攝影機選項，直接進手機的檔案選擇頁）。
    else if (k === "file") void attach(CHAT_FILE_ACCEPT);
    else if (k === "contact") setContactPick(true);
    else if (k === "course") setCoursePick(true);
    else if (k === "stage") setStagePick(true);
    else setLockerPick(true);
  };
  const node = (
    <>
      {plus ? <ChatPlusSheet canFile={canFile} onPick={onPlus} onClose={() => setPlus(false)} /> : null}
      {lockerPick && member ? <ChatLockerPick owner={member.sub} onSend={o.onItems} onClose={() => setLockerPick(false)} /> : null}
      {stagePick && member ? <ChatStagePick me={member.sub} onSend={o.onText} onClose={() => setStagePick(false)} /> : null}
      {coursePick ? <ChatCoursePick onSend={o.onText} onClose={() => setCoursePick(false)} /> : null}
      {contactPick ? <ChatForward pickOnly={{ title: "選擇要傳的聯絡人", button: "傳送", onPick: o.onContacts }} onClose={() => setContactPick(false)} onDone={() => setContactPick(false)} /> : null}
    </>
  );
  return { open: () => setPlus(true), node };
}
