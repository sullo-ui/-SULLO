'use client'

import { useState } from 'react'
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
const CARD_BG   = 'rgba(242,237,230,0.04)'

/* ── FM ── */
const FM_KEYS = [
  'sweetness','vivid','body','texture','carbon',
  'warmth','mood','complex','finish','season',
] as const
type FmKey = (typeof FM_KEYS)[number]
type FmData = Partial<Record<FmKey, number>>
type Liquor = {
  id:number; name:string; name_en?:string
  category?:string; abv?:number; origin?:string
  tasting_note?:string; fm?:FmData; price_range?:string; price?:number
}
const FM_LABELS: Record<FmKey, string> = {
  sweetness:'단맛결', vivid:'생동감', body:'무게감', texture:'질감',
  carbon:'탄산감',   warmth:'온기',  mood:'기분결', complex:'복잡도',
  finish:'여운',     season:'계절감',
}
const FM_DESC_KO: Record<FmKey, string> = {
  sweetness:'단맛의 강도와 드라이함을 나타냅니다.',
  vivid:'생동감 있는 산미와 부드러움의 균형입니다.',
  body:'입 안에서 느껴지는 무게감을 측정합니다.',
  texture:'실키한 질감에서 떫음의 정도입니다.',
  carbon:'탄산의 유무와 강도입니다.',
  warmth:'알코올과 숙성에서 오는 온기입니다.',
  mood:'음용 시 분위기의 차분함과 활기입니다.',
  complex:'향미의 복잡성과 레이어 수입니다.',
  finish:'여운의 길이와 깔끔함입니다.',
  season:'어울리는 계절감입니다.',
}
const FM_RANGE: Record<FmKey, [string, string]> = {
  sweetness:['Dry','Sweet'],     vivid:['Smooth','Tangy'],
  body:['Light','Heavy'],        texture:['Silky','Astringent'],
  carbon:['Still','Sparkling'],  warmth:['Cool','Warm'],
  mood:['Calm','Excited'],       complex:['Simple','Complex'],
  finish:['Clean','Long'],       season:['Summer','Winter'],
}

/* ── 선택지 데이터 (values·scoring-logic 유지, labels 업데이트) ── */
const OCCASION_OPTS = [
  { value:'gift',  label:'오늘은 특별한 날',    categories:['위스키','와인'] },
  { value:'solo',  label:'오늘 하루 수고했어',   categories:['사케','와인']   },
  { value:'party', label:'새로운 술이 궁금해',   categories:['위스키','기타'] },
  { value:'date',  label:'둘이서 마시고 싶어',   categories:['와인']          },
] as const

const MOOD_OPTS = [
  { value:'dry',   label:'깔끔하고 드라이한 맛',  fmKey:'sweetness' as FmKey, min:0,   max:2   },
  { value:'sweet', label:'부드럽고 달콤한 맛',    fmKey:'sweetness' as FmKey, min:3.5, max:5   },
  { value:'heavy', label:'복잡하고 깊은 맛',      fmKey:'body'      as FmKey, min:3.5, max:5   },
  { value:'light', label:'상큼하고 생동감 있는',  fmKey:'body'      as FmKey, min:0,   max:2.5 },
] as const

const BUDGET_OPTS = [
  { value:'3',   label:'부담없이'          },
  { value:'5',   label:'적당하게'          },
  { value:'10',  label:'오늘은 좀 특별하게' },
  { value:'any', label:'스페셜'            },
] as const

const STEPS = [
  { key:'occasion' },
  { key:'mood'     },
  { key:'budget'   },
] as const

/* ── 질문 화면용 표시 데이터 ── */
const Q_TEXTS: [string, string, string][] = [
  ['지금 ', '어떤 순간', '인가요?'],
  ['선호하는 ', '맛의 방향', '은?'],
  ['오늘의 ', '예산', '은?'],
]
const Q_SUBS = [
  ['기념일, 축하, 선물', '퇴근 후, 일상의 쉼표', '호기심, 취향 확장',         '대화, 분위기, 페어링'     ],
  ['잡맛 없이, 여운이 짧고 선명', '편안하고 목 넘김이 좋은', '숙성향, 레이어드, 긴 여운', '과실향, 산미, 가벼운 탄산'],
  ['3만원 이하',         '3~7만원',             '7만원 이상',               '20만원 이상'              ],
]

