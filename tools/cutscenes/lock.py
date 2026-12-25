"""Locks cutscenes for the public site (AES-GCM, see README.md).

    pip install cryptography
    python3 lock.py FILMS_DIR LIST.json OUT_DIR

LIST.json is private: [{ "id": "a1", ... }] for FILMS_DIR/a1.mp4. Each entry gets f (file name) and k (key).
A film that didn't change since the last run keeps both; a changed one gets new ones and its old file goes.
"""
import base64, hashlib, json, os, sys
from pathlib import Path
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

films, listing, out = map(Path, sys.argv[1:4])
rows = json.loads(listing.read_text())
out.mkdir(parents=True, exist_ok=True)
for row in rows:
    data = (films / f"{row['id']}.mp4").read_bytes()
    sha = hashlib.sha256(data).hexdigest()
    if row.get('sha') == sha and (out / f"{row['f']}.bin").exists():
        continue
    if row.get('f'):
        (out / f"{row['f']}.bin").unlink(missing_ok=True)
    key, nonce = os.urandom(16), os.urandom(12)
    row.update(sha=sha, f=os.urandom(6).hex(), k=base64.urlsafe_b64encode(key).decode().rstrip('='))
    (out / f"{row['f']}.bin").write_bytes(nonce + AESGCM(key).encrypt(nonce, data, None))
listing.write_text(json.dumps(rows, ensure_ascii=False, indent=1))
print(len(rows), 'films,', sum(f.stat().st_size for f in out.glob('*.bin')) // 2**20, 'MB in', out)
