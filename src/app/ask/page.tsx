export default function AskPage() {
  return (
    <main
      style={{
        background: '#0F0F0F',
        color: '#F2EDE6',
        height: '100dvh',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 16,
        fontFamily: "'Noto Sans KR', sans-serif",
      }}
    >
      <span
        style={{
          fontFamily: "'Cormorant Garamond', serif",
          fontSize: '13px',
          letterSpacing: '0.4em',
          color: '#C9A84C',
          opacity: 0.6,
          textTransform: 'uppercase',
        }}
      >
        SULLO에게 부탁하기
      </span>
      <p style={{ fontSize: '13px', opacity: 0.35, fontWeight: 300, letterSpacing: '0.05em' }}>
        준비 중입니다
      </p>
    </main>
  )
}
