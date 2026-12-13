import hashlib,tarfile
from pathlib import Path
out=Path("artifacts/model-bundle.tar.gz")
out.parent.mkdir(exist_ok=True)
with tarfile.open(out,"w:gz") as f:
    for name in ["model.fp32.onnx","model.int8.onnx","manifest.json","tokenizer.json"]:
        f.add(Path("models")/name,arcname=name)
with out.open("rb") as f:
    print(out,hashlib.file_digest(f,"sha256").hexdigest())
