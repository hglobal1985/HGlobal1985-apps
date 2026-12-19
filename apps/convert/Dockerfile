# 舊版 Office 檔轉封面（杜杜龍 2026-12-19「要現在就架」）：LibreOffice 把 .ppt .doc .xls… 轉成 PDF，再把第一頁畫成 JPEG。
FROM debian:bookworm-slim
ENV DEBIAN_FRONTEND=noninteractive LANG=C.UTF-8
RUN apt-get update \
 && apt-get install -y --no-install-recommends libreoffice-impress libreoffice-writer libreoffice-calc poppler-utils python3 fonts-noto-cjk fonts-noto-core fonts-dejavu-core \
 && rm -rf /var/lib/apt/lists/* /usr/share/doc/* /usr/share/man/*
COPY server.py /srv/server.py
EXPOSE 8080
CMD ["python3", "-I", "/srv/server.py"]