type Answers = Partial<Record<'occasion'|'mood'|'budget', string>>

function getOptions(step:number) {
  if (step===0) return OCCASION_OPTS.map(o => ({ value:o.value, label:o.label }))
  if (step===1) return MOOD_OPTS.map(o => ({ value:o.value, label:o.label }))
  return BUDGET_OPTS.map(o => ({ value:o.value, label:o.label }))
}

const MOOD_GRADIENTS = [
  'linear-gradient(135deg, #1a3320, #0d4a2d)',
  'linear-gradient(135deg, #2d2008, #4a3010)',
  'linear-gradient(135deg, #1a0a2e, #2d1542)',
  'linear-gradient(135deg, #0d2420, #1a4a38)',
]

function categoryGradient(category?: string): string {
  const c = category ?? ''
  if (c.includes('와인'))   return 'linear-gradient(160deg, #2d1b4e 0%, #4a1942 60%, #1a0d2e 100%)'
  if (c.includes('위스키')) return 'linear-gradient(160deg, #3d2008 0%, #6b3a0f 60%, #2a1505 100%)'
  if (c.includes('전통주')) return 'linear-gradient(160deg, #1a3320 0%, #2d5a3d 60%, #0d2218 100%)'
  if (c.includes('막걸리')) return 'linear-gradient(160deg, #2a2a1a 0%, #4a4520 60%, #1a1a10 100%)'
  if (c.includes('사케'))   return 'linear-gradient(160deg, #1a1a2e 0%, #2d2d4a 60%, #10101e 100%)'
  if (c.includes('리큐르')) return 'linear-gradient(160deg, #1a2a3a 0%, #2d4a5a 60%, #0d1a22 100%)'
  return 'linear-gradient(160deg, #1a1a1a 0%, #2d2d2d 60%, #111 100%)'
}

function applyBudgetFilter(items: Liquor[], budget: string): Liquor[] {
  const hasPriceData = items.some(item => item.price != null)
  if (!hasPriceData) {
    console.log('[recommend] 가격 데이터 없음: liquors 테이블의 price 컬럼을 확인해주세요')
    return items
  }
  return items.filter(item => {
    if (item.price == null) return true
    switch (budget) {
      case '3':   return item.price <= 30000
      case '5':   return item.price > 30000 && item.price <= 70000
      case '10':  return item.price >= 70000 && item.price < 200000
      case 'any': return item.price >= 200000
      default:    return true
    }
  })
}

function scoreItems(all:Liquor[], answers:Answers): Liquor[] {
  const occ  = OCCASION_OPTS.find(o => o.value === answers.occasion)
  const mood = MOOD_OPTS.find(o => o.value === answers.mood)
  const pool = answers.budget ? applyBudgetFilter(all, answers.budget) : all
  return pool
    .map(item => {
      let score = 0
      if (occ  && occ.categories.some(c => item.category?.includes(c))) score += 3
      if (mood && item.fm) {
        const v = item.fm[mood.fmKey]
        if (v!=null && v>=mood.min && v<=mood.max) score += 2
      }
      return { item, score }
    })
    .sort((a,b) => b.score-a.score)
    .slice(0,5)
    .map(s => s.item)
}

