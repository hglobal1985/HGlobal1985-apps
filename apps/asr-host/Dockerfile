# 逐字稿主機。官方 vLLM 0.36.0（CUDA 13.2、Python 3.14），從 Google 的鏡像站拿，用檢查碼鎖住內容。
# Cloud Run 的顯示卡驅動是 580，CUDA 13 整個系列都能跑。
FROM mirror.gcr.io/vllm/vllm-openai@sha256:c2e25b009b8319d13555ef770547208444d6d5d8ab6eed6ef407871863a32ec1

COPY host/requirements.txt /app/host/requirements.txt
# 官方映像用 UV_OVERRIDE 指定 CUDA 套件的版本（沒有檢查碼），和 --require-hashes 衝突；這裡不裝 CUDA 套件，所以拿掉
RUN env -u UV_OVERRIDE uv pip install --system --no-cache --no-deps --require-hashes -r /app/host/requirements.txt

COPY models/manifest.json /app/models/manifest.json
COPY host /app/host
WORKDIR /app

# 執行時一律不連外抓東西。
# Cloud Run 裡除了掛載的地方，寫檔案都是在用記憶體，所以暫存全部指到暫存磁碟（資料夾由 run.py 先建好）。
# 只有 vLLM 內部溝通的接口（不佔空間）留在 /tmp，不放到磁碟上。
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1 \
    HF_HUB_OFFLINE=1 TRANSFORMERS_OFFLINE=1 VLLM_NO_USAGE_STATS=1 DO_NOT_TRACK=1 \
    VLLM_WORKER_MULTIPROC_METHOD=spawn \
    ASR_MODELS=/mnt/models ASR_WORK=/scratch/asr \
    HOME=/scratch/home TMPDIR=/scratch/tmp VLLM_RPC_BASE_PATH=/tmp \
    HF_HOME=/scratch/hf XDG_CACHE_HOME=/scratch/cache VLLM_CACHE_ROOT=/scratch/vllm \
    TORCHINDUCTOR_CACHE_DIR=/scratch/torch TRITON_CACHE_DIR=/scratch/triton

# 沒過就不會打包成功：要用的東西都載得進來、聲音格式解得開、切段和整理文字的考試都過。
RUN mkdir -p /scratch/home /scratch/tmp \
 && python3 -c "import onnxruntime, silero_vad, torchaudio.compliance.kaldi, transformers.models.nemotron3_diarization, transformers.models.qwen3_asr; from silero_vad import load_silero_vad; load_silero_vad(sequence=True)" \
 && ffmpeg -nostdin -v error -f lavfi -i sine=d=2 -ac 1 -ar 24000 -c:a libopus -f mp4 /tmp/a.m4a \
 && test "$(ffmpeg -nostdin -v error -i /tmp/a.m4a -ac 1 -ar 16000 -f f32le - | wc -c)" -gt 100000 \
 && rm /tmp/a.m4a \
 && python3 -m unittest host.test_host \
 && rm -rf /scratch

ENTRYPOINT ["python3", "-m", "host.run"]
