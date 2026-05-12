'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'

/* ── 색상 ── */
const GOLD      = '#C9A84C'
const BG        = '#0F0F0F'
const TEXT      = '#F2EDE6'
const MUTED     = 'rgba(242,237,230,0.38)'
const MUTED2    = 'rgba(242,237,230,0.09)'
const GOLD_LINE = 'rgba(201,168,76,0.30)'
const GOLD_DIM  = 'rgba(201,168,76,0.08)'

const TABS = [
  { label:'전체',   value:''      },
  { label:'와인',   value:'와인'   },
  { label:'샴페인', value:'샴페인' },
  { label:'위스키', value:'위스키' },
  { label:'전통주', value:'전통주' },
  { label:'막걸리', value:'막걸리' },
  { label:'사케',   value:'사케'   },
  { label:'리큐르', value:'리큐르' },
] as const

const FM_KEYS = [
  'sweetness','vibrancy','body','texture','bubble',
  'warmth','mood','complexity','finish','season',
] as const
type FmKey = (typeof FM_KEYS)[number]

const FM_LABELS: Record<FmKey, string> = {
  sweetness:'단맛결', vibrancy:'생동감', body:'무게감', texture:'질감',
  bubble:'탄산감',    warmth:'온기',     mood:'기분결', complexity:'복잡도',
  finish:'여운',      season:'계절감',
}
const FM_DESC_KO: Record<FmKey, string> = {
  sweetness:'단맛의 강도와 드라이함을 나타냅니다.',
  vibrancy:'생동감 있는 산미와 부드러움의 균형입니다.',
  body:'입 안에서 느껴지는 무게감을 측정합니다.',
  texture:'실키한 질감에서 떫음의 정도입니다.',
  bubble:'탄산의 유무와 강도입니다.',
  warmth:'알코올과 숙성에서 오는 온기입니다.',
  mood:'음용 시 분위기의 차분함과 활기입니다.',
  complexity:'향미의 복잡성과 레이어 수입니다.',
  finish:'여운의 길이와 깔끔함입니다.',
  season:'어울리는 계절감입니다.',
}
const FM_RANGE: Record<FmKey, [string, string]> = {
  sweetness:['Dry','Sweet'],      vibrancy:['Smooth','Tangy'],
  body:['Light','Heavy'],         texture:['Silky','Astringent'],
  bubble:['Still','Sparkling'],   warmth:['Cool','Warm'],
  mood:['Calm','Excited'],        complexity:['Simple','Complex'],
  finish:['Clean','Long'],        season:['Summer','Winter'],
}

type FmData = Partial<Record<FmKey, number>>
type Liquor = {
  id:number; name:string; name_en?:string
  category?:string; abv?:number; origin?:string
  tasting_note?:string; fm?:FmData
}

function topFmKeys(fm?: FmData): FmKey[] {
  if (!fm) return []
  return FM_KEYS.filter(k => (fm[k] ?? 0) > 0).sort((a, b) => (fm[b] ?? 0) - (fm[a] ?? 0)).slice(0, 3)
}

