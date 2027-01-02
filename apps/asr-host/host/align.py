"""第三步：每個字是第幾秒講的。用 Qwen 官方的對齊模型，直接跑，不經過 vLLM。"""
import numpy as np
import torch

from .common import RATE, model
from .units import units

TOGETHER = 8


class Aligner:
    def __init__(self, device: str) -> None:
        from transformers import AutoModelForTokenClassification, AutoProcessor
        folder = model("forced-aligner")
        self.ready = AutoProcessor.from_pretrained(folder)
        self.net = AutoModelForTokenClassification.from_pretrained(folder, dtype=torch.bfloat16).to(device).eval()

    @torch.inference_mode()
    def align(self, parts: list[np.ndarray], texts: list[str]) -> list[list[list[float]]]:
        """每一段回 [[在原文的位置, 幾個字, 開始, 結束], …]，秒數從那一段的開頭算。"""
        split = [units(t) for t in texts]
        out: list[list[list[float]]] = [[] for _ in texts]
        # 長短差不多的排在一起，不浪費
        todo = sorted((i for i, u in enumerate(split) if u), key=lambda i: len(parts[i]))
        for n in range(0, len(todo), TOGETHER):
            some = todo[n:n + TOGETHER]
            inputs, words = self.ready.prepare_forced_aligner_inputs(
                audio=[parts[i] for i in some], transcript=[" ".join(w for _, w in split[i]) for i in some], language="Chinese")
            inputs = inputs.to(self.net.device, self.net.dtype)
            found = self.ready.decode_forced_alignment(
                logits=self.net(**inputs).logits, input_ids=inputs["input_ids"], word_lists=words,
                timestamp_token_id=self.net.config.timestamp_token_id)
            for i, times in zip(some, found):
                if [t["text"] for t in times] != [w for _, w in split[i]]:
                    raise RuntimeError(f"對時間的字和原文對不起來：{texts[i]}")
                end = len(parts[i]) / RATE
                out[i] = [[at, len(w), round(min(t["start_time"], end), 2), round(min(t["end_time"], end), 2)]
                          for (at, w), t in zip(split[i], times)]
        return out
