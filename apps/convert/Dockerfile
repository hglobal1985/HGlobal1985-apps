# 舊版 Office 檔轉封面（杜杜龍 2026-12-19「要現在就架」）：LibreOffice 把 .ppt .doc .xls… 轉成 PDF，再把第一頁畫成 JPEG。
# 逐字稿：讀不懂的影片格式只抽聲音（ffmpeg，杜杜龍 2026-12-20）。
# 也讀出每一頁的文字與插圖（文件內容搜尋＋逐字稿分頁，杜杜龍 2026-12-19）：pdftotext／pdfimages，插圖縮小用 python3-pil。
FROM debian:bookworm-slim
ENV DEBIAN_FRONTEND=noninteractive LANG=C.UTF-8
RUN apt-get update \
 && apt-get install -y --no-install-recommends libreoffice-impress libreoffice-writer libreoffice-calc poppler-utils python3 python3-pil ffmpeg fonts-noto-cjk fonts-noto-core fonts-dejavu-core \
 && rm -rf /var/lib/apt/lists/* /usr/share/doc/* /usr/share/man/*
# tini 當 1 號程序：關機訊號一定會轉給主程式，也會收掉結束的子程序（杜杜龍 2026-12-24：以前主程式自己當 1 號，關機訊號被忽略、閒置照樣計費）。
RUN apt-get update && apt-get install -y --no-install-recommends tini && rm -rf /var/lib/apt/lists/*
COPY server.py /srv/server.py
EXPOSE 8080
ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["python3", "-I", "/srv/server.py"]
