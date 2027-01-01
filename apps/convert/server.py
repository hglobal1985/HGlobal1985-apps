"""
轉檔容器裡的小伺服器（只接受 learn-convert 這個 Worker 轉進來的請求，外面連不到）。
POST /cover?ext=ppt  內容＝檔案本身 → 回第一頁 JPEG（標頭 x-pages＝總頁數）。
POST /text?ext=pptx  內容＝檔案本身 → 回 JSON：每一頁的文字＋要交給 AI 看的圖（杜杜龍 2026-12-19「所有檔案的文字納入搜尋」「簡報中的插圖也要列入文字圖片辨識」）。
POST /audio?ext=m4a&to=small 內容＝聲音 → 壓成 M4A：22.05 kHz、單聲道、48k（YouTube 聲音存檔用；杜杜龍 2027-01-01）。
POST /audio?ext=avi 內容＝影片或音檔 → 只抽出聲音，回單聲道 MP3（逐字稿用；杜杜龍 2026-12-20「讀不到的格式改用轉檔伺服器只抽聲音」）。
     不處理畫面，1 小時的影片約 1～2 分鐘。
GET  /health         → ok
Office 一次只轉一份（LibreOffice 同時開兩份容易出錯）；每份最多 150 秒。

關機（杜杜龍 2026-12-24）：收到 SIGTERM 就不再接新工作、結束 LibreOffice 等子程序，然後自己結束（幾秒內）。
以前沒有處理這個訊號，容器裡的 1 號程序又會直接忽略沒處理的訊號，所以閒置時一直關不掉、一直計費。
"""
import base64, hashlib, io, json, os, re, shutil, signal, subprocess, tempfile, threading, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, parse_qs

EXTS = {"ppt", "pps", "pot", "pptx", "ppsx", "doc", "dot", "docx", "xls", "xlsx", "rtf", "odp", "odt", "ods"}
TEXT_EXTS = EXTS | {"pdf"}
MAX_PAGES = 400      # 一份最多讀幾頁
MAX_IMGS = 80        # 一份最多交出幾張圖給 AI 看（同一張圖重複出現只算一次）
MIN_PX = (200, 100)  # 圖片本身太小（小圖示、項目符號）不看
MIN_IN = (1.5, 1.0)  # 在頁面上顯示得太小（角落的 Logo）不看，單位：英吋
EMPTY_PAGE = 20      # 一頁文字少於這麼多字、又沒有大圖＝整頁畫成圖給 AI 看（掃描檔、文字轉成外框的簡報）

STOPPING = threading.Event()  # 正在關機
PLOCK = threading.Lock()
PROCS = set()   # 正在跑的子程序（關機時全部結束）
ACTIVE = set()  # 正在處理的請求


class Stopping(Exception):
    pass


def kill_group(p):
    """連同它開出來的子程序一起結束（soffice 只是外殼，真正在跑的是它再開的 soffice.bin）。"""
    try:
        os.killpg(p.pid, signal.SIGKILL)
    except (ProcessLookupError, PermissionError):
        pass


def run(args, timeout):
    """跑一個外部程式並收下輸出；超過時間或正在關機就整組結束。"""
    with PLOCK:
        if STOPPING.is_set():
            raise Stopping()
        p = subprocess.Popen(args, stdout=subprocess.PIPE, stderr=subprocess.PIPE, start_new_session=True)
        PROCS.add(p)
    try:
        out, err = p.communicate(timeout=timeout)
    except subprocess.TimeoutExpired:
        kill_group(p)
        p.wait()
        raise
    finally:
        with PLOCK:
            PROCS.discard(p)
        p.stdout.close()
        p.stderr.close()
    if STOPPING.is_set():
        raise Stopping()  # 可能是被關機中斷的，結果不能用
    return subprocess.CompletedProcess(args, p.returncode, out, err)


def to_pdf(d, src, ext):
    if ext == "pdf":
        return src
    with LOCK:
        run(["soffice", "--headless", "--norestore", f"-env:UserInstallation=file://{d}/lo", "--convert-to", "pdf", "--outdir", d, src], timeout=150)
    pdf = os.path.join(d, "in.pdf")
    return pdf if os.path.exists(pdf) else None


def jpeg(path):
    from PIL import Image
    im = Image.open(path)
    im = im.convert("RGB")
    im.thumbnail((1280, 1280))
    out = io.BytesIO()
    im.save(out, "JPEG", quality=80)
    return out.getvalue(), im.size


