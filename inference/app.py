import os
from fastapi import FastAPI
from fastapi.responses import PlainTextResponse
from pydantic import BaseModel, Field, field_validator
from prometheus_client import Histogram, generate_latest, CONTENT_TYPE_LATEST
from engine import rules, OnnxRouter

mode = os.getenv("MODEL_MODE","rules")
if mode not in {"rules","onnx"}:
    raise ValueError("MODEL_MODE must be rules or onnx")
predict = OnnxRouter(os.getenv("MODEL_DIR","/models")).predict if mode == "onnx" else rules
app = FastAPI(title="Synthetic note routing")
latency = Histogram("desk_inference_seconds","Inference time in seconds")
class Input(BaseModel):
    text:str = Field(min_length=1,max_length=2000)
    @field_validator("text")
    @classmethod
    def meaningful(cls, value):
        if not value.strip():
            raise ValueError("text is blank")
        return value.strip()

@app.get("/health")
def health():
    return {"mode":mode}

@app.post("/predict")
def route(note:Input):
    with latency.time():
        return predict(note.text)

@app.get("/metrics")
def metrics():
    return PlainTextResponse(generate_latest(), media_type=CONTENT_TYPE_LATEST)
