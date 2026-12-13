#!/bin/sh
set -eu
compose() { docker compose -f compose.yaml -f ops/release.compose.yml --profile monitor "$@"; }
compose pull
compose up -d --no-build
for i in $(seq 1 40); do
  if curl -fsS http://127.0.0.1:8080/health >/dev/null && compose exec -T inference python -c 'import json,urllib.request; assert json.load(urllib.request.urlopen("http://localhost:8000/health"))["mode"]=="onnx"'; then exit 0; fi
  sleep 3
done
echo 'Release failed readiness checks. Redeploy previous image pair.' >&2
exit 1