/* ── SVG 아이콘 ── */
function IcoChampagne() {
  return (
    <svg viewBox="0 0 24 24" fill="none" width="24" height="24">
      <path d="M8 4h8L14 14H10L8 4z" stroke={GOLD} strokeWidth="0.85" strokeLinejoin="round"/>
      <path d="M9.5 8c.8 1.4 4.2 1.4 5 0" stroke={GOLD} strokeWidth="0.7" strokeLinecap="round"/>
      <line x1="12" y1="14" x2="12" y2="19" stroke={GOLD} strokeWidth="0.85"/>
      <line x1="9" y1="19" x2="15" y2="19" stroke={GOLD} strokeWidth="0.85"/>
    </svg>
  )
}
function IcoMoon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" width="24" height="24">
      <path d="M20 13.5A8 8 0 0110.5 4 7.5 7.5 0 1020 13.5z" stroke={GOLD} strokeWidth="0.85"/>
      <path d="M17.5 6l.5 1.3 1.3.5-1.3.5-.5 1.2-.5-1.2-1.3-.5 1.3-.5L17.5 6z"
        stroke={GOLD} strokeWidth="0.6" fill={`${GOLD}55`}/>
    </svg>
  )
}
function IcoCompass() {
  return (
    <svg viewBox="0 0 24 24" fill="none" width="24" height="24">
      <circle cx="12" cy="12" r="9" stroke={GOLD} strokeWidth="0.85"/>
      <path d="M12 7v1.5M12 15.5V17M7 12h1.5M15.5 12H17" stroke={GOLD} strokeWidth="0.7" strokeLinecap="round"/>
      <path d="M10 10l3.5 1.5L12 14l-3.5-1.5L10 10z" stroke={GOLD} strokeWidth="0.7"/>
    </svg>
  )
}
function IcoCandle() {
  return (
    <svg viewBox="0 0 24 24" fill="none" width="24" height="24">
      <rect x="9" y="11" width="6" height="10" rx="0.5" stroke={GOLD} strokeWidth="0.85"/>
      <path d="M12 11V8.5" stroke={GOLD} strokeWidth="0.85"/>
      <path d="M12 5.5c0 0-1.8 1.8-1.8 3C10.2 9.7 11 10 12 10s1.8-.3 1.8-1.5C13.8 7.3 12 5.5 12 5.5z"
        stroke={GOLD} strokeWidth="0.7" fill={`${GOLD}30`}/>
      <line x1="8" y1="21" x2="16" y2="21" stroke={GOLD} strokeWidth="0.6"/>
    </svg>
  )
}
function IcoWave() {
  return (
    <svg viewBox="0 0 24 24" fill="none" width="24" height="24">
      <path d="M3 8c1.5-1.5 3 1.5 4.5 0S10.5 6.5 12 8s3 1.5 4.5 0S19 6.5 21 8"
        stroke={GOLD} strokeWidth="0.85" strokeLinecap="round"/>
      <path d="M3 12c1.5-1.5 3 1.5 4.5 0S10.5 10.5 12 12s3 1.5 4.5 0S19 10.5 21 12"
        stroke={GOLD} strokeWidth="0.85" strokeLinecap="round"/>
      <path d="M3 16c1.5-1.5 3 1.5 4.5 0S10.5 14.5 12 16s3 1.5 4.5 0S19 14.5 21 16"
        stroke={GOLD} strokeWidth="0.85" strokeLinecap="round"/>
    </svg>
  )
}
function IcoPetal() {
  return (
    <svg viewBox="0 0 24 24" fill="none" width="24" height="24">
      <path d="M12 4c1.2 3.2 5 5.5 5 8.5a5 5 0 01-10 0C7 9.5 10.8 7.2 12 4z"
        stroke={GOLD} strokeWidth="0.85"/>
      <path d="M7.5 9.5c2 1 3.5 3 4.5 3M16.5 9.5c-2 1-3.5 3-4.5 3"
        stroke={GOLD} strokeWidth="0.6" strokeLinecap="round"/>
      <circle cx="12" cy="12" r="1" fill={`${GOLD}66`}/>
    </svg>
  )
}
function IcoLayers() {
  return (
    <svg viewBox="0 0 24 24" fill="none" width="24" height="24">
      <path d="M4 17l8 3.5 8-3.5" stroke={GOLD} strokeWidth="0.85" strokeLinecap="round" strokeLinejoin="round"/>
      <path d="M4 12.5l8 3.5 8-3.5" stroke={GOLD} strokeWidth="0.85" strokeLinecap="round" strokeLinejoin="round"/>
      <path d="M4 8l8 3.5 8-3.5L12 4 4 8z" stroke={GOLD} strokeWidth="0.85" strokeLinecap="round" strokeLinejoin="round"/>
    </svg>
  )
}
function IcoLeaf() {
  return (
    <svg viewBox="0 0 24 24" fill="none" width="24" height="24">
      <path d="M5 20C5 20 7 7 20 4c0 0-2 13-15 16z"
        stroke={GOLD} strokeWidth="0.85" strokeLinejoin="round" fill={`${GOLD}10`}/>
      <path d="M5 20l7.5-7.5" stroke={GOLD} strokeWidth="0.7" strokeLinecap="round"/>
    </svg>
  )
}
function IcoDropSm() {
  return (
    <svg viewBox="0 0 24 24" fill="none" width="24" height="24">
      <path d="M12 10c0 0-4 4.5-4 7.5a4 4 0 008 0C16 14.5 12 10 12 10z"
        stroke={GOLD} strokeWidth="0.85" fill={`${GOLD}18`}/>
    </svg>
  )
}
function IcoDropMd() {
  return (
    <svg viewBox="0 0 24 24" fill="none" width="24" height="24">
      <path d="M12 7c0 0-5 5.5-5 9a5 5 0 0010 0C17 12.5 12 7 12 7z"
        stroke={GOLD} strokeWidth="0.85" fill={`${GOLD}28`}/>
    </svg>
  )
}
function IcoDropLg() {
  return (
    <svg viewBox="0 0 24 24" fill="none" width="24" height="24">
      <path d="M12 4c0 0-6 6.5-6 10.5a6 6 0 0012 0C18 10.5 12 4 12 4z"
        stroke={GOLD} strokeWidth="0.85" fill={`${GOLD}38`}/>
    </svg>
  )
}
function IcoDiamond() {
  return (
    <svg viewBox="0 0 24 24" fill="none" width="24" height="24">
      <path d="M12 3l9 5.5-9 12.5L3 8.5 12 3z"
        stroke={GOLD} strokeWidth="0.85" strokeLinejoin="round" fill={`${GOLD}10`}/>
      <path d="M3 8.5h18M8.5 8.5L12 21M15.5 8.5L12 21"
        stroke={GOLD} strokeWidth="0.5" opacity="0.45"/>
    </svg>
  )
}

