/**
 * 全站存聲音檔的固定格式（杜杜龍 2027-01-02 定案、永久）：YouTube 壓小的聲音、文字轉語音，存進檔案桶的都用這一種。
 * 用安卓（Chrome 159）和 iPad（Safari 27.3）實測過：播放、跳到中間、長度、關螢幕繼續聽都對。完整說明在 docs/new/聲音格式.md。
 * 後台「YouTube 聲音」、Mac 的壓縮程式（apps/learn/scripts/mac-opus.mjs）都看這一份；要改，先問杜杜龍、先用真的手機測。
 */
export const OPUS_MIME = "audio/mp4";
/** 問瀏覽器播不播得了。兩種寫法都要問：iPad、iPhone 只認大寫開頭的，小寫的會說不會（2027-01-02 在 iPad 27.3 量到）；有一種說會就是會。 */
export const OPUS_TYPES = ['audio/mp4; codecs="opus"', 'audio/mp4; codecs="Opus"'] as const;
export const playsOpus = (can: (type: string) => string): boolean => OPUS_TYPES.some((t) => can(t) !== "");
/** 壓縮的參數（ffmpeg）：放在「-i 來源」和「輸出檔」中間。 */
export const OPUS_ARGS = ["-map", "0:a:0", "-vn", "-map_metadata", "-1", "-ac", "1", "-ar", "24000", "-c:a", "libopus", "-b:a", "32k", "-vbr", "on", "-application", "audio", "-frame_duration", "20", "-movflags", "+faststart", "-f", "mp4"] as const;
export const OPUS_FACTS: readonly (readonly [string, string])[] = [
  ["聲音的壓法", "Opus"],
  ["包裝", "MP4，目錄放在檔案最前面"],
  ["副檔名", ".m4a"],
  ["檔案類型", OPUS_MIME],
  ["聲道", "單聲道"],
  ["取樣率", "24 kHz"],
  ["音質", "32 kbps"],
  ["大小", "一小時大約 14 MB"],
];
/** 一整段可以直接貼給別的 AI。 */
export const OPUS_NOTE = `寰宇行動大學的聲音檔固定格式（2027-01-02 定案，存進 R2 一律用這一種）

${OPUS_FACTS.map(([k, v]) => `- ${k}：${v}`).join("\n")}

壓縮指令：
ffmpeg -nostdin -y -i 來源檔 ${OPUS_ARGS.join(" ")} 輸出檔.m4a

注意：
1. 存進 R2 的檔案類型寫 ${OPUS_MIME}。
2. 不要用 .opus 或 .ogg：iPad 會把 60 分鐘算成 81 分鐘；也不要用 CAF：安卓播不出來。
3. 從最原始的聲音壓一次就好（WAV、PCM 最好），不要先存成 MP3 再壓。
4. 壓好以後，用工具看取樣率會寫 48000：Opus 固定這樣寫，不是壓錯。
5. 播放前先問瀏覽器 ${OPUS_TYPES.map((t) => `canPlayType('${t}')`).join(" 和 ")}，兩種都要問（iPad、iPhone 只認大寫開頭的 Opus），有一種不是空白就播得了；兩種都空白的舊手機播不了，要另外給 M4A（AAC）。
6. 播放的網址要支援只拿一段（Range，回 206），才能跳到中間、在 iPhone 和 iPad 播。`;
