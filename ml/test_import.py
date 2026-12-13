import csv,tempfile,unittest
from pathlib import Path
from import_clinical import prepare

class DataImportTests(unittest.TestCase):
    def test_distinct_splits_and_overlap_detection(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp);source=root/"fixture.csv"
            cases=[]
            for split in ["train","validation","test"]:
                for p,c in zip(["critical","urgent","routine"],["general","respiratory","cardiology"]):
                    cases.append([f"Fictional input {split} {c}",f"{split}-{p}",p,c,split])
            def write():
                with source.open('w',newline='') as f:
                    w=csv.writer(f);w.writerow(["text","case_group","priority","category","split"]);w.writerows(cases)
            write();prepare(source,root/"out")
            self.assertTrue((root/"out/test.csv").exists())
            cases[-1][1]=cases[0][1];write()
            with self.assertRaisesRegex(ValueError,"crosses splits"):
                prepare(source,root/"out")
