/** 換成別人分享的那一段：第一支放它，後面接平常的推薦。 */
import { api } from "@kit/data";
import { flashText } from "@kit/ui";
import type { ReelFeed } from "@shared/stage.ts";
import { openStage } from "./open-stage.web.ts";

export function openReel(href: string): void {
  Promise.all([openStage(), api<ReelFeed>("GET", `/reels/feed?tab=for&open=${encodeURIComponent(href)}`)]).then(
    ([stage, feed]) => {
      stage.load(feed);
      if (feed.lost) flashText(feed.lost, "plain");
    },
    () => flashText("短影音打不開，請再試一次", "bad"),
  );
}
