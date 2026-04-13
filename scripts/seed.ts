import { createClient } from '@supabase/supabase-js'
import { readFileSync, existsSync } from 'fs'
import { resolve } from 'path'

// .env.local 수동 로드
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

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY

if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
  console.error('❌ .env.local에 NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY가 필요합니다.')
  process.exit(1)
}

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
})

// sullo_db.json 로드
const jsonPath = resolve(process.cwd(), 'sullo_db.json')
if (!existsSync(jsonPath)) {
  console.error('❌ sullo_db.json 파일이 없습니다.')
  process.exit(1)
}

const raw = readFileSync(jsonPath, 'utf-8')
const data: Record<string, unknown>[] = JSON.parse(raw)

if (!Array.isArray(data)) {
  console.error('❌ sullo_db.json은 배열 형식이어야 합니다.')
  process.exit(1)
}

const BATCH_SIZE = 20

// OpenAPI spec에서 liquors 테이블의 실제 컬럼 목록 가져오기
async function getTableColumns(): Promise<string[] | null> {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/`, {
    headers: {
      apikey: SUPABASE_SERVICE_ROLE_KEY!,
      Authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
    },
  })
  if (!res.ok) return null

  const spec = await res.json() as {
    definitions?: Record<string, { properties?: Record<string, unknown> }>
  }
  const def = spec.definitions?.liquors
  if (!def?.properties) return null

  return Object.keys(def.properties)
}

async function seed() {
  console.log('🔍 테이블 컬럼 감지 중...')
  const columns = await getTableColumns()

  if (columns) {
    console.log(`📋 감지된 컬럼: ${columns.join(', ')}`)
  } else {
    console.warn('⚠️  컬럼 감지 실패 — 전체 필드로 시도합니다.')
  }

  // JSON 데이터를 실제 컬럼에 맞게 필터링
  function filterRow(row: Record<string, unknown>): Record<string, unknown> {
    if (!columns) return row
    return Object.fromEntries(
      Object.entries(row).filter(([k]) => columns.includes(k))
    )
  }

  console.log(`📦 총 ${data.length}개 항목 삽입 시작...`)
  let inserted = 0

  for (let i = 0; i < data.length; i += BATCH_SIZE) {
    const batch = data.slice(i, i + BATCH_SIZE).map(filterRow)

    const { error } = await supabase
      .from('liquors')
      .upsert(batch, { onConflict: 'id' })

    if (error) {
      console.error(`❌ 배치 ${i}~${i + batch.length - 1} 실패: ${error.message}`)

      // 스키마 불일치면 필요한 SQL 출력
      if (error.message.includes('column')) {
        const missing = error.message.match(/'(\w+)' column/)?.[1]
        if (missing) {
          console.error(`\n👉 Supabase SQL Editor에서 아래 실행 후 다시 시도하세요:`)
          console.error(`   ALTER TABLE liquors ADD COLUMN IF NOT EXISTS ${missing} text;\n`)
        }
      }
      continue
    }

    inserted += batch.length
    console.log(`✅ ${inserted}/${data.length} 삽입 완료`)
  }

  console.log(`\n🎉 시딩 완료: ${inserted}/${data.length}개 삽입됨`)
}

seed()
