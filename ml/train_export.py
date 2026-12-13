"""Run from repo root with Python 3.11, using an internet-connected training machine."""
import argparse,csv,hashlib,json,sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"inference"))
import torch
from torch.utils.data import DataLoader
from transformers import AutoModelForSequenceClassification, AutoTokenizer, set_seed
from onnxruntime.quantization import quantize_dynamic,QuantType
from sklearn.metrics import f1_score
from engine import LABELS,PROFILE

def read(path):
    with path.open(encoding="utf8") as f:
        return [(r["text"],LABELS.index((r["priority"],r["category"]))) for r in csv.DictReader(f)]
def main():
    ap=argparse.ArgumentParser(); ap.add_argument("--base",default="emilyalsentzer/Bio_ClinicalBERT")
    ap.add_argument("--epochs",type=int,default=6);args=ap.parse_args()
    set_seed(24)
    folder=Path("models"); folder.mkdir(exist_ok=True)
    data=Path("artifacts/research" if PROFILE=="research" else "artifacts/data")
    train=read(data/"train.csv"); val=read(data/"validation.csv")
    device="cuda" if torch.cuda.is_available() else "cpu"
    tok=AutoTokenizer.from_pretrained(args.base,use_fast=True)
    model=AutoModelForSequenceClassification.from_pretrained(args.base,num_labels=len(LABELS)).to(device)
    opt=torch.optim.AdamW(model.parameters(),lr=5e-5)
    def batch(texts):
        return tok(list(texts),padding=True,truncation=True,max_length=128,return_tensors="pt").to(device)
    best=-1
    for epoch in range(args.epochs):
        model.train()
        for texts,labels in DataLoader(train,batch_size=8,shuffle=True):
            opt.zero_grad()
            loss=model(**batch(texts),labels=labels.to(device)).loss
            loss.backward();opt.step()
        model.eval()
        with torch.no_grad():
            guesses=[int(model(**batch([text])).logits.argmax()) for text,_ in val]
        metric=f1_score([y for _,y in val],guesses,average="macro",labels=list(range(9)),zero_division=0)
        print(f"Epoch {epoch+1} validation joint macro-F1 {metric:.3f}")
        if metric>best:
            best=metric
            torch.save(model.state_dict(),folder/"best.pt")
    model.load_state_dict(torch.load(folder/"best.pt",map_location=device,weights_only=True))
    model.cpu().eval()
    class Wrapper(torch.nn.Module):
        def __init__(self,net):
            super().__init__();self.net=net
        def forward(self,input_ids,attention_mask):
            return self.net(input_ids=input_ids,attention_mask=attention_mask).logits
    sample=tok("routine records task",return_tensors="pt")
    fp=folder/"model.fp32.onnx"; quant=folder/"model.int8.onnx"
    torch.onnx.export(Wrapper(model).eval(),(sample.input_ids,sample.attention_mask),str(fp),opset_version=17,
        input_names=["input_ids","attention_mask"],output_names=["logits"],
        dynamic_axes={n:{0:"batch",1:"length"} for n in ["input_ids","attention_mask"]}|{"logits":{0:"batch"}})
    quantize_dynamic(str(fp),str(quant),weight_type=QuantType.QInt8,op_types_to_quantize=["MatMul","Gemm"])
    tok.backend_tokenizer.no_padding()
    tok.backend_tokenizer.no_truncation()
    tok.backend_tokenizer.save(str(folder/"tokenizer.json"))
    with quant.open("rb") as f:
        digest=hashlib.file_digest(f,"sha256").hexdigest()
    (folder/"manifest.json").write_text(json.dumps(dict(profile=PROFILE,version=("research-bert-" if PROFILE=="research" else "synthetic-bert-")+digest[:12],sha256=digest,labels=LABELS,max_tokens=128,threshold=0.80),indent=2))
if __name__=="__main__":
    main()
