-- YouTube 聲音壓小的那一份（杜杜龍 2027-01-02：Opus、單聲道、24 kHz、32 kbps）。只新增，舊的程式照常能跑；原本的檔在 yt_audio，不動。
CREATE TABLE yt_small (
  video TEXT PRIMARY KEY,
  audio_key TEXT NOT NULL,
  bytes INTEGER NOT NULL,
  at TEXT NOT NULL
) WITHOUT ROWID;
