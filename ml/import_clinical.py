"""Prepare locally authored synthetic, reviewer-labeled research notes, already grouped/split."""
import argparse,csv
from pathlib import Path
from collections import defaultdict
def prepare(source,destination):
    buckets=defaultdict(list)
    groups={};texts=set()
    with source.open(encoding="utf-8-sig",newline="") as f:
        reader=csv.DictReader(f)
        fields={"text","case_group","priority","category","split"}
        if not fields.issubset(reader.fieldnames or []):
            raise ValueError("Required columns: "+", ".join(sorted(fields)))
        for i,row in enumerate(reader,2):
            row={k:row[k].strip() for k in fields}
            text=row["text"];group=row["case_group"];split=row["split"]
            if not group or not (1<=len(text)<=2000) or split not in {"train","validation","test"}:
                raise ValueError(f"Invalid group, text or split at row {i}")
            if row["category"] not in {"cardiology","respiratory","general"} or row["priority"] not in {"critical","urgent","routine"}:
                raise ValueError(f"Unsupported label at row {i}")
            if groups.setdefault(group,split)!=split:
                raise ValueError(f"Case group crosses splits at row {i}")
            key=" ".join(text.lower().split())
            if key in texts: raise ValueError(f"Repeated note at row {i}")
            texts.add(key)
            buckets[split].append(row)
    for split in ["train","validation","test"]:
        rows=buckets[split]
        if not rows or len({r["priority"] for r in rows})!=3 or len({r["category"] for r in rows})!=3:
            raise ValueError(f"Supply examples of every priority and category in {split}")
    destination.mkdir(exist_ok=True,parents=True)
    for split,rows in buckets.items():
        with (destination/f"{split}.csv").open("w",newline="",encoding="utf8") as f:
            w=csv.DictWriter(f,fieldnames=["text","priority","category","case_group"],extrasaction="ignore")
            w.writeheader();w.writerows(rows)
if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("csv",type=Path);args=p.parse_args()
    prepare(args.csv,Path("artifacts/research"))
