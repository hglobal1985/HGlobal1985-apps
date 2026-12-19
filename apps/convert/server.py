"""
轉檔容器裡的小伺服器（只接受 learn-convert 這個 Worker 轉進來的請求，外面連不到）。
POST /cover?ext=ppt  內容＝檔案本身 → 回第一頁 JPEG（標頭 x-pages＝總頁數）。
GET  /health         → ok
一次只轉一份（LibreOffice 同時開兩份容易出錯）；每份最多 150 秒。
"""
import os, re, shutil, subprocess, tempfile, threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, parse_qs

EXTS = {"ppt", "pps", "pot", "pptx", "ppsx", "doc", "dot", "docx", "xls", "xlsx", "rtf", "odp", "odt", "ods"}
MAX = 500 * 1024 * 1024
LOCK = threading.Lock()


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
        u = urlparse(self.path)
        ext = (parse_qs(u.query).get("ext") or [""])[0].lower()
        n = int(self.headers.get("content-length") or 0)
        if u.path != "/cover" or ext not in EXTS:
            return self.send(400, "不支援的格式".encode())
        if n <= 0 or n > MAX:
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
            with LOCK:
                r = subprocess.run(["soffice", "--headless", "--norestore", f"-env:UserInstallation=file://{d}/lo", "--convert-to", "pdf", "--outdir", d, src], capture_output=True, timeout=150)
            pdf = os.path.join(d, "in.pdf")
            if not os.path.exists(pdf):
                return self.send(422, ("轉不出 PDF：" + r.stderr.decode(errors="ignore")[-200:]).encode())
            info = subprocess.run(["pdfinfo", pdf], capture_output=True, timeout=30).stdout.decode(errors="ignore")
            m = re.search(r"^Pages:\s+(\d+)", info, re.M)
            subprocess.run(["pdftoppm", "-f", "1", "-l", "1", "-singlefile", "-jpeg", "-jpegopt", "quality=85", "-scale-to", "1400", pdf, os.path.join(d, "p1")], capture_output=True, timeout=60)
            jpg = os.path.join(d, "p1.jpg")
            if not os.path.exists(jpg):
                return self.send(422, "畫不出第一頁".encode())
            with open(jpg, "rb") as f:
                body = f.read()
            self.send(200, body, "image/jpeg", {"x-pages": m.group(1) if m else "0"})
        except subprocess.TimeoutExpired:
            self.send(504, "轉太久".encode())
        finally:
            shutil.rmtree(d, ignore_errors=True)


ThreadingHTTPServer(("0.0.0.0", 8080), H).serve_forever()
