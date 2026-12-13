"""Authored synthetic templates, separate wording families per split. No patient records."""
from itertools import product
from pathlib import Path
import csv
patterns = {
    "train":["{p} administrative priority. Route this {c} task.","For {c}: the queue flag is {p}.","Please file the {c} request at {p} priority.","{c} team received a {p} work item."],
    "validation":["Desk handoff: {c}. Assigned priority: {p}."],
    "test":["The {c} office has a new task marked {p}."],
}
def write(folder):
    folder.mkdir(exist_ok=True,parents=True)
    for split,forms in patterns.items():
        with (folder/f"{split}.csv").open("w",newline="",encoding="utf8") as f:
            w=csv.writer(f); w.writerow(["text","priority","category"])
            for p,c,form in product(["critical","urgent","routine"],["records","scheduling","results"],forms):
                w.writerow([form.format(p=p,c=c),p,c])
if __name__=="__main__":
    write(Path("artifacts/data"))