def extract_text(d, pdf):
    info = run(["pdfinfo", pdf], timeout=30).stdout.decode(errors="ignore")
    m = re.search(r"^Pages:\s+(\d+)", info, re.M)
    total = int(m.group(1)) if m else 0
    n = min(total, MAX_PAGES)
    raw = run(["pdftotext", "-f", "1", "-l", str(max(n, 1)), "-enc", "UTF-8", pdf, "-"], timeout=120).stdout.decode("utf-8", errors="ignore")
    texts = raw.split("\f")
    pages = [{"n": i + 1, "text": re.sub(r"[ \t]+\n", "\n", (texts[i] if i < len(texts) else "")).strip(), "imgs": []} for i in range(n)]
    # 頁面裡的圖：先列清單（頁碼、大小、在頁面上的解析度），挑夠大的
    lst = run(["pdfimages", "-f", "1", "-l", str(max(n, 1)), "-list", pdf], timeout=60).stdout.decode(errors="ignore").splitlines()[2:]
    want = {}
    for line in lst:
        c = line.split()
        if len(c) < 14 or c[2] != "image":
            continue
        page, num, w, h = int(c[0]), int(c[1]), int(c[3]), int(c[4])
        try:
            xp, yp = float(c[12]), float(c[13])
        except ValueError:
            continue
        if w < MIN_PX[0] or h < MIN_PX[1] or xp <= 0 or yp <= 0 or w / xp < MIN_IN[0] or h / yp < MIN_IN[1]:
            continue
        want[num] = page
    seen = set()
    count = 0
    if want:
        run(["pdfimages", "-f", "1", "-l", str(max(n, 1)), "-png", "-p", pdf, os.path.join(d, "im")], timeout=180)
        for f in sorted(os.listdir(d)):
            mm = re.match(r"im-(\d+)-(\d+)\.png$", f)
            if not mm or int(mm.group(2)) not in want or count >= MAX_IMGS:
                continue
            page = int(mm.group(1))
            path = os.path.join(d, f)
            with open(path, "rb") as fh:
                h = hashlib.sha1(fh.read()).hexdigest()
            if h in seen:
                pages[page - 1]["imgs"].append({"h": h})  # 同一張圖：只記這一頁也有，不重複交出
                continue
            seen.add(h)
            try:
                b, size = jpeg(path)
            except Exception:
                continue
            pages[page - 1]["imgs"].append({"h": h, "w": size[0], "ht": size[1], "b64": base64.b64encode(b).decode()})
            count += 1
    # 幾乎沒有文字、也沒有大圖的頁：整頁畫成圖
    for p in pages:
        if count >= MAX_IMGS:
            break
        if len(re.sub(r"\s", "", p["text"])) >= EMPTY_PAGE or p["imgs"]:
            continue
        base = os.path.join(d, f"pg{p['n']}")
        run(["pdftoppm", "-f", str(p["n"]), "-l", str(p["n"]), "-singlefile", "-png", "-scale-to", "1400", pdf, base], timeout=60)
        if not os.path.exists(base + ".png"):
            continue
        try:
            b, size = jpeg(base + ".png")
        except Exception:
            continue
        h = hashlib.sha1(b).hexdigest()
        p["imgs"].append({"h": h, "w": size[0], "ht": size[1], "b64": base64.b64encode(b).decode(), "page": True})
        count += 1
    return {"pages": total, "items": pages}
MAX = 500 * 1024 * 1024
AUDIO_MAX = 2 * 1024 * 1024 * 1024  # 抽聲音的檔案上限（容器硬碟 8GB）
AUDIO_EXTS = {"mp4", "m4v", "mov", "m4a", "avi", "mkv", "webm", "wmv", "asf", "flv", "mpg", "mpeg", "ts", "mts", "m2ts", "3gp", "3g2", "ogv", "ogg", "oga", "opus", "rm", "rmvb", "vob", "mxf", "wav", "aac", "flac", "wma", "amr", "aiff", "aif", "caf", "mp3", "bin"}
LOCK = threading.Lock()


def to_mp3(d, src):
    """只抽聲音：單聲道、32kHz、48kbps 的 MP3（1 小時約 21MB；語音辨識夠用）。不解碼畫面（-vn），所以很快。"""
    out = os.path.join(d, "out.mp3")
    run(["ffmpeg", "-nostdin", "-hide_banner", "-loglevel", "error", "-y", "-i", src, "-vn", "-sn", "-dn", "-ac", "1", "-ar", "32000", "-c:a", "libmp3lame", "-b:a", "48k", "-f", "mp3", out], timeout=1200)
    return out if os.path.exists(out) and os.path.getsize(out) > 2000 else None


