import { createClient } from '@/lib/supabase/server'

const VISION_ENDPOINT =
  'https://vision.googleapis.com/v1/images:annotate'

type LiquorRow = Record<string, unknown> & { id: number; name: string; name_en?: string }

// Google Vision TEXT_DETECTION으로 전체 텍스트 추출
async function extractTextFromImage(base64: string): Promise<string> {
  const apiKey = process.env.GOOGLE_VISION_API_KEY
  if (!apiKey) throw new Error('GOOGLE_VISION_API_KEY is not set')

  const res = await fetch(`${VISION_ENDPOINT}?key=${apiKey}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      requests: [
        {
          image: { content: base64 },
          features: [{ type: 'TEXT_DETECTION' }],
        },
      ],
    }),
  })

  if (!res.ok) {
    const err = await res.text()
    throw new Error(`Vision API error: ${res.status} ${err}`)
  }

  const json = await res.json() as {
    responses: { textAnnotations?: { description: string }[] }[]
  }

  // textAnnotations[0].description = 라벨 전체 텍스트
  return json.responses[0]?.textAnnotations?.[0]?.description ?? ''
}

function tokenize(text: string): string[] {
  return text
    .split(/[\s\n·\-_,/\\|()[\]{}]+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2)
}

// name_en 컬럼 우선 검색, 결과 없으면 name 컬럼 검색
async function searchByTerm(
  supabase: Awaited<ReturnType<typeof createClient>>,
  term: string,
): Promise<LiquorRow[]> {
  const { data: byNameEn } = await supabase
    .from('liquors')
    .select('*')
    .ilike('name_en', `%${term}%`)
    .limit(10)

  if (byNameEn && byNameEn.length > 0) return byNameEn as LiquorRow[]

  const { data: byName } = await supabase
    .from('liquors')
    .select('*')
    .ilike('name', `%${term}%`)
    .limit(10)

  return (byName as LiquorRow[]) ?? []
}

// OCR 텍스트에서 생산자명 추출 (Domaine/Chateau/Maison/Weingut 뒤 단어)
function extractProducerName(text: string): string | null {
  const match = text.match(
    /(?:Domaine|Dom\.?|Chateau|Ch\.?|Maison|Weingut|Bodega|Tenuta)\s+(?:de\s+|du\s+|la\s+|le\s+|les\s+|d[e']?\s+)?([A-Za-zÀ-ÖØ-öø-ÿ]+)/i,
  )
  return match ? match[1] : null
}

export async function POST(request: Request) {
  const { image } = await request.json()

  if (!image) {
    return Response.json({ error: 'image is required' }, { status: 400 })
  }

  // 1. Google Vision OCR
  let fullText: string
  try {
    fullText = await extractTextFromImage(image)
  } catch (err) {
    console.error('[scan] Vision API error:', err)
    return Response.json({ error: 'vision_error' }, { status: 502 })
  }

  if (!fullText.trim()) {
    console.log('[scan] no text detected')
    return Response.json({ error: 'not_found' }, { status: 404 })
  }

  console.log('[scan] full OCR text:\n', fullText)

  // 2. 생산자명 추출
  const producerName = extractProducerName(fullText)
  console.log('[scan] 생산자명:', producerName)

  // 3. 토큰 분리
  const tokens = tokenize(fullText)
  console.log('[scan] tokens:', tokens)

  const supabase = await createClient()
  const scoreMap = new Map<number, { row: LiquorRow; score: number; hasProducer: boolean }>()

  // 4. 생산자명 우선 검색 → 높은 가중치(+5) 부여
  if (producerName) {
    const producerRows = await searchByTerm(supabase, producerName)
    for (const row of producerRows) {
      const nameEn = (row.name_en ?? row.name) as string
      const isProducerMatch = nameEn.toLowerCase().includes(producerName.toLowerCase())
      scoreMap.set(row.id, { row, score: isProducerMatch ? 5 : 2, hasProducer: isProducerMatch })
    }
  }

  // 5. 토큰별 검색 → 스코어 누적
  for (const token of tokens) {
    const rows = await searchByTerm(supabase, token)
    for (const row of rows) {
      const prev = scoreMap.get(row.id)
      if (prev) {
        prev.score += 1
      } else {
        scoreMap.set(row.id, { row, score: 1, hasProducer: false })
      }
    }
  }

  if (scoreMap.size === 0) {
    console.log('[scan] no match found')
    return Response.json({ error: 'not_found' }, { status: 404 })
  }

  // 6. 생산자명 포함 여부 → 스코어 순 정렬, 상위 5개 반환
  const results = [...scoreMap.values()]
    .sort((a, b) => {
      if (a.hasProducer !== b.hasProducer) return a.hasProducer ? -1 : 1
      return b.score - a.score
    })
    .slice(0, 5)
    .map(({ row, score, hasProducer }) => {
      console.log(`[scan] candidate: "${row.name_en ?? row.name}" score=${score} producer=${hasProducer}`)
      return row
    })

  return Response.json({ results })
}
