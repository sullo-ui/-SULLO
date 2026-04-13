#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
rembg로 Supabase image_url 이미지 배경 제거 후 #0F0F0F 배경 합성,
processed/ 폴더에 PNG 저장 후 Supabase Storage 'liquor-images' 버킷에 업로드하고 image_url 갱신.
"""

import subprocess, sys, io

# Windows 터미널 UTF-8 출력 강제 설정
sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8', errors='replace')
sys.stderr = io.TextIOWrapper(sys.stderr.buffer, encoding='utf-8', errors='replace')

# ── 패키지 설치 ───────────────────────────────────────────────
print('[*] 패키지 설치 중 (rembg, pillow, requests, onnxruntime)...')
pkgs = ['numpy', 'pillow', 'onnxruntime', 'scipy', 'scikit-image',
        'pooch', 'tqdm', 'jsonschema', 'requests']
subprocess.check_call(
    [sys.executable, '-m', 'pip', 'install', '--no-deps', 'rembg', '-q'],
    stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL
)
subprocess.check_call(
    [sys.executable, '-m', 'pip', 'install'] + pkgs + ['-q'],
    stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL
)
print('[OK] 패키지 설치 완료\n')

# ── ARM64 Windows: pymatting/numba가 없으므로 mock 처리 ──────
from types import ModuleType
_pm_mocks = [
    'pymatting',
    'pymatting.alpha', 'pymatting.alpha.estimate_alpha_cf',
    'pymatting.foreground', 'pymatting.foreground.estimate_foreground_ml',
    'pymatting.util', 'pymatting.util.util',
]
for _name in _pm_mocks:
    _m = ModuleType(_name)
    _m.__path__ = []
    sys.modules[_name] = _m
sys.modules['pymatting.alpha.estimate_alpha_cf'].estimate_alpha_cf = lambda *a, **k: None
sys.modules['pymatting.foreground.estimate_foreground_ml'].estimate_foreground_ml = lambda *a, **k: None
sys.modules['pymatting.util.util'].stack_images = lambda *a, **k: None

import os
import time
import requests
from pathlib import Path
from PIL import Image
from rembg import remove

# ── 환경 변수 로드 (.env.local) ──────────────────────────────
def load_env():
    env_path = Path(__file__).parent.parent / '.env.local'
    if not env_path.exists():
        return
    with open(env_path, 'r', encoding='utf-8') as f:
        for line in f:
            line = line.strip()
            if not line or line.startswith('#') or '=' not in line:
                continue
            key, _, value = line.partition('=')
            key = key.strip()
            value = value.strip()
            if key not in os.environ:
                os.environ[key] = value

load_env()

SUPABASE_URL     = os.environ.get('NEXT_PUBLIC_SUPABASE_URL', '').rstrip('/')
SERVICE_ROLE_KEY = os.environ.get('SUPABASE_SERVICE_ROLE_KEY', '')
BUCKET           = 'liquor-images'
BG_COLOR         = (15, 15, 15)   # #0F0F0F

PROCESSED_DIR = Path(__file__).parent.parent / 'processed'
PROCESSED_DIR.mkdir(exist_ok=True)

if not SUPABASE_URL or not SERVICE_ROLE_KEY:
    print('[ERROR] .env.local에 NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY 필요')
    sys.exit(1)

HEADERS = {
    'apikey':        SERVICE_ROLE_KEY,
    'Authorization': f'Bearer {SERVICE_ROLE_KEY}',
}

# ── Supabase Storage 버킷 확인/생성 ─────────────────────────
def ensure_bucket():
    r = requests.get(f'{SUPABASE_URL}/storage/v1/bucket', headers=HEADERS)
    buckets = [b['name'] for b in (r.json() if r.ok else [])]
    if BUCKET in buckets:
        print(f'[OK] 버킷 \'{BUCKET}\' 확인됨')
        return
    r = requests.post(
        f'{SUPABASE_URL}/storage/v1/bucket',
        headers={**HEADERS, 'Content-Type': 'application/json'},
        json={'id': BUCKET, 'name': BUCKET, 'public': True}
    )
    if r.ok or r.status_code == 409:
        print(f'[OK] 버킷 \'{BUCKET}\' 생성 완료')
    else:
        print(f'[ERROR] 버킷 생성 실패: {r.status_code} {r.text}')
        sys.exit(1)

# ── Supabase DB 조회 ──────────────────────────────────────────
def fetch_liquors():
    r = requests.get(
        f'{SUPABASE_URL}/rest/v1/liquors',
        headers={**HEADERS, 'Content-Type': 'application/json'},
        params={
            'select':    'id,name,name_en,image_url',
            'image_url': 'not.is.null',
            'order':     'id',
        }
    )
    if not r.ok:
        print(f'[ERROR] Supabase 조회 실패: {r.status_code} {r.text}')
        sys.exit(1)
    return r.json()

# ── 이미지 다운로드 ───────────────────────────────────────────
def download_image(url: str):
    try:
        r = requests.get(url, timeout=20, headers={'User-Agent': 'Mozilla/5.0'})
        if r.ok and len(r.content) > 1000:
            return r.content
        print(f'  [WARN] 다운로드 실패 (HTTP {r.status_code})')
        return None
    except Exception as e:
        print(f'  [WARN] 다운로드 오류: {e}')
        return None

# ── 배경 제거 + #0F0F0F 합성 → PNG bytes ─────────────────────
def process_image(img_bytes: bytes) -> bytes:
    # rembg 배경 제거 → RGBA
    result = remove(img_bytes)
    if isinstance(result, bytes):
        removed = Image.open(io.BytesIO(result)).convert('RGBA')
    else:
        removed = result.convert('RGBA')

    # 여백 제거 후 최대 800px 리사이즈
    bbox = removed.getbbox()
    if bbox:
        removed = removed.crop(bbox)
    removed.thumbnail((800, 800), Image.LANCZOS)

    # #0F0F0F 배경 합성
    bg = Image.new('RGBA', removed.size, (*BG_COLOR, 255))
    bg.paste(removed, mask=removed.split()[3])

    buf = io.BytesIO()
    bg.convert('RGB').save(buf, format='PNG', optimize=True)
    return buf.getvalue()

# ── processed/ 폴더에 PNG 저장 ──────────────────────────────
def save_local(liquor_id: int, img_bytes: bytes) -> Path:
    path = PROCESSED_DIR / f'{liquor_id}.png'
    path.write_bytes(img_bytes)
    return path

# ── Supabase Storage 업로드 ──────────────────────────────────
def upload_image(liquor_id: int, img_bytes: bytes):
    path = f'{liquor_id}.png'
    r = requests.post(
        f'{SUPABASE_URL}/storage/v1/object/{BUCKET}/{path}',
        headers={**HEADERS, 'Content-Type': 'image/png', 'x-upsert': 'true'},
        data=img_bytes
    )
    if not r.ok:
        print(f'  [ERROR] 업로드 실패: {r.status_code} {r.text}')
        return None
    return f'{SUPABASE_URL}/storage/v1/object/public/{BUCKET}/{path}'

# ── Supabase DB image_url 업데이트 ───────────────────────────
def update_image_url(liquor_id: int, image_url: str) -> bool:
    r = requests.patch(
        f'{SUPABASE_URL}/rest/v1/liquors',
        headers={**HEADERS, 'Content-Type': 'application/json', 'Prefer': 'return=minimal'},
        params={'id': f'eq.{liquor_id}'},
        json={'image_url': image_url}
    )
    return r.ok

# ── 메인 ─────────────────────────────────────────────────────
def main():
    ensure_bucket()

    rows = fetch_liquors()
    total = len(rows)
    print(f'\n[INFO] 처리 대상: {total}개\n' + '-'*60)

    succeeded = 0
    skipped   = 0
    failed    = 0

    for i, row in enumerate(rows, 1):
        lid   = row['id']
        label = row.get('name_en') or row['name']
        src   = row['image_url']

        print(f'\n[{i}/{total}] id={lid} "{label}"')

        # 이미 Storage URL이면 스킵
        if f'/storage/v1/object/public/{BUCKET}/' in src:
            print(f'  [SKIP] 이미 처리됨')
            skipped += 1
            continue

        print(f'  [DOWN] {src[:80]}{"..." if len(src) > 80 else ""}')

        img_bytes = download_image(src)
        if img_bytes is None:
            failed += 1
            continue

        try:
            print(f'  [RMBG] 배경 제거 중...')
            processed = process_image(img_bytes)
        except Exception as e:
            print(f'  [ERROR] 배경 제거 실패: {e}')
            failed += 1
            continue

        # processed/ 폴더에 PNG 저장
        local_path = save_local(lid, processed)
        print(f'  [SAVE] {local_path}')

        # Supabase Storage 업로드
        print(f'  [UPLOAD] Storage 업로드 중...')
        new_url = upload_image(lid, processed)
        if new_url is None:
            failed += 1
            continue

        # DB 업데이트
        if update_image_url(lid, new_url):
            print(f'  [DONE] {new_url}')
            succeeded += 1
        else:
            print(f'  [ERROR] DB 업데이트 실패')
            failed += 1

        time.sleep(0.3)

    print(f'\n' + '='*60)
    print(f'완료: {succeeded}개 성공  |  {skipped}개 스킵  |  {failed}개 실패')
    print(f'저장 위치: {PROCESSED_DIR}')

if __name__ == '__main__':
    main()
