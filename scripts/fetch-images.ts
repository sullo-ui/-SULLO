import { createClient } from '@supabase/supabase-js'
import { readFileSync, existsSync } from 'fs'
import { resolve } from 'path'

function loadEnv() {
  const envPath = resolve(process.cwd(), '.env.local')
  if (!existsSync(envPath)) return
  const lines = readFileSync(envPath, 'utf-8').split('\n')
  for (const line of lines) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const eqIdx = trimmed.indexOf('=')
    if (eqIdx === -1) continue
    const key = trimmed.slice(0, eqIdx).trim()
    const value = trimmed.slice(eqIdx + 1).trim()
    if (!process.env[key]) process.env[key] = value
  }
}

loadEnv()

const SUPABASE_URL            = process.env.NEXT_PUBLIC_SUPABASE_URL
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY
const SERPAPI_KEY             = process.env.SERPAPI_KEY

if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
  console.error('❌ .env.local에 NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY가 필요합니다.')
  process.exit(1)
}
if (!SERPAPI_KEY) {
  console.error('❌ .env.local에 SERPAPI_KEY가 필요합니다.')
  process.exit(1)
}

console.log(`🔑 SERPAPI_KEY: ${SERPAPI_KEY.slice(0, 8)}...`)

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
})

type LiquorRow = {
  id: number
  name: string
  name_en?: string | null
}

function sleep(ms: number) {
  return new Promise(resolve => setTimeout(resolve, ms))
}

async function fetchImageUrl(query: string): Promise<string | null> {
  const url = `https://serpapi.com/search.json?engine=google_images&q=${encodeURIComponent(query + ' bottle')}&api_key=${SERPAPI_KEY}&num=1`

  const res = await fetch(url)
  if (!res.ok) {
    const body = await res.text()
    throw new Error(`HTTP ${res.status}: ${body}`)
  }

  const json = await res.json() as {
    images_results?: { original: string }[]
  }

  return json.images_results?.[0]?.original ?? null
}

async function run() {
  const { data, error } = await supabase
    .from('liquors')
    .select('id, name, name_en')
    .is('image_url', null)
    .order('id')

  if (error) {
    console.error('❌ Supabase 조회 실패:', error.message)
    process.exit(1)
  }

  const rows = (data ?? []) as LiquorRow[]
  console.log(`📋 이미지 없는 항목: ${rows.length}개\n`)

  if (rows.length === 0) {
    console.log('✅ 모든 항목에 이미지가 있습니다.')
    return
  }

  let succeeded = 0
  let failed = 0

  for (const row of rows) {
    const searchTerm = row.name_en?.trim() || row.name
    try {
      const imageUrl = await fetchImageUrl(searchTerm)

      if (!imageUrl) {
        console.warn(`⚠️  [${row.id}] "${searchTerm}" → 검색 결과 없음`)
        failed++
      } else {
        const { error: updateError } = await supabase
          .from('liquors')
          .update({ image_url: imageUrl })
          .eq('id', row.id)

        if (updateError) {
          console.error(`❌ [${row.id}] "${searchTerm}" → DB 업데이트 실패: ${updateError.message}`)
          failed++
        } else {
          console.log(`✅ [${row.id}] "${searchTerm}"`)
          console.log(`        → ${imageUrl}`)
          succeeded++
        }
      }
    } catch (err) {
      console.error(`❌ [${row.id}] "${searchTerm}" → API 오류:`, err instanceof Error ? err.message : err)
      failed++
    }

    await sleep(1000)
  }

  console.log(`\n🎉 완료: ${succeeded}개 성공, ${failed}개 실패`)
}

run()
