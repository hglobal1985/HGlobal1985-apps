/** 手機 App 版還不能在聊天室選檔案（網頁版在 chat-pick.web.ts）。 */
export const chatPickSupported = false;
export async function pickChatFiles(): Promise<File[]> {
  return [];
}