const STEP_ICONS = [
  [<IcoChampagne key="a"/>, <IcoMoon key="b"/>, <IcoCompass key="c"/>, <IcoCandle key="d"/>],
  [<IcoWave key="a"/>,      <IcoPetal key="b"/>, <IcoLayers key="c"/>, <IcoLeaf key="d"/>  ],
  [<IcoDropSm key="a"/>,   <IcoDropMd key="b"/>, <IcoDropLg key="c"/>, <IcoDiamond key="d"/>],
]

/* ── FmBars ── */
function FmBars({ fm }: { fm:FmData }) {
  return (
    <div style={{ display:'flex', flexDirection:'column', gap:9 }}>
      {FM_KEYS.map((key, idx) => {
        const raw = fm[key] ?? 0
        const pct = Math.min(Math.round(raw * 20), 100)
        return (
          <div key={key} style={{ display:'flex', alignItems:'center', gap:10 }}>
            <span style={{ fontSize:10, color:MUTED, width:44, textAlign:'right',
              letterSpacing:'0.04em', flexShrink:0 }}>
              {FM_LABELS[key]}
            </span>
            <div style={{ flex:1, height:2, background:MUTED2, position:'relative' }}>
              <div style={{ position:'absolute', left:0, top:0, bottom:0, width:`${pct}%`,
                background:`linear-gradient(90deg, ${GOLD_DIM}, ${GOLD})`,
                animationDelay:`${idx*0.04}s` }}/>
            </div>
            <span style={{ fontSize:10, color:GOLD, width:22, textAlign:'right',
              fontVariantNumeric:'tabular-nums' }}>{pct}</span>
          </div>
        )
      })}
    </div>
  )
}

