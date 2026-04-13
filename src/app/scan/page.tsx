'use client'

import { useRef, useState, useEffect, useCallback } from 'react'
import { useRouter } from 'next/navigation'

/* ─────────────── 상수 ─────────────── */
const GOLD      = '#C9A84C'
const BG        = '#0F0F0F'
const TEXT      = '#F2EDE6'
const MUTED     = 'rgba(242,237,230,0.38)'
const MUTED2    = 'rgba(242,237,230,0.09)'
const CARD      = 'rgba(242,237,230,0.04)'
const GOLD_DIM  = 'rgba(201,168,76,0.14)'
const GOLD_LINE = 'rgba(201,168,76,0.30)'
const STORE     = '와인앤모어 강남점'

/* ─────────────── FM 정의 ─────────────── */
const FM_KEYS = ['sweetness','vivid','body','texture','carbon','warmth','mood','complex','finish','season'] as const
type FmKey = (typeof FM_KEYS)[number]
type FmData = Partial<Record<FmKey, number>>

const FM_LABEL: Record<FmKey, string> = {
  sweetness:'단맛결', vivid:'생동감', body:'무게감', texture:'질감',
  carbon:'탄산감',   warmth:'온기',  mood:'기분결', complex:'복잡도',
  finish:'여운',     season:'계절감',
}
const FM_RANGE: Record<FmKey, [string, string]> = {
  sweetness:['Dry','Sweet'],     vivid:['Smooth','Tangy'],
  body:['Light','Heavy'],        texture:['Silky','Astringent'],
  carbon:['Still','Sparkling'],  warmth:['Cool','Warm'],
  mood:['Calm','Excited'],       complex:['Simple','Complex'],
  finish:['Clean','Long'],       season:['Summer','Winter'],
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

/* ─────────────── 타입 ─────────────── */
type Liquor = {
  id: number; name: string; name_en?: string
  category?: string; abv?: number; origin?: string
  producer?: string; tasting_note?: string; fm?: FmData
  image_url?: string | null
}
type AppState = 'idle' | 'loading' | 'result'

/* ─────────────── 공통 CSS ─────────────── */
const GLOBAL_CSS = `
  *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }

  @keyframes beam {
    0%   { top: 8%;  opacity: 0; }
    6%   { opacity: 1; }
    94%  { opacity: 1; }
    100% { top: 92%; opacity: 0; }
  }
  @keyframes lbeam {
    0%   { top: 0%;   opacity: 0; }
    8%   { opacity: 0.9; }
    92%  { opacity: 0.9; }
    100% { top: 100%; opacity: 0; }
  }
  @keyframes pulse {
    0%,100% { opacity:1; transform:scale(1); }
    50%      { opacity:.35; transform:scale(.65); }
  }
  @keyframes barGrow { from { width: 0%; } }
  @keyframes fadeUp  { from { opacity:0; transform:translateY(10px); } to { opacity:1; transform:translateY(0); } }

  .scan-beam {
    position: absolute; left: 0; right: 0; height: 1px;
    background: linear-gradient(90deg, transparent 0%, ${GOLD} 30%, rgba(201,168,76,0.9) 50%, ${GOLD} 70%, transparent 100%);
    animation: beam 2.4s cubic-bezier(0.4,0,0.6,1) infinite;
    box-shadow: 0 0 8px rgba(201,168,76,0.4);
  }
  .lb-beam {
    position: absolute; left: -17px; right: -17px; height: 1px;
    background: linear-gradient(90deg, transparent, ${GOLD}, transparent);
    animation: lbeam 2.4s cubic-bezier(0.4,0,0.6,1) infinite;
  }
  .live-dot {
    width: 6px; height: 6px; border-radius: 50%; background: ${GOLD};
    animation: pulse 1.4s ease-in-out infinite;
    flex-shrink: 0;
  }
  .bar-grow { animation: barGrow 0.85s cubic-bezier(0.4,0,0.2,1) both; }
  .fup { animation: fadeUp 0.4s ease-out both; }
  .result-scroll::-webkit-scrollbar { display: none; }
  .result-scroll { scrollbar-width: none; }
  .step { opacity: 0.2; transition: opacity 0.5s ease; }
  .step.active { opacity: 1; }
  .step.done   { opacity: 0.48; }
`

/* ─────────────── 메인 컴포넌트 ─────────────── */
export default function ScanPage() {
  const videoRef  = useRef<HTMLVideoElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const streamRef = useRef<MediaStream | null>(null)

  const [appState, setAppState]       = useState<AppState>('idle')
  const [camReady, setCamReady]       = useState(false)
  const [liquor, setLiquor]           = useState<Liquor | null>(null)
  const [similar, setSimilar]         = useState<Liquor[]>([])
  const [loadStep, setLoadStep]       = useState(0)
  const [fmOpen, setFmOpen]           = useState(false)
  const [errMsg, setErrMsg]           = useState<string | null>(null)
  const [failedImages, setFailedImages] = useState<Set<number>>(new Set())
  const router = useRouter()

  /* 카메라 */
  const startCamera = useCallback(async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment', width:{ideal:1280}, height:{ideal:720} },
      })
      streamRef.current = stream
      if (videoRef.current) {
        videoRef.current.srcObject = stream
        videoRef.current.onloadedmetadata = () => setCamReady(true)
      }
    } catch { setErrMsg('카메라 권한이 필요합니다.') }
  }, [])

  useEffect(() => {
    startCamera()
    return () => { streamRef.current?.getTracks().forEach(t => t.stop()) }
  }, [startCamera])

  /* 로딩 타이머 */
  useEffect(() => {
    if (appState !== 'loading') { setLoadStep(0); return }
    const ts = [
      setTimeout(() => setLoadStep(1), 900),
      setTimeout(() => setLoadStep(2), 2100),
      setTimeout(() => setLoadStep(3), 3400),
    ]
    return () => ts.forEach(clearTimeout)
  }, [appState])

  /* 캡처 → API */
  async function capture() {
    if (!videoRef.current || !canvasRef.current) return
    const v = videoRef.current, c = canvasRef.current
    c.width = v.videoWidth; c.height = v.videoHeight
    c.getContext('2d')!.drawImage(v, 0, 0)
    const b64 = c.toDataURL('image/jpeg', 0.85).split(',')[1]
    setAppState('loading')
    try {
      const res  = await fetch('/api/scan', { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({image:b64}) })
      const json = await res.json()
      if (!res.ok || json.error) { setErrMsg('라벨을 인식하지 못했습니다.'); setAppState('idle'); return }
      setLiquor(json.results[0])
      setSimilar((json.results as Liquor[]).slice(1, 4))
      setAppState('result')
    } catch { setErrMsg('서버 오류가 발생했습니다.'); setAppState('idle') }
  }

  function reset() { setAppState('idle'); setLiquor(null); setSimilar([]); setFmOpen(false); setErrMsg(null) }


  /* ══════════════════════════════════════════════
     LOADING
  ══════════════════════════════════════════════ */
  if (appState === 'loading') {
    const STEPS = [
      { name:'라벨 인식 완료',      detail:'이미지 분석 및 텍스트 추출',
        icon: <svg viewBox="0 0 13 13" fill="none" style={{width:13,height:13}}>
          <circle cx="6.5" cy="6.5" r="5.5" stroke="currentColor" strokeWidth="0.8" opacity="0.4"/>
          <path d="M3.5 6.5l2 2 4-4" stroke={GOLD} strokeWidth="0.9" strokeLinecap="round"/>
        </svg> },
      { name:'주류 DB 매칭 중',      detail:'제조사·빈티지·원산지 확인',
        icon: <svg viewBox="0 0 13 13" fill="none" style={{width:13,height:13}}>
          <rect x="1" y="2.5" width="11" height="8" rx="1" stroke="currentColor" strokeWidth="0.8" opacity="0.4"/>
          <path d="M3.5 6h6M3.5 8h4" stroke={GOLD} strokeWidth="0.8" strokeLinecap="round"/>
        </svg> },
      { name:'Flavor Matrix 생성',  detail:'10개 속성 벡터 산출',
        icon: <svg viewBox="0 0 13 13" fill="none" style={{width:13,height:13}}>
          <path d="M6.5 1L8 5h4l-3.5 2.5 1.5 4L6.5 9 3 11.5l1.5-4L1 5h4Z" stroke="currentColor" strokeWidth="0.7" opacity="0.4"/>
          <circle cx="6.5" cy="6.5" r="1.5" fill={GOLD}/>
        </svg> },
      { name:'유사 상품 추천 준비', detail:'취향 기반 3종 선별',
        icon: <svg viewBox="0 0 13 13" fill="none" style={{width:13,height:13}}>
          <circle cx="6.5" cy="5" r="3" stroke="currentColor" strokeWidth="0.8" opacity="0.4"/>
          <path d="M4 10c0-1.4 1.1-2.5 2.5-2.5S9 8.6 9 10" stroke={GOLD} strokeWidth="0.8" strokeLinecap="round"/>
        </svg> },
    ]
    const PCT    = [18, 50, 77, 100]
    const STATUS = ['라벨 인식 중', 'DB 매칭 중…', 'Matrix 생성 중…', '추천 준비 중…']

    return (
      <main style={{ background:BG, color:TEXT, height:'100dvh', display:'flex', flexDirection:'column',
        alignItems:'center', justifyContent:'center', padding:'0 28px',
        fontFamily:"'Noto Sans KR', sans-serif" }}>
        <style>{GLOBAL_CSS}</style>

        {/* 배경 헤이즈 */}
        <div style={{ position:'fixed', inset:0, pointerEvents:'none',
          background:`radial-gradient(ellipse 60% 40% at 50% 110%, rgba(201,168,76,0.07) 0%, transparent 70%),
                      radial-gradient(ellipse 30% 20% at 80% 10%, rgba(201,168,76,0.04) 0%, transparent 60%)` }}/>

        {/* 로고 */}
        <div style={{ fontFamily:"'Cormorant Garamond', serif", fontWeight:300, fontSize:11,
          letterSpacing:'0.44em', color:GOLD, textTransform:'uppercase', marginBottom:44 }}>
          SULLO &nbsp;·&nbsp; 술로
        </div>

        {/* 병 + 코너 + 빔 */}
        <div style={{ position:'relative', width:64, height:120, marginBottom:36 }}>
          {/* 코너 브래킷 */}
          {([
            {top:-9,  left:-17,  borderWidth:'1px 0 0 1px'},
            {top:-9,  right:-17, borderWidth:'1px 1px 0 0'},
            {bottom:-9, left:-17,  borderWidth:'0 0 1px 1px'},
            {bottom:-9, right:-17, borderWidth:'0 1px 1px 0'},
          ] as React.CSSProperties[]).map((s, i) => (
            <span key={i} style={{ position:'absolute', width:13, height:13,
              borderColor:GOLD_LINE, borderStyle:'solid', ...s }}/>
          ))}
          <div className="lb-beam"/>
          <svg style={{width:64,height:120}} viewBox="0 0 64 120" fill="none">
            <path d="M24 40 C20 44 16 52 16 70 C16 96 20 108 24 112 L40 112 C44 108 48 96 48 70 C48 52 44 44 40 40Z"
              stroke={GOLD} strokeWidth="0.8" fill="rgba(201,168,76,0.06)"/>
            <rect x="26" y="18" width="12" height="24" rx="2"
              stroke={GOLD} strokeWidth="0.8" fill="rgba(201,168,76,0.06)"/>
            <rect x="28" y="10" width="8" height="10" rx="1"
              stroke="rgba(201,168,76,0.5)" strokeWidth="0.7" fill="rgba(201,168,76,0.1)"/>
            <line x1="22" y1="66" x2="42" y2="66" stroke="rgba(201,168,76,0.25)" strokeWidth="0.5"/>
            <line x1="22" y1="75" x2="42" y2="75" stroke="rgba(201,168,76,0.15)" strokeWidth="0.5"/>
          </svg>
        </div>

        {/* 헤드라인 */}
        <h1 style={{ fontFamily:"'Cormorant Garamond', serif", fontWeight:300, fontSize:24,
          textAlign:'center', lineHeight:1.35, marginBottom:8 }}>
          라벨을<br/><em style={{fontStyle:'italic', color:GOLD}}>읽고 있습니다</em>
        </h1>
        <p style={{ fontSize:11, color:MUTED, letterSpacing:'0.1em', textAlign:'center', marginBottom:40 }}>
          DB에서 정보를 불러오는 중
        </p>

        {/* 라이브 패널 */}
        <div style={{ width:'100%', maxWidth:320, border:`1px solid ${GOLD_LINE}`,
          background:'rgba(201,168,76,0.03)', padding:'17px 20px 19px' }}>
          {/* 라이브 배지 */}
          <div style={{ display:'flex', alignItems:'center', gap:7, marginBottom:14 }}>
            <div className="live-dot"/>
            <span style={{ fontSize:9, letterSpacing:'0.3em', color:GOLD, textTransform:'uppercase' }}>Scanning</span>
          </div>

          {/* 스텝 */}
          <div style={{ display:'flex', flexDirection:'column', gap:10, marginBottom:18 }}>
            {STEPS.map((s, i) => {
              const cls = i < loadStep ? 'step done' : i === loadStep ? 'step active' : 'step'
              return (
                <div key={i} className={cls}
                  style={{ display:'flex', alignItems:'flex-start', gap:11 }}>
                  <div style={{ width:16, flexShrink:0, marginTop:1, display:'flex', alignItems:'center', justifyContent:'center' }}>
                    {s.icon}
                  </div>
                  <div>
                    <span style={{ fontSize:11, letterSpacing:'0.05em', display:'block', marginBottom:1 }}>{s.name}</span>
                    <span style={{ fontSize:10, color:MUTED, letterSpacing:'0.03em', display:'block', lineHeight:1.45 }}>{s.detail}</span>
                  </div>
                </div>
              )
            })}
          </div>

          {/* 프로그레스 바 */}
          <div style={{ width:'100%', height:1, background:MUTED2, position:'relative', marginBottom:9 }}>
            <div style={{ position:'absolute', left:0, top:0, bottom:0,
              background:`linear-gradient(90deg, ${GOLD_DIM}, ${GOLD})`,
              width:`${PCT[loadStep]}%`, transition:'width 0.65s cubic-bezier(0.4,0,0.2,1)' }}/>
          </div>
          <div style={{ display:'flex', justifyContent:'space-between', fontSize:9,
            letterSpacing:'0.12em', color:MUTED }}>
            <span>{STATUS[loadStep]}</span>
            <span style={{ color:GOLD }}>{PCT[loadStep]}%</span>
          </div>
        </div>

        <canvas ref={canvasRef} style={{display:'none'}}/>
      </main>
    )
  }


  /* ══════════════════════════════════════════════
     RESULT
  ══════════════════════════════════════════════ */
  if (appState === 'result' && liquor) {
    const hasFm = liquor.fm && FM_KEYS.some(k => (liquor.fm?.[k] ?? 0) > 0)
    const metaParts = [
      liquor.abv   != null && `알코올 ${liquor.abv}%`,
      liquor.origin,
      liquor.producer,
    ].filter(Boolean)

    return (
      <main style={{ background:BG, color:TEXT, height:'100dvh', display:'flex', flexDirection:'column',
        fontFamily:"'Noto Sans KR', sans-serif", position:'relative' }}>
        <style>{GLOBAL_CSS}</style>

        {/* 헤더 */}
        <div style={{ padding:'50px 24px 8px', display:'flex', alignItems:'center',
          justifyContent:'space-between', flexShrink:0 }}>
          <button onClick={reset}
            style={{ background:'none', border:'none', cursor:'pointer', color:MUTED,
              display:'flex', alignItems:'center', gap:6, fontSize:10, letterSpacing:'0.12em', padding:0 }}>
            <svg viewBox="0 0 14 14" fill="none" style={{width:14,height:14}}>
              <path d="M9 2L4 7l5 5" stroke="currentColor" strokeWidth="0.9" strokeLinecap="round"/>
            </svg>
            다시 스캔
          </button>
          <span style={{ fontSize:10, color:MUTED, letterSpacing:'0.07em' }}>{STORE}</span>
        </div>

        {/* 스크롤 영역 */}
        <div className="result-scroll" style={{ flex:1, overflowY:'auto' }}>

          {/* 병 히어로 */}
          <div style={{ padding:'20px 24px 0', display:'flex', gap:20, alignItems:'flex-start' }}>
            <div style={{ flexShrink:0, width:52, display:'flex', justifyContent:'center', alignItems:'flex-start' }}>
              {liquor?.image_url && !failedImages.has(liquor.id) ? (
                <img
                  src={liquor.image_url}
                  alt={liquor.name}
                  style={{ maxHeight:120, maxWidth:52, objectFit:'contain', background:'transparent', display:'block' }}
                  onError={() => setFailedImages(prev => new Set(prev).add(liquor!.id))}
                />
              ) : (
                <svg width="52" height="110" viewBox="0 0 52 110" fill="none">
                  <path d="M18 36 C14 41 10 52 10 68 C10 90 14 103 18 106 L34 106 C38 103 42 90 42 68 C42 52 38 41 34 36Z"
                    stroke={GOLD} strokeWidth="0.9" fill="rgba(201,168,76,0.06)"/>
                  <rect x="20" y="14" width="12" height="24" rx="1.5"
                    stroke={GOLD} strokeWidth="0.9" fill="rgba(201,168,76,0.06)"/>
                  <rect x="22" y="6" width="8" height="10" rx="1"
                    stroke="rgba(201,168,76,0.5)" strokeWidth="0.7" fill="rgba(201,168,76,0.1)"/>
                  <line x1="13" y1="64" x2="39" y2="64" stroke="rgba(201,168,76,0.28)" strokeWidth="0.5"/>
                  <line x1="13" y1="73" x2="39" y2="73" stroke="rgba(201,168,76,0.16)" strokeWidth="0.5"/>
                  <line x1="13" y1="82" x2="39" y2="82" stroke="rgba(201,168,76,0.16)" strokeWidth="0.5"/>
                </svg>
              )}
            </div>
            <div style={{ flex:1, paddingTop:4 }}>
              {liquor.category && (
                <div style={{ fontSize:9, letterSpacing:'0.3em', color:GOLD,
                  textTransform:'uppercase', marginBottom:8 }}>{liquor.category}</div>
              )}
              <div style={{ fontFamily:"'Cormorant Garamond', serif", fontWeight:300,
                fontSize:26, lineHeight:1.2, marginBottom:2 }}>{liquor.name}</div>
              {liquor.name_en && (
                <div style={{ fontFamily:"'Cormorant Garamond', serif", fontStyle:'italic',
                  fontSize:13, color:'#888', marginBottom:4 }}>{liquor.name_en}</div>
              )}
              <div style={{ fontSize:10, color:MUTED, letterSpacing:'0.06em', lineHeight:1.7 }}>
                {metaParts.map((p, i) => <span key={i}>{p}{i < metaParts.length - 1 ? <br/> : null}</span>)}
              </div>
            </div>
          </div>

          {/* Flavor Matrix */}
          {hasFm && (
            <div style={{ padding:'20px 24px 0' }}>
              <div style={{ fontSize:9, letterSpacing:'0.28em', color:MUTED,
                textTransform:'uppercase', marginBottom:12 }}>Flavor Matrix · 10</div>
              <div style={{ display:'flex', flexDirection:'column', gap:9 }}>
                {FM_KEYS.map((k, i) => {
                  const val = liquor.fm?.[k] ?? 0
                  const pct = Math.min(Math.round(val * 20), 100)
                  return (
                    <div key={k} style={{ display:'flex', alignItems:'center', gap:10 }}>
                      <span style={{ fontSize:10, color:MUTED, width:44, textAlign:'right',
                        letterSpacing:'0.04em', flexShrink:0 }}>{FM_LABEL[k]}</span>
                      <div style={{ flex:1, height:2, background:MUTED2, position:'relative' }}>
                        <div className="bar-grow" style={{ position:'absolute', left:0, top:0, bottom:0,
                          background:`linear-gradient(90deg, ${GOLD_DIM}, ${GOLD})`,
                          width:`${pct}%`, animationDelay:`${i*0.06}s` }}/>
                      </div>
                      <span style={{ fontSize:10, color:GOLD, width:22,
                        fontVariantNumeric:'tabular-nums', textAlign:'right' }}>{pct}</span>
                    </div>
                  )
                })}
              </div>
            </div>
          )}

          {/* FM 기준 안내 아코디언 */}
          <div style={{ margin:'20px 24px 0', border:`1px solid ${GOLD_LINE}` }}>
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
                        {FM_LABEL[k]}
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
          {liquor.tasting_note && (
            <div style={{ margin:'20px 24px 0', borderLeft:`1px solid ${GOLD_LINE}`,
              padding:'11px 16px', background:CARD }}>
              <div style={{ fontSize:9, letterSpacing:'0.25em', color:GOLD,
                textTransform:'uppercase', marginBottom:7 }}>테이스팅 노트</div>
              <p style={{ fontFamily:"'Cormorant Garamond', serif", fontStyle:'italic',
                fontSize:14, lineHeight:1.6, color:TEXT }}>
                {liquor.tasting_note}
              </p>
            </div>
          )}

          {/* 비슷한 술 추천 */}
          {similar.length > 0 && (
            <div style={{ padding:'24px 24px 0' }}>
              <div style={{ fontSize:9, letterSpacing:'0.28em', color:MUTED,
                textTransform:'uppercase', marginBottom:12 }}>비슷한 술 추천</div>
              <div style={{ display:'flex', flexDirection:'column', gap:1 }}>
                {similar.map((item, i) => (
                  <div key={item.id}
                    style={{ display:'flex', alignItems:'center', gap:14, padding:'14px 0',
                      borderBottom:`1px solid ${MUTED2}`, cursor:'pointer' }}>
                    <div style={{ width:32, flexShrink:0, display:'flex', justifyContent:'center', alignItems:'center' }}>
                      {item.image_url && !failedImages.has(item.id) ? (
                        <img
                          src={item.image_url}
                          alt={item.name}
                          style={{ maxHeight:50, maxWidth:24, objectFit:'contain', background:'transparent', display:'block' }}
                          onError={() => setFailedImages(prev => new Set(prev).add(item.id))}
                        />
                      ) : (
                        <svg viewBox="0 0 24 50" fill="none" style={{width:24,height:50}}>
                          <path d="M7 16 C5 19 4 26 4 34 C4 44 6 48 8 49 L16 49 C18 48 20 44 20 34 C20 26 19 19 17 16Z"
                            stroke={GOLD} strokeWidth="0.7" fill="rgba(201,168,76,0.05)"/>
                          <rect x="9" y="5" width="6" height="12" rx="1"
                            stroke={GOLD} strokeWidth="0.7" fill="rgba(201,168,76,0.05)"/>
                          <rect x="10" y="2" width="4" height="4" rx="0.5"
                            stroke="rgba(201,168,76,0.4)" strokeWidth="0.6"/>
                        </svg>
                      )}
                    </div>
                    <div style={{ flex:1 }}>
                      <div style={{ fontFamily:"'Cormorant Garamond', serif", fontWeight:300,
                        fontSize:16, marginBottom:3, lineHeight:1.2 }}>{item.name}</div>
                      <div style={{ fontSize:10, color:MUTED, letterSpacing:'0.05em' }}>
                        {[item.category, item.abv != null && `${item.abv}%`, item.origin]
                          .filter(Boolean).join(' · ')}
                      </div>
                      {item.tasting_note && (
                        <div style={{ fontSize:9, color:GOLD, letterSpacing:'0.08em', marginTop:3,
                          display:'-webkit-box', WebkitLineClamp:1,
                          WebkitBoxOrient:'vertical' as const, overflow:'hidden' }}>
                          {item.tasting_note.slice(0, 40)}…
                        </div>
                      )}
                    </div>
                    <span style={{ color:MUTED, fontSize:14, flexShrink:0 }}>›</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 리뷰 섹션 */}
          <div style={{ padding:'28px 24px 0' }}>
            <div style={{ fontSize:9, letterSpacing:'0.28em', color:GOLD,
              textTransform:'uppercase', marginBottom:14 }}>술로 사용자 리뷰</div>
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

          {/* 하단 버튼 — 스크롤 영역 내 배치 */}
          <div style={{ padding:'24px 24px 48px', display:'flex', flexDirection:'column', gap:9 }}>
            <button onClick={() => router.push('/recommend')}
              style={{ width:'100%', padding:15, border:`1px solid ${GOLD}`,
                background:GOLD_DIM, color:GOLD,
                fontFamily:"'Noto Sans KR', sans-serif", fontSize:11, letterSpacing:'0.2em',
                cursor:'pointer', display:'flex', alignItems:'center', justifyContent:'center', gap:9,
                transition:'all 0.25s' }}>
              <svg viewBox="0 0 13 13" fill="none" style={{width:13,height:13}}>
                <circle cx="6.5" cy="6.5" r="5.5" stroke="currentColor" strokeWidth="0.8"/>
                <path d="M4 6.5l1.5 1.5 3.5-3" stroke="currentColor" strokeWidth="0.85" strokeLinecap="round"/>
              </svg>
              SULLO에게 부탁하기
            </button>
            <button onClick={reset}
              style={{ width:'100%', padding:13, border:`1px solid ${GOLD}44`,
                background:'transparent', color:GOLD,
                fontFamily:"'Noto Sans KR', sans-serif", fontSize:10, letterSpacing:'0.14em',
                cursor:'pointer', transition:'all 0.25s' }}>
              다시 스캔
            </button>
          </div>
        </div>

        <canvas ref={canvasRef} style={{display:'none'}}/>
      </main>
    )
  }


  /* ══════════════════════════════════════════════
     IDLE  (기본 스캔 화면)
  ══════════════════════════════════════════════ */
  return (
    <main style={{ background:BG, color:TEXT, height:'100dvh', display:'flex',
      flexDirection:'column', justifyContent:'space-between', overflow:'hidden',
      fontFamily:"'Noto Sans KR', sans-serif" }}>
      <style>{GLOBAL_CSS}</style>

      {/* 헤더 */}
      <div style={{ padding:'50px 24px 0', display:'flex', alignItems:'flex-end',
        justifyContent:'space-between', flexShrink:0 }}>
        <span style={{ fontFamily:"'Cormorant Garamond', serif", fontWeight:300, fontSize:11,
          letterSpacing:'0.44em', color:GOLD, textTransform:'uppercase' }}>
          SULLO &nbsp;·&nbsp; 술로
        </span>
        <span style={{ fontSize:10, color:MUTED, letterSpacing:'0.08em' }}>{STORE}</span>
      </div>

      {/* 타이틀 */}
      <div style={{ padding:'14px 24px 0', flexShrink:0 }}>
        <h1 style={{ fontFamily:"'Cormorant Garamond', serif", fontWeight:300, fontSize:26,
          lineHeight:1.28, marginBottom:6 }}>
          궁금한 술의<br/>
          <em style={{ fontStyle:'italic', color:GOLD, paddingRight:'6px' }}>병을 스캔</em><span style={{ fontStyle:'normal' }}>하세요</span>
        </h1>
        <p style={{ fontSize:11, color:MUTED, letterSpacing:'0.06em' }}>
          라벨을 프레임 안에 맞추면 자동으로 인식됩니다
        </p>
        {errMsg && (
          <p style={{ fontSize:11, color:'#c06060', marginTop:6, letterSpacing:'0.04em' }}>{errMsg}</p>
        )}
      </div>

      {/* 뷰파인더 */}
      <div style={{ flex:1, display:'flex', alignItems:'center', justifyContent:'center',
        padding:'12px 24px', position:'relative', minHeight:0 }}>
        <div style={{ width:'100%', maxWidth:280, height:'min(50vh, 320px)', position:'relative',
          background:'rgba(0,0,0,0.55)', border:`1px solid rgba(201,168,76,0.15)`, overflow:'hidden' }}>

          {/* 카메라 영상 */}
          <video ref={videoRef} autoPlay playsInline muted
            style={{ position:'absolute', inset:0, width:'100%', height:'100%', objectFit:'cover', display:'block' }}/>

          {/* 카메라 준비 중 오버레이 */}
          {!camReady && (
            <div style={{ position:'absolute', inset:0,
              background:'linear-gradient(160deg, rgba(30,25,15,0.9) 0%, rgba(10,8,4,0.95) 100%)',
              display:'flex', alignItems:'center', justifyContent:'center' }}>
              <p style={{ fontSize:11, color:MUTED, letterSpacing:'0.15em' }}>카메라 준비 중</p>
            </div>
          )}

          {/* 코너 브래킷 */}
          {([
            {top:12,    left:12,  borderWidth:'1.5px 0 0 1.5px'},
            {top:12,    right:12, borderWidth:'1.5px 1.5px 0 0'},
            {bottom:12, left:12,  borderWidth:'0 0 1.5px 1.5px'},
            {bottom:12, right:12, borderWidth:'0 1.5px 1.5px 0'},
          ] as React.CSSProperties[]).map((s, i) => (
            <span key={i} style={{ position:'absolute', width:22, height:22,
              borderColor:GOLD, borderStyle:'solid', ...s }}/>
          ))}

          {/* 스캔 빔 */}
          {camReady && <div className="scan-beam"/>}

          {/* 힌트 */}
          {camReady && (
            <div style={{ position:'absolute', bottom:16, left:0, right:0, textAlign:'center',
              fontSize:10, letterSpacing:'0.15em', color:'rgba(201,168,76,0.7)' }}>
              병 라벨을 프레임 안에
            </div>
          )}
        </div>
      </div>

      {/* 하단 버튼 */}
      <div style={{ padding:'0 24px 36px', display:'flex', flexDirection:'column',
        gap:10, flexShrink:0 }}>
        <button onClick={capture} disabled={!camReady}
          style={{ width:'100%', padding:16, background: camReady ? GOLD : `${GOLD}44`,
            color:BG, border:'none', fontFamily:"'Noto Sans KR', sans-serif",
            fontSize:12, letterSpacing:'0.2em', cursor: camReady ? 'pointer' : 'not-allowed',
            display:'flex', alignItems:'center', justifyContent:'center', gap:10,
            transition:'opacity 0.2s' }}>
          <svg viewBox="0 0 15 15" fill="none" style={{width:15,height:15}}>
            <circle cx="7.5" cy="7.5" r="6.5" stroke="currentColor" strokeWidth="1"/>
            <circle cx="7.5" cy="7.5" r="2.5" fill="currentColor"/>
          </svg>
          스캔하기
        </button>
        <div style={{ display:'flex', gap:10 }}>
          {([
            { label:'전체 탐색',         href:'/browse'    },
            { label:'SULLO에게 부탁하기', href:'/recommend' },
          ] as const).map(({ label, href }) => (
            <button key={href} onClick={() => router.push(href)}
              style={{ flex:1, padding:13, border:`1px solid ${GOLD_LINE}`,
                background:'transparent', color:MUTED,
                fontFamily:"'Noto Sans KR', sans-serif", fontSize:10, letterSpacing:'0.14em',
                cursor:'pointer', transition:'all 0.25s', whiteSpace:'nowrap',
                overflow:'hidden', textOverflow:'ellipsis' }}>
              {label}
            </button>
          ))}
        </div>
      </div>

      <canvas ref={canvasRef} style={{display:'none'}}/>
    </main>
  )
}