/* ── 한국어 → 영문 원산지 매핑 ── */
const PLACE_MAP: Record<string, string> = {
  // 국가
  '한국':       'Korea',
  '일본':       'Japan',
  '프랑스':     'France',
  '이탈리아':   'Italy',
  '스페인':     'Spain',
  '독일':       'Germany',
  '미국':       'USA',
  '영국':       'UK',
  '스코틀랜드': 'Scotland',
  '아일랜드':   'Ireland',
  '포르투갈':   'Portugal',
  '호주':       'Australia',
  '뉴질랜드':   'New Zealand',
  '칠레':       'Chile',
  '아르헨티나': 'Argentina',
  '남아프리카': 'South Africa',
  '중국':       'China',
  '대만':       'Taiwan',
  '멕시코':     'Mexico',
  '캐나다':     'Canada',
  '오스트리아': 'Austria',
  '스위스':     'Switzerland',
  '헝가리':     'Hungary',
  '그리스':     'Greece',
  // 지역 · 도시
  '보르도':         'Bordeaux',
  '부르고뉴':       'Burgundy',
  '샹파뉴':         'Champagne',
  '론':             'Rhône',
  '루아르':         'Loire',
  '알자스':         'Alsace',
  '피에몬테':       'Piedmont',
  '토스카나':       'Tuscany',
  '베네토':         'Veneto',
  '리오하':         'Rioja',
  '리베라 델 두에로': 'Ribera del Duero',
  '나파 밸리':      'Napa Valley',
  '소노마':         'Sonoma',
  '윌라맷 밸리':    'Willamette Valley',
  '오리건':         'Oregon',
  '워싱턴':         'Washington',
  '스페이사이드':   'Speyside',
  '하이랜드':       'Highlands',
  '아일라':         'Islay',
  '캠벨타운':       'Campbeltown',
  '로랜드':         'Lowlands',
  '버번':           'Bourbon',
  '켄터키':         'Kentucky',
  '테네시':         'Tennessee',
  '아이치':         'Aichi',
  '교토':           'Kyoto',
  '효고':           'Hyogo',
  '니가타':         'Niigata',
  '아키타':         'Akita',
  '야마가타':       'Yamagata',
  '경기':           'Gyeonggi',
  '충청':           'Chungcheong',
  '전라':           'Jeolla',
  '경상':           'Gyeongsang',
  '강원':           'Gangwon',
  '제주':           'Jeju',
  '마데이라':       'Madeira',
  '포르토':         'Porto',
  '도우루':         'Douro',
  '모젤':           'Mosel',
  '라인':           'Rhine',
  '프로방스':       'Provence',
}

/**
 * "프랑스(보르도)" → "France · Bordeaux"
 * "미국(오리건 윌라맷 밸리)" → "USA · Oregon · Willamette Valley"
 * "스코틀랜드" → "Scotland"
 */
function parseOrigin(origin?: string): string {
  if (!origin) return ''
  // 괄호로 국가(지역) 분리
  const match = origin.match(/^([^(]+)(?:\(([^)]+)\))?/)
  if (!match) return origin
  const country = match[1].trim()
  const region  = match[2]?.trim() ?? ''
  const parts: string[] = []
  const mapPart = (s: string) =>
    s.split(/[\s·,]+/).map(w => PLACE_MAP[w] ?? w).join(' ')
  parts.push(PLACE_MAP[country] ?? country)
  if (region) {
    // 지역 내 공백 토큰을 각각 매핑 후 ' · '로 연결
    const regionTokens = region.split(/\s+/)
    const mapped = regionTokens.map(t => PLACE_MAP[t] ?? t)
    // 연속된 같은 값 제거 후 합치기
    parts.push(mapped.join(' · '))
  }
  return parts.join(' · ')
}

function categoryGradient(category?: string): string {
  const c = category ?? ''
  if (c.includes('와인'))   return 'linear-gradient(135deg, #2d1b4e, #4a1942)'
  if (c.includes('위스키')) return 'linear-gradient(135deg, #3d2008, #6b3a0f)'
  if (c.includes('전통주')) return 'linear-gradient(135deg, #1a3320, #2d5a3d)'
  if (c.includes('막걸리')) return 'linear-gradient(135deg, #2a2a1a, #4a4520)'
  if (c.includes('사케'))   return 'linear-gradient(135deg, #1a1a2e, #2d2d4a)'
  return 'linear-gradient(135deg, #1a1a1a, #2d2d2d)'
}

