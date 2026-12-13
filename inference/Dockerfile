FROM python:3.11-slim
WORKDIR /app
COPY inference/requirements*.txt ./
ARG WITH_MODEL=false
RUN pip install --no-cache-dir -r requirements.txt && if [ "$WITH_MODEL" = "true" ]; then pip install --no-cache-dir -r requirements-model.txt; fi
COPY inference/*.py ./
USER 65534
CMD ["uvicorn","app:app","--host","0.0.0.0","--port","8000"]