/* ── ResultView ── */
function ResultView({ results, onReset }: { results:Liquor[]; onReset:()=>void }) {
  const [activeTab, setActiveTab] = useState(0)
  const [fmOpen, setFmOpen]       = useState(false)
  const router = useRouter()

  const top3    = results.slice(0, 3)
  const current = top3[activeTab] ?? null

  function switchTab(idx: number) { setActiveTab(idx); setFmOpen(false) }

  return (
    <main style={{ background:BG, color:TEXT, minHeight:'100dvh', display:'flex',
      flexDirection:'column', fontFamily:"'Noto Sans KR', sans-serif" }}>
      <style>{`
        .r-scroll::-webkit-scrollbar { display:none; }
        .r-scroll { scrollbar-width:none; }
      `}</style>

      {/* 헤더 */}
      <div style={{ padding:'52px 24px 20px', flexShrink:0 }}>
        <button onClick={onReset}
          style={{ background:'none', border:'none', cursor:'pointer', color:MUTED,
            display:'flex', alignItems:'center', gap:8, fontSize:10,
            letterSpacing:'0.15em', padding:0, marginBottom:12 }}>
          <svg viewBox="0 0 14 14" fill="none" width="14" height="14">
            <path d="M9 2L4 7l5 5" stroke="currentColor" strokeWidth="0.9" strokeLinecap="round"/>
          </svg>
          돌아가기
        </button>
        <div style={{ fontSize:9, letterSpacing:'0.35em', color:GOLD, textTransform:'uppercase' }}>
          SULLO 추천
        </div>
      </div>

      <div className="r-scroll" style={{ flex:1, overflowY:'auto', padding:'0 24px 60px' }}>
        {/* 1위/2위/3위 탭 */}
        {top3.length > 1 && (
          <div style={{ display:'flex', gap:8, marginBottom:24 }}>
            {top3.map((_, i) => (
              <button key={i} onClick={() => switchTab(i)}
                style={{ flex:1, padding:'9px 4px',
                  border: activeTab===i ? `1px solid ${GOLD}` : `1px solid ${GOLD_LINE}`,
                  background: activeTab===i ? GOLD_DIM : 'transparent',
                  color: activeTab===i ? GOLD : MUTED,
                  fontFamily:"'Noto Sans KR', sans-serif",
                  fontSize:11, letterSpacing:'0.12em', cursor:'pointer' }}>
                {i===0 ? '1위' : i===1 ? '2위' : '3위'}
              </button>
            ))}
          </div>
        )}

        {current ? (
          <>
            {/* 카테고리 그라디언트 블록 */}
            <div style={{ height:260, display:'flex', alignItems:'center', justifyContent:'center',
              marginBottom:20, background:categoryGradient(current.category),
              borderRadius:8, overflow:'hidden', flexDirection:'column', gap:16,
              position:'relative' }}>
              {/* 상단 라인 장식 */}
              <div style={{ position:'absolute', top:28, left:'50%', transform:'translateX(-50%)',
                display:'flex', flexDirection:'column', alignItems:'center', gap:6 }}>
                <div style={{ width:1, height:20, background:`rgba(201,168,76,0.25)` }}/>
              </div>
              {/* 카테고리 텍스트 */}
              <div style={{ display:'flex', flexDirection:'column', alignItems:'center', gap:12 }}>
                <div style={{ display:'flex', alignItems:'center', gap:14 }}>
                  <div style={{ width:28, height:1, background:`rgba(201,168,76,0.35)` }}/>
                  <span style={{ fontFamily:"'Cormorant Garamond', serif", fontSize:11,
                    letterSpacing:'0.5em', color:`rgba(201,168,76,0.6)`,
                    textTransform:'uppercase' }}>
                    {current.category ?? 'Liquor'}
                  </span>
                  <div style={{ width:28, height:1, background:`rgba(201,168,76,0.35)` }}/>
                </div>
                <div style={{ width:4, height:4, borderRadius:'50%',
                  background:`rgba(201,168,76,0.4)` }}/>
              </div>
              {/* 하단 라인 장식 */}
              <div style={{ position:'absolute', bottom:28, left:'50%', transform:'translateX(-50%)',
                display:'flex', flexDirection:'column', alignItems:'center', gap:6 }}>
                <div style={{ width:1, height:20, background:`rgba(201,168,76,0.25)` }}/>
              </div>
            </div>

            {/* 이름: name_en 대제목(흰색 볼드) + name 부제(골드 소문자) */}
            <div style={{ marginBottom:20 }}>
              {current.name_en ? (
                <>
                  <h2 style={{ fontSize:30, fontWeight:700, color:TEXT, lineHeight:1.1, marginBottom:6 }}>
                    {current.name_en}
                  </h2>
                  <p style={{ fontSize:14, color:GOLD, letterSpacing:'0.05em' }}>{current.name}</p>
                </>
              ) : (
                <h2 style={{ fontSize:26, fontWeight:700, color:TEXT, lineHeight:1.2 }}>
                  {current.name}
                </h2>
              )}
            </div>

            {/* 3칸 정보 박스 */}
            <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr 1fr',
              gap:1, background:GOLD_LINE, border:`1px solid ${GOLD_LINE}`,
              marginBottom:24, borderRadius:4, overflow:'hidden' }}>
              {[
                { label:'도수',  value: current.abv != null ? `${current.abv}%` : '—' },
                { label:'용량',  value: '—' },
                { label:'가격대', value: current.price_range ?? '—' },
              ].map(({ label, value }) => (
                <div key={label} style={{ background:BG, padding:'12px 8px', textAlign:'center' }}>
                  <div style={{ fontSize:9, color:MUTED, letterSpacing:'0.2em',
                    textTransform:'uppercase', marginBottom:5 }}>{label}</div>
                  <div style={{ fontSize:14, color:TEXT, fontVariantNumeric:'tabular-nums' }}>{value}</div>
                </div>
              ))}
            </div>

            {/* Flavor Matrix */}
            {current.fm && Object.keys(current.fm).length > 0 && (
              <div style={{ marginBottom:24 }}>
                <p style={{ fontSize:9, letterSpacing:'0.35em', color:MUTED,
                  textTransform:'uppercase', marginBottom:14 }}>Flavor Matrix</p>
                <FmBars fm={current.fm}/>
              </div>
            )}

            {/* FM 기준 안내 아코디언 */}
            <div style={{ border:`1px solid ${GOLD_LINE}`, marginBottom:24 }}>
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
            {current.tasting_note && (
              <div style={{ borderLeft:`1px solid ${GOLD_LINE}`, padding:'11px 16px',
                background:CARD_BG, marginBottom:24 }}>
                <p style={{ fontSize:9, letterSpacing:'0.25em', color:GOLD,
                  textTransform:'uppercase', marginBottom:7 }}>테이스팅 노트</p>
                <p style={{ fontFamily:"'Cormorant Garamond', serif", fontStyle:'italic',
                  fontSize:14, lineHeight:1.65, color:TEXT }}>{current.tasting_note}</p>
              </div>
            )}
          </>
        ) : (
          <div style={{ display:'flex', alignItems:'center', justifyContent:'center',
            padding:'60px 0', color:MUTED, fontFamily:"'Cormorant Garamond', serif",
            fontSize:15, fontStyle:'italic' }}>
            조건에 맞는 주류를 찾지 못했습니다
          </div>
        )}

        {/* 리뷰 섹션 */}
        <div style={{ marginBottom:28 }}>
          <p style={{ fontSize:9, letterSpacing:'0.28em', color:GOLD,
            textTransform:'uppercase', marginBottom:14 }}>술로 사용자 리뷰</p>
          <div style={{ display:'flex', flexDirection:'column', gap:10 }}>
            {[
              { stars:5, text:'특별한 날 선물로 샀는데 너무 좋았어요', tag:'특별한 날' },
              { stars:4, text:'퇴근 후 혼자 한 잔, 여운이 길어서 좋았어요', tag:'하루의 쉼표' },
            ].map((r, i) => (
              <div key={i} style={{ background:'#1A1A1A', border:`1px solid ${GOLD_LINE}`,
                padding:'14px 16px' }}>
                <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between',
                  marginBottom:8 }}>
                  <div style={{ display:'flex', gap:2 }}>
                    {[1,2,3,4,5].map(s => (
                      <span key={s} style={{ fontSize:11,
                        color: s <= r.stars ? GOLD : '#333333' }}>★</span>
                    ))}
                  </div>
                  <span style={{ fontSize:9, color:GOLD, border:`1px solid ${GOLD_LINE}`,
                    padding:'2px 8px', letterSpacing:'0.08em', borderRadius:2 }}>
                    {r.tag}
                  </span>
                </div>
                <p style={{ fontSize:12, color:TEXT, lineHeight:1.55,
                  letterSpacing:'0.03em' }}>{r.text}</p>
              </div>
            ))}
          </div>
        </div>

        {/* CTA 버튼 */}
        <div style={{ display:'flex', flexDirection:'column', gap:10 }}>
          <button onClick={() => router.push('/scan')}
            style={{ width:'100%', padding:15, border:`1px solid ${GOLD}`,
              background:GOLD_DIM, color:GOLD,
              fontFamily:"'Noto Sans KR', sans-serif", fontSize:11,
              letterSpacing:'0.2em', cursor:'pointer',
              display:'flex', alignItems:'center', justifyContent:'center', gap:9 }}>
            <svg viewBox="0 0 13 13" fill="none" width="13" height="13">
              <circle cx="6.5" cy="6.5" r="5.5" stroke="currentColor" strokeWidth="0.8"/>
              <path d="M4 6.5l1.5 1.5 3.5-3" stroke="currentColor" strokeWidth="0.85" strokeLinecap="round"/>
            </svg>
            라벨 스캔하기
          </button>
          <button onClick={onReset}
            style={{ width:'100%', padding:14, border:`1px solid ${GOLD_LINE}`,
              background:'transparent', color:MUTED,
              fontFamily:"'Noto Sans KR', sans-serif", fontSize:11,
              letterSpacing:'0.15em', cursor:'pointer' }}>
            다시 추천받기
          </button>
        </div>
      </div>
    </main>
  )
}

