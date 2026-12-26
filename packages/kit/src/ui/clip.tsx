/** 相簿裡的短片（手機 App 版）：先看得到封面，播放等包成 App 時接上。 */
import { Img } from "./img";

export const Clip = ({ poster, label }: { src: string; poster?: string; label?: string; stop?: boolean }) => <Img src={poster ?? null} w={1600} fill fit="contain" eager clear alt={label} fallback="none" />;