export default function BrowsePage() {
  const [activeTab, setActiveTab]     = useState('')
  const [items, setItems]             = useState<Liquor[]>([])
  const [loading, setLoading]         = useState(true)
  const [selected, setSelected]       = useState<Liquor | null>(null)
  const [fmOpen, setFmOpen]           = useState(false)
  const router = useRouter()

  useEffect(() => { setFmOpen(false) }, [selected])

  useEffect(() => {
    let cancelled = false
    async function load() {
      setLoading(true)
      const q = createClient().from('liquors').select('*').order('name').limit(80)
      const { data } = await (activeTab ? q.ilike('category', `%${activeTab}%`) : q)
      if (!cancelled) { setItems((data as Liquor[]) ?? []); setLoading(false) }
    }
    load()
    return () => { cancelled = true }
  }, [activeTab])

  const COMMON_CSS = `
    @keyframes barGrow { from{width:0} }
    .card-list::-webkit-scrollbar, .tab-row::-webkit-scrollbar,
    .detail-scroll::-webkit-scrollbar { display:none; }
    .card-list { scrollbar-width:none; }
    .tab-row   { scrollbar-width:none; }
    .detail-scroll { scrollbar-width:none; }
    .fm-bar { animation: barGrow 0.7s ease-out both; }
    .grid-card { transition: opacity 0.15s; }
    .grid-card:active { opacity: 0.75; }
  `

  /* ── 상세 화면 (단독 렌더링) ── */
  if (selected) {
    return (
      <main style={{ background:BG, color:TEXT, height:'100dvh', display:'flex',
        flexDirection:'column', fontFamily:"'Noto Sans KR', sans-serif" }}>
        <style>{COMMON_CSS}</style>

        {/* 헤더 */}
        <div style={{ padding:'52px 24px 0', display:'flex', alignItems:'center',
          justifyContent:'space-between', flexShrink:0 }}>
          <button onClick={() => setSelected(null)}
            style={{ background:'none', border:'none', cursor:'pointer', color:MUTED,
              display:'flex', alignItems:'center', gap:8, fontSize:10,
              letterSpacing:'0.15em', padding:0 }}>
            <svg viewBox="0 0 14 14" fill="none" width="14" height="14">
              <path d="M9 2L4 7l5 5" stroke="currentColor" strokeWidth="0.9" strokeLinecap="round"/>
            </svg>
            돌아가기
          </button>
          <div style={{ display:'flex', alignItems:'baseline', gap:6 }}>
            <span style={{ fontFamily:"'Cormorant Garamond', serif", fontSize:13,
              letterSpacing:'0.4em', color:GOLD, fontWeight:300 }}>SULLO</span>
            <span style={{ fontSize:10, color:MUTED, letterSpacing:'0.05em' }}>· 술로</span>
          </div>
        </div>

        {/* 스크롤 영역 */}
        <div className="detail-scroll" style={{ flex:1, overflowY:'auto', padding:'24px 24px 60px',
          display:'flex', flexDirection:'column', gap:20 }}>

          {/* 상품 정보 */}
          <div style={{ paddingBottom:20, borderBottom:`1px solid rgba(201,168,76,0.12)` }}>
            {selected.category && (
              <p style={{ fontSize:10, letterSpacing:'0.25em', color:MUTED,
                textTransform:'uppercase', marginBottom:8 }}>{selected.category}</p>
            )}
            <h2 style={{ fontFamily:"'Cormorant Garamond', serif", fontSize:26,
              fontWeight:300, lineHeight:1.2, marginBottom:4 }}>{selected.name}</h2>
            {selected.name_en && (
              <p style={{ fontFamily:"'Cormorant Garamond', serif", fontStyle:'italic',
                fontSize:13, color:'#888', marginBottom:10 }}>{selected.name_en}</p>
            )}
            <div style={{ display:'flex', gap:14, fontSize:12, color:MUTED }}>
              {selected.abv != null && <span>ABV {selected.abv}%</span>}
              {selected.origin && <span>{selected.origin}</span>}
            </div>
          </div>

          {/* Flavor Matrix */}
          {selected.fm && Object.keys(selected.fm).length > 0 && (
            <div>
              <p style={{ fontSize:9, letterSpacing:'0.35em', color:MUTED,
                textTransform:'uppercase', marginBottom:14 }}>Flavor Matrix</p>
              <div style={{ display:'flex', flexDirection:'column', gap:9 }}>
                {FM_KEYS.map((key, idx) => {
                  const raw = selected.fm?.[key] ?? 0
                  const pct = Math.min(Math.round(raw * 20), 100)
                  return (
                    <div key={key} style={{ display:'flex', alignItems:'center', gap:10 }}>
                      <span style={{ fontSize:10, color:MUTED, width:44,
                        textAlign:'right', letterSpacing:'0.04em', flexShrink:0 }}>
                        {FM_LABELS[key]}
                      </span>
                      <div style={{ flex:1, height:2, background:MUTED2, position:'relative' }}>
                        <div className="fm-bar"
                          style={{ position:'absolute', left:0, top:0, bottom:0,
                            width:`${pct}%`,
                            background:`linear-gradient(90deg, ${GOLD_DIM}, ${GOLD})`,
                            animationDelay:`${idx*0.04}s` }}/>
                      </div>
                      <span style={{ fontSize:10, color:GOLD, width:22,
                        textAlign:'right', fontVariantNumeric:'tabular-nums' }}>{pct}</span>
                    </div>
                  )
                })}
              </div>
            </div>
          )}

          {/* FM 기준 안내 아코디언 */}
          <div style={{ border:`1px solid ${GOLD_LINE}` }}>
            <button onClick={() => setFmOpen(v => !v)}
              style={{ width:'100%', padding:'13px 16px', background:'rgba(201,168,76,0.03)',
                border:'none', cursor:'pointer', display:'flex', alignItems:'center',
                justifyContent:'space-between', gap:10 }}>
              <div style={{ display:'flex', alignItems:'center', gap:10 }}>
                <div style={{ width:16, height:16, border:`1px solid ${GOLD_LINE}`,
                  borderRadius:'50%', display:'flex', alignItems:'center', justifyContent:'center',
                  flexShrink:0 }}>
                  <svg viewBox="0 0 8 8" fill="none" style={{width:8,height:8}}>
                    <circle cx="4" cy="4" r="3" stroke={GOLD} strokeWidth="0.8"/>
                    <path d="M4 2.5v2l1 0.8" stroke={GOLD} strokeWidth="0.7" strokeLinecap="round"/>
                  </svg>
                </div>
                <span style={{ fontSize:9, letterSpacing:'0.28em', color:GOLD, textTransform:'uppercase' }}>
                  Flavor Matrix 기준 안내
                </span>
              </div>
              <div style={{ display:'flex', alignItems:'center', gap:8 }}>
                <span style={{ fontSize:9, color:MUTED, letterSpacing:'0.06em' }}>10개 속성</span>
                <svg viewBox="0 0 14 14" fill="none"
                  style={{ width:14, height:14, color:MUTED, flexShrink:0,
                    transform: fmOpen ? 'rotate(180deg)' : 'none',
                    transition:'transform 0.35s cubic-bezier(0.22,1,0.36,1)' }}>
                  <path d="M3 5l4 4 4-4" stroke="currentColor" strokeWidth="0.9" strokeLinecap="round"/>
                </svg>
              </div>
            </button>
            {fmOpen && (
              <div style={{ padding:'4px 16px 16px' }}>
                <div style={{ height:1, background:GOLD_LINE, marginBottom:14, opacity:0.4 }}/>
                {FM_KEYS.map((k, i) => (
                  <div key={k} style={{ display:'flex', gap:12, alignItems:'flex-start',
                    padding:'9px 0', borderBottom: i < FM_KEYS.length-1 ? `1px solid ${MUTED2}` : 'none' }}>
                    <span style={{ fontFamily:"'Cormorant Garamond', serif", fontSize:11,
                      color:GOLD_LINE, width:16, flexShrink:0, textAlign:'right', marginTop:1 }}>
                      {i+1}
                    </span>
                    <div style={{ flex:1 }}>
                      <span style={{ fontSize:11, letterSpacing:'0.06em', display:'block', marginBottom:3 }}>
                        {FM_LABELS[k]}
                      </span>
                      <span style={{ fontSize:10, color:MUTED, letterSpacing:'0.03em',
                        lineHeight:1.55, display:'block', marginBottom:5 }}>
                        {FM_DESC_KO[k]}
                      </span>
                      <div style={{ display:'flex', alignItems:'center', gap:6 }}>
                        <span style={{ fontSize:9, color:MUTED, letterSpacing:'0.04em', whiteSpace:'nowrap' }}>
                          {FM_RANGE[k][0]}
                        </span>
                        <div style={{ flex:1, height:1, background:MUTED2, position:'relative' }}/>
                        <span style={{ fontSize:9, color:MUTED, letterSpacing:'0.04em', whiteSpace:'nowrap' }}>
                          {FM_RANGE[k][1]}
                        </span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* 테이스팅 노트 */}
          {selected.tasting_note && (
            <div style={{ borderLeft:`1px solid ${GOLD_LINE}`, padding:'11px 16px',
              background:'rgba(242,237,230,0.04)' }}>
              <p style={{ fontSize:9, letterSpacing:'0.25em', color:GOLD,
                textTransform:'uppercase', marginBottom:7 }}>테이스팅 노트</p>
              <p style={{ fontFamily:"'Cormorant Garamond', serif", fontStyle:'italic',
                fontSize:14, lineHeight:1.65, color:TEXT }}>{selected.tasting_note}</p>
            </div>
          )}

          <button onClick={() => setSelected(null)}
            style={{ width:'100%', padding:13, border:`1px solid ${GOLD_LINE}`,
              background:'transparent', color:MUTED,
              fontFamily:"'Noto Sans KR', sans-serif", fontSize:12,
              letterSpacing:'0.08em', cursor:'pointer', marginTop:4 }}>
            목록으로
          </button>
        </div>
      </main>
    )
  }

  return (
    <main style={{ background:BG, color:TEXT, height:'100dvh', display:'flex',
      flexDirection:'column', overflow:'hidden', fontFamily:"'Noto Sans KR', sans-serif" }}>
      <style>{COMMON_CSS}</style>

      {/* ── 헤더 ── */}
      <div style={{ padding:'52px 24px 0', display:'flex', alignItems:'center',
        justifyContent:'space-between', flexShrink:0 }}>
        <button onClick={() => router.push('/scan')}
          style={{ background:'none', border:'none', cursor:'pointer', color:MUTED,
            display:'flex', alignItems:'center', gap:8, fontSize:10,
            letterSpacing:'0.15em', padding:0 }}>
          <svg viewBox="0 0 14 14" fill="none" width="14" height="14">
            <path d="M9 2L4 7l5 5" stroke="currentColor" strokeWidth="0.9" strokeLinecap="round"/>
          </svg>
          돌아가기
        </button>
        <div style={{ display:'flex', alignItems:'baseline', gap:6 }}>
          <span style={{ fontFamily:"'Cormorant Garamond', serif", fontSize:13,
            letterSpacing:'0.4em', color:GOLD, fontWeight:300 }}>SULLO</span>
          <span style={{ fontSize:10, color:MUTED, letterSpacing:'0.05em' }}>· 술로</span>
        </div>
      </div>

      {/* ── 타이틀 ── */}
      <div style={{ padding:'18px 24px 0', flexShrink:0 }}>
        <h1 style={{ fontFamily:"'Cormorant Garamond', serif", fontWeight:300,
          fontSize:26, lineHeight:1.25, marginBottom:5 }}>
          <span style={{ color:GOLD }}>전체</span> 주류 탐색
        </h1>
        <p style={{ fontSize:10, color:MUTED, letterSpacing:'0.08em' }}>
          {loading ? '불러오는 중…' : `${items.length}종 현재고 기준`}
        </p>
      </div>

      {/* ── 탭 필터 ── */}
      <div className="tab-row" style={{ display:'flex', gap:8, padding:'16px 24px 0',
        flexShrink:0, overflowX:'auto' }}>
        {TABS.map(tab => (
          <button key={tab.value} onClick={() => setActiveTab(tab.value)}
            style={{ padding:'6px 14px',
              border: activeTab === tab.value
                ? `1px solid ${GOLD}`
                : `1px solid ${GOLD_LINE}`,
              background: activeTab === tab.value ? GOLD_DIM : 'transparent',
              color: activeTab === tab.value ? GOLD : MUTED,
              fontFamily:"'Noto Sans KR', sans-serif", fontSize:10,
              letterSpacing:'0.1em', cursor:'pointer', whiteSpace:'nowrap',
              transition:'all 0.2s', flexShrink:0 }}>
            {tab.label}
          </button>
        ))}
      </div>

      {/* ── 카드 그리드 ── */}
      <div className="card-list" style={{ flex:1, overflowY:'auto', padding:'12px 16px 48px' }}>
        {loading ? (
          <div style={{ display:'flex', alignItems:'center', justifyContent:'center',
            paddingTop:60, color:MUTED, fontSize:11, letterSpacing:'0.2em' }}>
            불러오는 중
          </div>
        ) : items.length === 0 ? (
          <div style={{ display:'flex', alignItems:'center', justifyContent:'center',
            paddingTop:60, color:MUTED, fontFamily:"'Cormorant Garamond', serif",
            fontSize:15, fontStyle:'italic' }}>
            목록이 없습니다
          </div>
        ) : (
          <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:12 }}>
            {items.map(item => (
              <div key={item.id} className="grid-card"
                onClick={() => setSelected(item)}
                style={{ borderRadius:12, overflow:'hidden', cursor:'pointer',
                  border:`1px solid rgba(201,168,76,0.14)` }}>
                {/* 카테고리 그라디언트 블록 */}
                <div style={{ height:160, background:categoryGradient(item.category),
                  display:'flex', alignItems:'center', justifyContent:'center',
                  flexDirection:'column', gap:8, position:'relative' }}>
                  <div style={{ width:32, height:1, background:`rgba(201,168,76,0.35)` }}/>
                  <span style={{ fontFamily:"'Cormorant Garamond', serif", fontSize:10,
                    letterSpacing:'0.35em', color:`rgba(201,168,76,0.55)`,
                    textTransform:'uppercase' }}>
                    {item.category ?? 'Liquor'}
                  </span>
                  <div style={{ width:32, height:1, background:`rgba(201,168,76,0.35)` }}/>
                </div>
                {/* 정보 */}
                <div style={{ padding:'10px 12px 14px', background:'rgba(242,237,230,0.03)' }}>
                  {/* 영문명 대제목 */}
                  {item.name_en ? (
                    <>
                      <div style={{ fontWeight:700, fontSize:13, color:TEXT,
                        lineHeight:1.2, marginBottom:2,
                        display:'-webkit-box', WebkitLineClamp:2,
                        WebkitBoxOrient:'vertical' as const, overflow:'hidden' }}>
                        {item.name_en}
                      </div>
                      <div style={{ fontSize:10, color:GOLD, letterSpacing:'0.04em',
                        marginBottom:5,
                        display:'-webkit-box', WebkitLineClamp:1,
                        WebkitBoxOrient:'vertical' as const, overflow:'hidden' }}>
                        {item.name}
                      </div>
                    </>
                  ) : (
                    <div style={{ fontWeight:700, fontSize:13, color:TEXT,
                      lineHeight:1.2, marginBottom:7,
                      display:'-webkit-box', WebkitLineClamp:2,
                      WebkitBoxOrient:'vertical' as const, overflow:'hidden' }}>
                      {item.name}
                    </div>
                  )}
                  {/* 도수 · 영문 원산지 */}
                  <div style={{ fontSize:9, color:MUTED, letterSpacing:'0.04em' }}>
                    {[item.abv != null && `${item.abv}%`, parseOrigin(item.origin)]
                      .filter(Boolean).join(' · ')}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

    </main>
  )
}