/* ── 메인 컴포넌트 ── */
export default function RecommendPage() {
  const [step, setStep]       = useState(0)
  const [answers, setAnswers] = useState<Answers>({})
  const [results, setResults]         = useState<Liquor[]>([])
  const [loading, setLoading]         = useState(false)
  const [done, setDone]               = useState(false)
  const [selectedValue, setSelectedValue] = useState<string|null>(null)
  const router = useRouter()

  async function handleSelect(value: string) {
    setSelectedValue(value)
    const key = STEPS[step].key
    const next: Answers = { ...answers, [key]: value }
    setAnswers(next)
    if (step < STEPS.length - 1) {
      setTimeout(() => { setStep(s => s + 1); setSelectedValue(null) }, 160)
      return
    }
    setLoading(true)
    try {
      const { data } = await createClient().from('liquors').select('*').limit(150)
      setResults(scoreItems((data as Liquor[]) ?? [], next))
    } finally { setLoading(false); setDone(true) }
  }

  function reset() { setStep(0); setAnswers({}); setResults([]); setDone(false); setSelectedValue(null) }

  if (done) return <ResultView results={results} onReset={reset}/>

  const opts            = getOptions(step)
  const [before, em, after] = Q_TEXTS[step]

  return (
    <main style={{ background:BG, color:TEXT, height:'100dvh', display:'flex',
      flexDirection:'column', fontFamily:"'Noto Sans KR', sans-serif", overflow:'hidden' }}>
      <style>{`
        @keyframes fadeInUp { from{opacity:0;transform:translateY(10px)} to{opacity:1;transform:translateY(0)} }
        .step-in { animation: fadeInUp 0.32s ease-out both; }
        .q-scroll::-webkit-scrollbar { display:none; }
        .q-scroll { scrollbar-width:none; }
        .choice-card:focus { outline: none; }
      `}</style>

      {/* ── 헤더 ── */}
      <div style={{ padding:'52px 24px 32px', flexShrink:0 }}>
        {/* 돌아가기 */}
        <button
          onClick={() => step > 0 ? setStep(s => s - 1) : router.back()}
          style={{ background:'none', border:'none', cursor:'pointer', color:MUTED,
            display:'flex', alignItems:'center', gap:8, fontSize:10,
            letterSpacing:'0.15em', padding:0, marginBottom:28 }}>
          <svg viewBox="0 0 14 14" fill="none" width="14" height="14">
            <path d="M9 2L4 7l5 5" stroke="currentColor" strokeWidth="0.9" strokeLinecap="round"/>
          </svg>
          돌아가기
        </button>

        {/* 프로그레스 바 (3개 세그먼트) */}
        <div style={{ display:'flex', gap:6, marginBottom:28 }}>
          {[0,1,2].map(i => (
            <div key={i} style={{ height:2, flex:1,
              background: i <= step ? GOLD : MUTED2,
              transition:'background 0.4s ease' }}/>
          ))}
        </div>

        {/* 스텝 레이블 */}
        <div style={{ fontSize:9, letterSpacing:'0.3em', color:GOLD,
          textTransform:'uppercase', marginBottom:12 }}>
          질문 {step+1} / 3
        </div>

        {/* 질문 텍스트 */}
        <div style={{ fontFamily:"'Cormorant Garamond', serif", fontWeight:300,
          fontSize:24, lineHeight:1.35 }}>
          {before}
          <em style={{ fontStyle:'italic', color:GOLD, paddingRight:'6px' }}>{em}</em>
          {after}
        </div>
      </div>

      {/* ── 선택 카드 목록 ── */}
      <div key={step} className="step-in q-scroll"
        style={{ flex:1, padding:'0 24px 32px', display:'flex',
          flexDirection:'column', gap:12, overflowY:'auto' }}>
        {opts.map((opt, idx) => {
          const isMood    = step === 1
          const isActive  = selectedValue === opt.value
          const moodBg    = MOOD_GRADIENTS[idx]
          return (
            <button
              key={opt.value}
              className="choice-card"
              onClick={() => handleSelect(opt.value)}
              disabled={loading}
              style={{
                padding: isMood ? '22px 20px' : '18px 20px',
                border: isActive ? `1px solid ${GOLD}` : `1px solid ${GOLD_LINE}`,
                background: isMood
                  ? (isActive ? moodBg : `${moodBg.replace('linear-gradient', 'linear-gradient')}`)
                  : (isActive ? GOLD_DIM : 'transparent'),
                color: TEXT,
                cursor: loading ? 'wait' : 'pointer',
                textAlign: 'left',
                display: 'flex', alignItems: 'center', gap: 16,
                transition: 'border-color 0.15s, opacity 0.15s',
                width: '100%',
                opacity: isMood && !isActive ? 0.88 : 1,
              }}>
              {/* 아이콘 */}
              <div style={{ width:24, height:24, flexShrink:0,
                display:'flex', alignItems:'center', justifyContent:'center' }}>
                {STEP_ICONS[step][idx]}
              </div>
              {/* 텍스트 */}
              <div style={{ flex:1 }}>
                <div style={{ fontFamily:"'Cormorant Garamond', serif", fontWeight:300,
                  fontSize:16, color:TEXT, letterSpacing:'0.02em', lineHeight:1.3, marginBottom:4 }}>
                  {opt.label}
                </div>
                <div style={{ fontSize:12, color: isMood ? 'rgba(242,237,230,0.5)' : '#666666',
                  letterSpacing:'0.03em', lineHeight:1.45 }}>
                  {Q_SUBS[step]?.[idx]}
                </div>
              </div>
            </button>
          )
        })}
      </div>
    </main>
  )
}
