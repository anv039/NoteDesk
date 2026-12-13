import shutil,tarfile
from pathlib import Path
folder=Path("models");folder.mkdir(exist_ok=True)
names=["model.fp32.onnx","model.int8.onnx","tokenizer.json","manifest.json"]
with tarfile.open("bundle.tar.gz","r:gz") as archive:
    for name in names:
        item=archive.getmember(name)
        if not item.isreg(): raise ValueError(name)
        with archive.extractfile(item) as source, (folder/name).open("wb") as f:
            shutil.copyfileobj(source,f)
