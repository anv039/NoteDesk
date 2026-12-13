"""Create local demo credentials once. Run with Python 3."""
from pathlib import Path
from secrets import token_hex, token_urlsafe

target = Path(__file__).resolve().with_name(".env")
try:
    with target.open("x", encoding="utf8") as f:
        for key in ["JWT_SECRET", "STAFF_PASSWORD", "ADMIN_PASSWORD", "GRAFANA_PASSWORD"]:
            print(f"{key}={token_urlsafe(32)}", file=f)
except FileExistsError:
    print("Existing .env preserved.")
else:
    print("Created .env. Use staff or admin and the corresponding password in this file.")
