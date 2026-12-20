import assert from "node:assert/strict";
import test from "node:test";
import { readLinkPreview, socialEmbedUrl } from "../src/core/link-preview.ts";

test("Facebook／Instagram 影片網址換成官方嵌入播放器網址", () => {
  assert.equal(socialEmbedUrl(["https://www.facebook.com/reel/1634222737995600/?rdid=x"], true), "https://www.facebook.com/plugins/video.php?href=https%3A%2F%2Fwww.facebook.com%2Fwatch%2F%3Fv%3D1634222737995600&show_text=false");
  assert.match(socialEmbedUrl(["https://www.facebook.com/61597062397724/videos/%E5%B8%B8/1634222737995600/"], true) ?? "", /1634222737995600/);
  assert.match(socialEmbedUrl(["https://www.facebook.com/watch/?v=123456789"], true) ?? "", /123456789/);
  assert.equal(socialEmbedUrl(["https://www.instagram.com/reel/Cabc_123-x/?igsh=1"], false), "https://www.instagram.com/reel/Cabc_123-x/embed/");
  assert.equal(socialEmbedUrl(["https://www.instagram.com/p/Cabc_123/"], false), null); // 貼文是照片：不當影片
  assert.equal(socialEmbedUrl(["https://www.instagram.com/p/Cabc_123/"], true), "https://www.instagram.com/p/Cabc_123/embed/");
  assert.equal(socialEmbedUrl(["https://example.com/reel/1234567"], true), null);
  assert.equal(socialEmbedUrl(["https://www.facebook.com/somepage/posts/123456789"], false), null);
});

test("讀公開網頁：跟著轉址，取預覽圖、播放器網址、影片長度", async () => {
  const pages: Record<string, Response> = {
    "https://www.facebook.com/share/v/abc": new Response(null, { status: 302, headers: { location: "https://www.facebook.com/reel/1634222737995600/?rdid=1" } }),
    "https://www.facebook.com/reel/1634222737995600/?rdid=1": new Response('<html><head><meta property="og:type" content="video.other" /><meta property="og:image" content="https://scontent.xx.fbcdn.net/a.jpg?x=1&amp;y=2" /></head><body>"playable_duration_in_ms":104600</body></html>', { headers: { "content-type": "text/html; charset=utf-8" } }),
    "https://blog.example.com/post": new Response('<head><meta content="/img/cover.png" property="og:image"></head>', { headers: { "content-type": "text/html" } }),
  };
  const f = (async (u: string) => pages[u] ?? new Response("", { status: 404 })) as unknown as typeof fetch;
  const fb = await readLinkPreview("https://www.facebook.com/share/v/abc", f);
  assert.equal(fb.image, "https://scontent.xx.fbcdn.net/a.jpg?x=1&y=2");
  assert.equal(fb.seconds, 105);
  assert.match(fb.embedUrl ?? "", /plugins\/video\.php/);
  const web = await readLinkPreview("https://blog.example.com/post", f);
  assert.deepEqual(web, { ok: true, video: false, image: "https://blog.example.com/img/cover.png", embedUrl: null, seconds: 0 }, "一般網頁：讀到了、不是影片");
  assert.deepEqual(await readLinkPreview("https://192.168.1.1/x", f), { image: null, embedUrl: null, seconds: 0 }); // 內網不連
});
