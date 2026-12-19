import { files } from "learn:static";
import { createWorker } from "./worker.ts";

export default createWorker(files);
// 聊天的小房間與信箱旗子（Durable Object，杜杜龍 2026-12-19；wrangler.jsonc 的 durable_objects）。
export { ChatInbox, ChatRoom } from "./chat-do.ts";
