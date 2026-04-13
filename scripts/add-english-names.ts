import OpenAI from 'openai'
import { createClient } from '@supabase/supabase-js'
import { readFileSync, writeFileSync, existsSync } from 'fs'
import { resolve } from 'path'

// .env.local 수동 로드 (seed.ts와 동일 패턴)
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
const OPENAI_API_KEY = process.env.OPENAI_API_KEY

if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
  console.error('❌ .env.local에 NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY가 필요합니다.')
  process.exit(1)
}
if (!OPENAI_API_KEY) {
  console.error('❌ .env.local에 OPENAI_API_KEY가 필요합니다.')
  process.exit(1)
}

const openai = new OpenAI({ apiKey: OPENAI_API_KEY })
const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
})

type LiquorRow = {
  id: number
  name: string
  name_en?: string
  [key: string]: unknown
}

const jsonPath = resolve(process.cwd(), 'sullo_db.json')
if (!existsSync(jsonPath)) {
  console.error('❌ sullo_db.json 파일이 없습니다.')
  process.exit(1)
}

const data: LiquorRow[] = JSON.parse(readFileSync(jsonPath, 'utf-8'))
if (!Array.isArray(data)) {
  console.error('❌ sullo_db.json은 배열 형식이어야 합니다.')
  process.exit(1)
}

// 이미 name_en이 있는 항목은 건너뜀
const toProcess = data.filter((row) => !row.name_en)
console.log(`📋 전체 ${data.length}개 중 ${toProcess.length}개 번역 필요`)

async function translateName(koreanName: string): Promise<string> {
  const completion = await openai.chat.completions.create({
    model: 'gpt-4o-mini',
    messages: [
      {
        role: 'user',
        content: `다음 술 이름의 영문명(공식 영문 표기 또는 로마자 표기)을 반환해줘.
술 이름: "${koreanName}"
영문명만 JSON으로 반환: { "name_en": "..." }
없으면 로마자 표기로 작성해줘.`,
      },
    ],
    response_format: { type: 'json_object' },
    max_tokens: 60,
  })

  const parsed = JSON.parse(completion.choices[0].message.content ?? '{}') as {
    name_en?: string
  }
  return parsed.name_en?.trim() ?? ''
}

async function run() {
  let translated = 0
  let failed = 0

  for (const row of toProcess) {
    try {
      const nameEn = await translateName(row.name)
      if (!nameEn) {
        console.warn(`⚠️  [${row.id}] "${row.name}" → 영문명 없음, 건너뜀`)
        failed++
        continue
      }

      // JSON 인메모리 업데이트
      const target = data.find((r) => r.id === row.id)
      if (target) target.name_en = nameEn

      // Supabase 업데이트
      const { error } = await supabase
        .from('liquors')
        .update({ name_en: nameEn })
        .eq('id', row.id)

      if (error) {
        console.error(`❌ [${row.id}] Supabase 업데이트 실패: ${error.message}`)
        failed++
        continue
      }

      translated++
      console.log(`✅ [${row.id}] "${row.name}" → "${nameEn}"`)
    } catch (err) {
      console.error(`❌ [${row.id}] "${row.name}" 처리 중 오류:`, err)
      failed++
    }
  }

  // sullo_db.json 저장 (성공한 것만 반영)
  writeFileSync(jsonPath, JSON.stringify(data, null, 2), 'utf-8')
  console.log(`\n🎉 완료: ${translated}개 번역, ${failed}개 실패`)
  console.log('💾 sullo_db.json 업데이트됨')
}

run()
