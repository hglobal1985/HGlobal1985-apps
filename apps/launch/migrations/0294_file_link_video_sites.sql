-- 課程檔案下載：影音平台與社群媒體的連結算「影片」（杜杜龍 2026-12-19「如果是其他的社群媒體網址，也要算入影片」）。
-- 網域清單與 contract/files.ts 的 VIDEO_SITE_HOSTS 相同；這裡只轉換已經存在的連結（網域相同或是它的子網域）。
UPDATE file_meta SET ftype = 'video'
 WHERE ftype != 'video' AND item_id IN (
   WITH sites(h) AS (VALUES ('youtube.com'), ('youtu.be'), ('youtube-nocookie.com'), ('vimeo.com'), ('dailymotion.com'), ('dai.ly'), ('twitch.tv'), ('rumble.com'), ('odysee.com'), ('bilibili.com'), ('b23.tv'), ('nicovideo.jp'), ('nico.ms'), ('youku.com'), ('iqiyi.com'), ('ixigua.com'), ('v.qq.com'), ('loom.com'), ('streamable.com'), ('wistia.com'), ('mux.com'), ('cloudflarestream.com'), ('videos.cloudflarestream.com'), ('facebook.com'), ('fb.com'), ('fb.watch'), ('fb.me'), ('instagram.com'), ('instagr.am'), ('threads.net'), ('threads.com'), ('x.com'), ('twitter.com'), ('t.co'), ('tiktok.com'), ('douyin.com'), ('iesdouyin.com'), ('kuaishou.com'), ('xiaohongshu.com'), ('xhslink.com'), ('weibo.com'), ('weibo.cn'), ('snapchat.com'), ('linkedin.com'), ('lnkd.in'), ('voom.line.me'), ('linevoom.line.me'), ('pinterest.com'), ('pin.it'), ('reddit.com'), ('redd.it'), ('bsky.app'), ('dcard.tw'), ('lemon8-app.com')),
   links AS (
     SELECT id, lower(substr(url, instr(url, '://') + 3)) AS rest FROM locker_items
      WHERE owner_sub = 'fm-library' AND kind = 'link' AND url IS NOT NULL AND instr(url, '://') > 0
   ),
   hosts AS (SELECT id, CASE WHEN instr(rest, '/') > 0 THEN substr(rest, 1, instr(rest, '/') - 1) ELSE rest END AS host FROM links)
   SELECT hosts.id FROM hosts JOIN sites ON hosts.host = sites.h OR hosts.host LIKE '%.' || sites.h
 );
