"""Routing of fictional administrative work. No patient urgency estimation."""
import json
import os
import re
from pathlib import Path
from itertools import product

PRIORITIES = ["critical", "urgent", "routine"]
PROFILE = os.getenv("NOTE_PROFILE","administrative")
if PROFILE not in {"administrative","research"}:
    raise ValueError("Unknown NOTE_PROFILE")
CATEGORIES = ["records", "scheduling", "results"] if PROFILE == "administrative" else ["cardiology","respiratory","general"]
LABELS = list(product(PRIORITIES, CATEGORIES))

def unknown(version):
    return dict(priority=None, category=None, score=None, flagged=True, version=version)

def rules(text):
    if PROFILE == "research":
        return unknown("research-manual-review")
    words = set(re.findall(r"[a-z]+", text.lower()))
    priorities = [p for p in PRIORITIES if p in words]
    categories = [c for c in CATEGORIES if c in words]
    if len(priorities) != 1 or len(categories) != 1:
        return unknown("explicit-tags-v1")
    # A binary match score for two explicit tags; never a clinical probability.
    return dict(priority=priorities[0], category=categories[0], score=1.0,
                flagged=False, version="explicit-tags-v1")

class OnnxRouter:
    def __init__(self, folder, filename="model.int8.onnx"):
        import onnxruntime as ort
        from tokenizers import Tokenizer
        folder = Path(folder)
        self.meta = json.loads((folder / "manifest.json").read_text())
        if self.meta["labels"] != [list(x) for x in LABELS]:
            raise ValueError("Unexpected output labels")
        self.tokenizer = Tokenizer.from_file(str(folder / "tokenizer.json"))
        self.session = ort.InferenceSession(str(folder / filename), providers=["CPUExecutionProvider"])

    def predict(self, text):
        import numpy as np
        version = self.meta["version"]
        ids = self.tokenizer.encode(text).ids
        if len(ids) > self.meta["max_tokens"]:
            return unknown(version)
        tokens = np.asarray([ids], dtype=np.int64)
        logits = self.session.run(None, {"input_ids":tokens, "attention_mask":np.ones_like(tokens)})[0][0]
        probs = np.exp(logits - logits.max())
        probs /= probs.sum()
        idx = int(probs.argmax())
        p, c = LABELS[idx]
        score = float(probs[idx])
        return dict(priority=p, category=c, score=score, flagged=score < self.meta["threshold"], version=version)
