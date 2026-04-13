import type { Metadata } from 'next'
import './globals.css'

export const metadata: Metadata = {
  title: 'SULLO · 술로',
  description: '술의 라벨을 스캔해 정보를 확인하세요',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko">
      <body
        style={{
          background: '#0F0F0F',
          minHeight: '100dvh',
          display: 'flex',
          justifyContent: 'center',
        }}
      >
        {/* 390px 모바일 컨테이너 */}
        <div
          style={{
            width: '100%',
            maxWidth: '390px',
            display: 'flex',
            flexDirection: 'column',
            minHeight: '100dvh',
            position: 'relative',
            overflow: 'hidden',
          }}
        >
          {children}
        </div>
      </body>
    </html>
  )
}