def to_small(d, src):
    """壓成 M4A（AAC）：22.05 kHz、單聲道、48kbps，1 小時約 22MB。目錄放最前面，手機不用整個下載完就能播。"""
    out = os.path.join(d, "out.m4a")
    run(["ffmpeg", "-nostdin", "-hide_banner", "-loglevel", "error", "-y", "-i", src, "-vn", "-sn", "-dn", "-map_metadata", "-1", "-ac", "1", "-ar", "22050", "-c:a", "aac", "-b:a", "48k", "-movflags", "+faststart", out], timeout=1200)
    return out if os.path.exists(out) and os.path.getsize(out) > 2000 else None


class H(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def send(self, code, body=b"", ctype="text/plain; charset=utf-8", extra=None):
        self.send_response(code)
        self.send_header("content-type", ctype)
        self.send_header("content-length", str(len(body)))
        for k, v in (extra or {}).items():
            self.send_header(k, v)
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        self.send(200, b"ok") if self.path == "/health" else self.send(404, b"not found")

    def do_POST(self):
        if STOPPING.is_set():
            return self.send(503, "正在關機".encode())
        ACTIVE.add(self)
        try:
            self.convert()
        finally:
            ACTIVE.discard(self)

    def convert(self):
        u = urlparse(self.path)
        ext = (parse_qs(u.query).get("ext") or [""])[0].lower()
        n = int(self.headers.get("content-length") or 0)
        if u.path not in ("/cover", "/text", "/audio") or ext not in {"/text": TEXT_EXTS, "/audio": AUDIO_EXTS}.get(u.path, EXTS):
            return self.send(400, "不支援的格式".encode())
        if n <= 0 or n > (AUDIO_MAX if u.path == "/audio" else MAX):
            return self.send(413, "檔案太大或是空的".encode())
        d = tempfile.mkdtemp()
        try:
            src = os.path.join(d, "in." + ext)
            with open(src, "wb") as f:
                left = n
                while left > 0:
                    chunk = self.rfile.read(min(left, 1 << 20))
                    if not chunk:
                        break
                    f.write(chunk)
                    left -= len(chunk)
            if u.path == "/audio":
                small = (parse_qs(u.query).get("to") or [""])[0] == "small"
                made = (to_small if small else to_mp3)(d, src)
                if not made:
                    return self.send(422, "讀不出聲音".encode())
                with open(made, "rb") as f:
                    body = f.read()
                return self.send(200, body, "audio/mp4" if small else "audio/mpeg")
            pdf = to_pdf(d, src, ext)
            if not pdf:
                return self.send(422, "轉不出 PDF".encode())
            if u.path == "/text":
                body = json.dumps(extract_text(d, pdf), ensure_ascii=False).encode()
                return self.send(200, body, "application/json; charset=utf-8")
            info = run(["pdfinfo", pdf], timeout=30).stdout.decode(errors="ignore")
            m = re.search(r"^Pages:\s+(\d+)", info, re.M)
            run(["pdftoppm", "-f", "1", "-l", "1", "-singlefile", "-jpeg", "-jpegopt", "quality=85", "-scale-to", "1400", pdf, os.path.join(d, "p1")], timeout=60)
            jpg = os.path.join(d, "p1.jpg")
            if not os.path.exists(jpg):
                return self.send(422, "畫不出第一頁".encode())
            with open(jpg, "rb") as f:
                body = f.read()
            self.send(200, body, "image/jpeg", {"x-pages": m.group(1) if m else "0"})
        except subprocess.TimeoutExpired:
            self.send(504, "轉太久".encode())
        except Stopping:
            self.send(503, "正在關機".encode())
        finally:
            shutil.rmtree(d, ignore_errors=True)


def main():
    srv = ThreadingHTTPServer(("0.0.0.0", 8080), H)
    srv.daemon_threads = True
    r, w = os.pipe()
    for s in (signal.SIGTERM, signal.SIGINT):
        signal.signal(s, lambda *_: os.write(w, b"x"))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    os.read(r, 1)  # 一直等到收到關機訊號
    print("收到關機訊號，停止接新工作並結束", flush=True)
    STOPPING.set()
    srv.shutdown()
    with PLOCK:
        for p in PROCS:
            kill_group(p)
    end = time.monotonic() + 3  # 讓正在處理的請求回一句「正在關機」，最多等 3 秒
    while ACTIVE and time.monotonic() < end:
        time.sleep(0.05)
    os._exit(0)


main()
