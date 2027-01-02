/** 這台瀏覽器播不播得了壓小的聲音（Opus）。 */
import { playsOpus } from "@shared/opus.ts";

export const OPUS = typeof document !== "undefined" && playsOpus((t) => document.createElement("audio").canPlayType(t));
