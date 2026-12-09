import { memo, useId, type CSSProperties } from 'react'

interface WorldBackdropProps {
  accent?: string
  variant?: 'menu' | 'map' | 'panel'
  district?: string
}

export const WorldBackdrop = memo(function WorldBackdrop({
  accent = '#39FF88',
  variant = 'menu',
  district,
}: WorldBackdropProps) {
  const rawId = useId()
  const uid = rawId.replace(/:/g, '')
  const sky = `${uid}-sky`
  const haze = `${uid}-haze`
  const ground = `${uid}-ground`
  const ring = `${uid}-ring`

  return (
    <div className={`world-backdrop world-backdrop--${variant}`} style={{ '--accent': accent } as CSSProperties}>
      <svg viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice" aria-hidden="true" style={{ '--accent': accent } as CSSProperties}>
        <defs>
          <linearGradient id={sky} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#040b07" />
            <stop offset="55%" stopColor="#08150e" />
            <stop offset="100%" stopColor="#0c1d13" />
          </linearGradient>
          <radialGradient id={haze} cx="72%" cy="46%" r="48%">
            <stop offset="0%" stopColor={accent} stopOpacity="0.12" />
            <stop offset="45%" stopColor={accent} stopOpacity="0.035" />
            <stop offset="100%" stopColor={accent} stopOpacity="0" />
          </radialGradient>
          <linearGradient id={ground} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#0c1a12" />
            <stop offset="100%" stopColor="#050b07" />
          </linearGradient>
          <radialGradient id={ring} cx="50%" cy="50%" r="50%">
            <stop offset="60%" stopColor={accent} stopOpacity="0" />
            <stop offset="86%" stopColor={accent} stopOpacity="0.28" />
            <stop offset="100%" stopColor={accent} stopOpacity="0" />
          </radialGradient>
        </defs>

        <rect width="1600" height="900" fill={`url(#${sky})`} />
        <rect width="1600" height="900" fill={`url(#${haze})`} />

        <g opacity="0.75">
          <circle cx="1160" cy="285" r="148" fill={`url(#${ring})`} />
          <circle cx="1160" cy="285" r="96" fill="none" stroke={accent} strokeOpacity="0.16" strokeWidth="1.5" />
          <circle cx="1160" cy="285" r="76" fill="#09160f" stroke={accent} strokeOpacity="0.32" strokeWidth="1" />
          <path d="M1045 285h230" stroke={accent} strokeOpacity="0.12" />
          <path d="M1160 170v230" stroke={accent} strokeOpacity="0.1" />
        </g>

        <g fill="#06100a" opacity="0.9">
          <path d="M0 520 150 430 280 500 420 400 590 510 760 445 930 520 1110 420 1270 510 1450 450 1600 520V650H0Z" />
        </g>
        <g fill="#08150e" opacity="0.95">
          <path d="M0 590 170 540 330 580 520 505 690 585 880 535 1080 590 1280 525 1470 590 1600 550V700H0Z" />
        </g>

        <g opacity={district === 'core' ? '0.85' : '0.6'}>
          <path d="M160 585V470h52v-60h38v175M255 585V500h30v85M300 585V440h70v145M380 585V520h42v65" fill="#050c08" />
          <path d="M980 590V455h44v-85h22v220M1046 590V490h66v-40h30v140M1150 590V530h54v60M1230 590V450h34v-70h22v210" fill="#050c08" />
          <path d="M1330 590V495h82v95M1440 590V460h38v130" fill="#050c08" />
        </g>

        <g stroke={accent} strokeOpacity="0.12" fill="none">
          <path d="M160 470v-18M184 410v-12M212 470v-24M300 440v-16M340 440v-22M1002 455v-18M1090 490v-16M1260 450v-20M1360 495v-16" />
          <path d="M0 660h1600" strokeOpacity="0.08" />
          <path d="M0 720h1600" strokeOpacity="0.05" />
          <path d="M0 790h1600" strokeOpacity="0.04" />
        </g>

        <rect y="630" width="1600" height="270" fill={`url(#${ground})`} />
        <g stroke={accent} strokeOpacity="0.075">
          <path d="M-100 900 600 640M150 900 720 640M400 900 850 640M650 900 980 640M900 900 1110 640M1150 900 1240 640M1400 900 1370 640M1650 900 1500 640" />
          <path d="M0 700h1600M0 770h1600M0 850h1600" />
        </g>

        <g stroke="#0d2417" strokeWidth="5" opacity="0.9">
          <path d="M90 640 96 390M96 390l-28 10M96 390l30 8M96 390l-20 20M96 390l20 18M96 390v-30" />
          <path d="M96 410 270 455M96 410 30 460M270 455l-4 180" />
          <path d="M1510 650 1506 360M1506 360l-30 12M1506 360l28 10M1506 360l-22 20M1506 360l20 22" />
          <path d="M1506 385 1300 430M1506 385 1570 440" />
        </g>

        <g fill={accent} opacity="0.25">
          <rect x="1120" y="568" width="2" height="2" />
          <rect x="1190" y="598" width="2" height="2" />
          <rect x="870" y="550" width="2" height="2" />
          <rect x="420" y="585" width="2" height="2" />
          <rect x="1370" y="575" width="2" height="2" />
        </g>
      </svg>
      <div className="world-backdrop__dust" aria-hidden="true">
        <span /><span /><span /><span /><span /><span /><span /><span />
      </div>
      <div className="world-backdrop__vignette" aria-hidden="true" />
    </div>
  )
})
