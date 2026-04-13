import { removeBackground } from '@imgly/background-removal-node'
import sharp from 'sharp'
import { createClient } from '@supabase/supabase-js'
import { readFileSync, existsSync } from 'fs'
import { resolve } from 'path'

/* ── .env.local 로드 ── */
function loadEnv() {
  const p = resolve(process.cwd(), '.env.local')
  if (!existsSync(p)) return
  for (const line of readFileSync(p, 'utf-8').split('\n')) {
    const t = line.trim()
    if (!t || t.startsWith('#')) continue
    const eq = t.indexOf('=')
    if (eq === -1) continue
    const k = t.slice(0, eq).trim()
    const v = t.slice(eq + 1).trim()
    if (!process.env[k]) process.env[k] = v
  }
}

loadEnv()

const SUPABASE_URL  = process.env.NEXT_PUBLIC_SUPABASE_URL!
const SERVICE_KEY   = process.env.SUPABASE_SERVICE_ROLE_KEY!
const BUCKET        = 'liquor-images'
const BG_R = 15, BG_G = 15, BG_B = 15   // #0F0F0F

if (!SUPABASE_URL || !SERVICE_KEY) {
  console.error('❌ .env.local에 NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY 필요')
  process.exit(1)
}

const supabase = createClient(SUPABASE_URL, SERVICE_KEY, {
  auth: { persistSession: false },
})

type LiquorRow = { id: number; name: string; name_en?: string | null; image_url: string }

function sleep(ms: number) { return new Promise(r => setTimeout(r, ms)) }

/* ── 버킷 생성 (없으면) ── */
async function ensureBucket() {
  const { data: buckets } = await supabase.storage.listBuckets()
  if (buckets?.some(b => b.name === BUCKET)) {
    console.log(`✅ 버킷 '${BUCKET}' 확인됨`)
    return
  }
  const { error } = await supabase.storage.createBucket(BUCKET, { public: true })
  if (error) { console.error('❌ 버킷 생성 실패:', error.message); process.exit(1) }
  console.log(`🪣 버킷 '${BUCKET}' 생성 완료`)
}

/* ── 이미지 다운로드 ── */
async function downloadImage(url: string): Promise<Buffer | null> {
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0' },
      signal: AbortSignal.timeout(15000),
    })
    if (!res.ok) { console.warn(`     ⚠️  다운로드 실패 (HTTP ${res.status})`); return null }
    const buf = Buffer.from(await res.arrayBuffer())
    if (buf.length < 1000) { console.warn('     ⚠️  이미지가 너무 작음'); return null }
    return buf
  } catch (e) {
    console.warn(`     ⚠️  다운로드 오류: ${e instanceof Error ? e.message : e}`)
    return null
  }
}

/* ── 배경 제거 + #0F0F0F 합성 ── */
async function processImage(imgBuf: Buffer): Promise<Buffer> {
  // rembg 상당 (ONNX U2Net 모델)
  const blob = new Blob([imgBuf])
  const resultBlob = await removeBackground(blob, {
    output: { format: 'image/png', quality: 1 },
  }) as Blob
  const resultBuf = Buffer.from(await resultBlob.arrayBuffer())

  // PNG(RGBA) → 원본 메타 추출
  const meta = await sharp(resultBuf).metadata()
  const w = meta.width ?? 800
  const h = meta.height ?? 800

  // 최대 800px 리사이즈
  const scale  = Math.min(1, 800 / Math.max(w, h))
  const rw     = Math.round(w * scale)
  const rh     = Math.round(h * scale)

  const resized = await sharp(resultBuf)
    .resize(rw, rh, { fit: 'inside' })
    .toBuffer()

  // #0F0F0F 배경에 합성
  const bg = await sharp({
    create: { width: rw, height: rh, channels: 3, background: { r: BG_R, g: BG_G, b: BG_B } },
  })
    .composite([{ input: resized, blend: 'over' }])
    .webp({ quality: 88 })
    .toBuffer()

  return bg
}

/* ── Supabase Storage 업로드 ── */
async function uploadImage(id: number, webpBuf: Buffer): Promise<string | null> {
  const path = `${id}.webp`
  const { error } = await supabase.storage
    .from(BUCKET)
    .upload(path, webpBuf, { contentType: 'image/webp', upsert: true })
  if (error) { console.error(`     ❌ 업로드 실패: ${error.message}`); return null }
  const { data } = supabase.storage.from(BUCKET).getPublicUrl(path)
  return data.publicUrl
}

/* ── DB 업데이트 ── */
async function updateImageUrl(id: number, url: string): Promise<boolean> {
  const { error } = await supabase.from('liquors').update({ image_url: url }).eq('id', id)
  if (error) { console.error(`     ❌ DB 업데이트 실패: ${error.message}`); return false }
  return true
}

/* ── 메인 ── */
async function run() {
  await ensureBucket()

  const { data, error } = await supabase
    .from('liquors')
    .select('id, name, name_en, image_url')
    .not('image_url', 'is', null)
    .order('id')

  if (error) { console.error('❌ Supabase 조회 실패:', error.message); process.exit(1) }

  const rows = (data ?? []) as LiquorRow[]
  console.log(`\n📋 처리 대상: ${rows.length}개\n`)

  let succeeded = 0, failed = 0

  for (const row of rows) {
    const label = row.name_en?.trim() || row.name
    const src   = row.image_url

    // 이미 Storage URL이면 스킵
    if (src.includes(`/storage/v1/object/public/${BUCKET}/`)) {
      console.log(`⏭  [${row.id}] "${label}" → 이미 처리됨`)
      succeeded++
      continue
    }

    console.log(`🔄 [${row.id}] "${label}"`)
    console.log(`     원본: ${src.slice(0, 80)}${src.length > 80 ? '…' : ''}`)

    const imgBuf = await downloadImage(src)
    if (!imgBuf) { failed++; continue }

    let processed: Buffer
    try {
      processed = await processImage(imgBuf)
    } catch (e) {
      console.error(`     ❌ 배경 제거 실패: ${e instanceof Error ? e.message : e}`)
      failed++
      continue
    }

    const newUrl = await uploadImage(row.id, processed)
    if (!newUrl) { failed++; continue }

    const ok = await updateImageUrl(row.id, newUrl)
    if (ok) {
      console.log(`     ✅ 완료 → ${newUrl}`)
      succeeded++
    } else {
      failed++
    }

    await sleep(500)
  }

  console.log(`\n🎉 완료: ${succeeded}개 성공, ${failed}개 실패`)
}

run()
