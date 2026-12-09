import { memo, type CSSProperties } from 'react'
import type { ArcadeEnemyKind } from '../types'

/**
 * Words of War enemy art. The coding campaign keeps its own sprites; these are
 * deliberately smaller and read as an arcade roster at a glance.
 */
export const ArcadeEnemySprite = memo(function ArcadeEnemySprite({
  kind,
  accent = '#D8B45A',
}: {
  kind: ArcadeEnemyKind
  accent?: string
}) {
  const style = { '--accent': accent } as CSSProperties
  const className = `sprite sprite--enemy sprite--arcade sprite--arcade-${kind}`

  if (kind === 'runner') {
    return (
      <svg className={className} style={style} viewBox="0 0 110 120" aria-hidden="true">
        <ellipse cx="55" cy="113" rx="25" ry="3.5" fill="#020604" opacity="0.7" />
        <path d="M63 110 58 76h18l7 34Z" fill="#050c08" />
        <path d="M44 76c-8 6-15 15-21 26l9 7c8-9 15-16 22-20Z" fill="#07110b" />
        <path d="M70 78c9 5 16 13 23 23l-8 8c-9-9-17-15-24-19Z" fill="#07110b" />
        <path d="M48 52c3-17 11-27 21-27 11 0 19 11 21 29l-4 26-31 2Z" fill="#0a1710" stroke="#355244" strokeWidth="1.4" />
        <path d="M53 40c2-12 7-19 15-19 8 0 14 8 16 20l-4 8-25 1Z" fill="#050c08" />
        <path d="M55 38h24l-2 6H57Z" fill={accent} opacity="0.85" />
        <path d="M49 60 28 68l2 7 20-4Z" fill="#07110b" />
        <path d="M84 58l20 6-2 7-20-4Z" fill="#07110b" />
        <path d="M62 86 53 111M76 84l9 27" stroke="#06100a" strokeWidth="7" strokeLinecap="round" />
        <path d="M46 66h5M79 65h5" stroke={accent} strokeWidth="2" />
        <path d="M18 54h20M12 64h18M16 74h14" stroke={accent} strokeOpacity="0.3" strokeWidth="2" strokeLinecap="round" />
      </svg>
    )
  }

  if (kind === 'tank') {
    return (
      <svg className={className} style={style} viewBox="0 0 150 120" aria-hidden="true">
        <ellipse cx="75" cy="113" rx="46" ry="5" fill="#020604" opacity="0.8" />
        <path d="M42 110 50 70h50l12 40Z" fill="#050c08" />
        <path d="M30 58c7-22 22-34 45-34 24 0 40 13 46 35l-8 38-73 5Z" fill="#0a1710" stroke="#3d5745" strokeWidth="2" />
        <path d="M45 46c5-16 16-25 30-25 15 0 26 9 31 26l-7 16-47 1Z" fill="#050c08" />
        <path d="M48 42h54l-4 10H52Z" fill="#09160f" />
        <path d="M55 46h40" stroke={accent} strokeWidth="4" strokeOpacity="0.85" />
        <path d="M56 64c13 5 26 5 39 0" stroke="#2f6f48" strokeWidth="2.5" />
        <path d="M28 66 8 82l7 13 23-10Z" fill="#07110b" stroke="#2b4432" strokeWidth="1.5" />
        <path d="M122 64l20 14-6 13-24-10Z" fill="#07110b" stroke="#2b4432" strokeWidth="1.5" />
        <path d="M40 82h70l-7 24H47Z" fill={accent} opacity="0.07" />
        <path d="M44 90h62M42 100h66" stroke={accent} strokeOpacity="0.2" />
        <path d="M52 92 44 112M100 92l8 20" stroke="#06100a" strokeWidth="10" strokeLinecap="round" />
        <path d="M32 112h22M100 112h22" stroke="#050c08" strokeWidth="6" />
        <circle cx="75" cy="82" r="7" fill="none" stroke={accent} strokeOpacity="0.45" />
        <path d="M75 75v14M68 82h14" stroke={accent} strokeOpacity="0.3" />
      </svg>
    )
  }

  if (kind === 'elite') {
    return (
      <svg className={className} style={style} viewBox="0 0 120 150" aria-hidden="true">
        <ellipse cx="60" cy="143" rx="30" ry="4" fill="#020604" opacity="0.8" />
        <path d="M43 140 49 96h25l8 44Z" fill="#050c08" />
        <path d="M35 74c5-26 15-42 27-42 13 0 24 17 28 43l-7 34-42 3Z" fill="#0a1710" stroke="#4a3f5d" strokeWidth="1.6" />
        <path d="M45 55c2-17 8-27 17-27 10 0 17 10 19 28l-6 13-25 1Z" fill="#050c08" />
        <path d="M48 51h25l-3 7H51Z" fill={accent} opacity="0.8" />
        <path d="M35 62c-7 8-11 20-12 32l9 5c3-12 7-21 13-28Z" fill="#07110b" />
        <path d="M88 60c7 8 11 20 13 32l-9 6c-3-13-8-22-14-29Z" fill="#07110b" />
        <path d="M42 84h38M40 96h42M44 108h34" stroke={accent} strokeOpacity="0.16" />
        <path d="M53 76h15l-2 24H55Z" fill={accent} opacity="0.08" />
        <path d="M48 90 40 142M74 88l8 54" stroke="#06100a" strokeWidth="8" strokeLinecap="round" />
        <path d="M50 60 43 44l8 4 6-12 5 13 5-13 6 12 8-4-7 16Z" fill={accent} opacity="0.3" stroke={accent} strokeOpacity="0.5" />
        <path d="M53 66h6M68 66h6" stroke={accent} strokeWidth="2.4" />
        <circle cx="60" cy="96" r="4" fill={accent} opacity="0.55" />
      </svg>
    )
  }

  if (kind === 'swarm') {
    return (
      <svg className={className} style={style} viewBox="0 0 120 110" aria-hidden="true">
        <ellipse cx="60" cy="102" rx="30" ry="4" fill="#020604" opacity="0.75" />
        <path d="M42 96 47 62h26l9 34Z" fill="#06100a" />
        <path d="M38 58c4-18 12-28 22-28 11 0 20 10 24 28l-5 22-36 3Z" fill="#0a1710" stroke="#2c4c33" strokeWidth="1.2" />
        <path d="M44 55c3-12 9-19 16-19 8 0 14 7 17 19l-5 8-23 1Z" fill="#050c08" />
        <path d="M47 52h27l-2 6H49Z" fill={accent} opacity="0.75" />
        <path d="M36 66 16 74l3 7 19-4Z" fill="#07110b" />
        <path d="M84 66l20 8-3 7-19-4Z" fill="#07110b" />
        <path d="M50 84 44 101M72 84l6 17" stroke="#06100a" strokeWidth="6" strokeLinecap="round" />
        <path d="M39 61h6M76 61h6" stroke={accent} strokeOpacity="0.6" strokeWidth="2" />
        <path d="M60 20v-9M48 22l-4-7M72 22l4-7" stroke={accent} strokeOpacity="0.35" />
      </svg>
    )
  }

  return (
    <svg className={className} style={style} viewBox="0 0 120 125" aria-hidden="true">
      <ellipse cx="60" cy="118" rx="31" ry="4" fill="#020604" opacity="0.75" />
      <path d="M44 116 49 78h25l9 38Z" fill="#050c08" />
      <path d="M40 68c5-21 14-33 23-33 11 0 20 13 24 35l-5 25-37 2Z" fill="#0a1710" stroke="#355244" strokeWidth="1.4" />
      <path d="M47 55c2-14 7-22 16-22 9 0 15 8 17 23l-5 11-23 1Z" fill="#050c08" />
      <path d="M49 51h24l-2 7H51Z" fill={accent} opacity="0.8" />
      <path d="M52 66c6 3 12 3 18 0" stroke="#2f6f48" strokeWidth="2" />
      <path d="M38 74 20 84l3 8 19-6Z" fill="#07110b" />
      <path d="M86 72l18 10-3 8-19-6Z" fill="#07110b" />
      <path d="M51 92 45 117M73 90l6 27" stroke="#06100a" strokeWidth="7" strokeLinecap="round" />
      <path d="M46 60h5M76 59h5" stroke={accent} strokeWidth="2" />
      <path d="M60 34v-9" stroke={accent} strokeOpacity="0.4" />
    </svg>
  )
})

export const ArcadeBossSprite = memo(function ArcadeBossSprite({
  variant,
  accent = '#D8B45A',
}: {
  variant: string
  accent?: string
}) {
  const style = { '--accent': accent } as CSSProperties

  if (variant === 'butcher') {
    return (
      <svg className="sprite sprite--boss sprite--boss-butcher" style={style} viewBox="0 0 280 330" aria-hidden="true">
        <ellipse cx="140" cy="316" rx="104" ry="11" fill="#020604" opacity="0.85" />
        <path d="M82 306 90 188h101l24 118Z" fill="#050c08" />
        <path d="M58 132c16-38 45-60 82-60 39 0 70 24 83 63l-17 94-66 22-58-30Z" fill="#07110b" stroke="#3a5a43" strokeWidth="2.5" />
        <path d="M84 92c10-30 31-47 57-47 27 0 47 16 55 45l-22 21H105Z" fill="#050c08" stroke={accent} strokeOpacity="0.25" />
        <path d="M99 88h83l-6 17H105Z" fill="#09160f" />
        <path d="M109 93h54" stroke={accent} strokeWidth="4" strokeOpacity="0.85" />
        <path d="M110 113c17 7 36 7 53 0" stroke="#2f6f48" strokeWidth="3" />
        <path d="M62 156 12 190l16 25 52-27Z" fill="#07110b" stroke="#29462f" strokeWidth="2" />
        <path d="M214 150l48 34-16 24-49-30Z" fill="#07110b" stroke="#29462f" strokeWidth="2" />
        <path d="M252 184l22 6-4 14-24-6Z" fill="#10251a" stroke={accent} strokeOpacity="0.5" />
        <path d="M78 214h115M72 240h127M82 266h109" stroke={accent} strokeOpacity="0.15" />
        <path d="M96 192h78l-9 58H105Z" fill={accent} opacity="0.07" />
        <path d="M91 206 70 310M186 203l25 107" stroke="#06100a" strokeWidth="19" strokeLinecap="round" />
        <path d="M54 313h31M190 313h31" stroke="#050c08" strokeWidth="10" />
        <path d="M40 58h26M214 52h26M140 16v18" stroke={accent} strokeOpacity="0.22" />
        <text x="140" y="238" textAnchor="middle" fill={accent} fillOpacity="0.16" fontSize="30" fontFamily="monospace">X</text>
      </svg>
    )
  }

  if (variant === 'static') {
    return (
      <svg className="sprite sprite--boss sprite--boss-static" style={style} viewBox="0 0 280 330" aria-hidden="true">
        <ellipse cx="140" cy="318" rx="88" ry="10" fill="#020604" opacity="0.8" />
        <path d="M96 308 102 214h76l20 94Z" fill="#050c08" />
        <path d="M72 168c8-40 33-66 68-66 36 0 62 27 70 67l-12 58-58 16-55-19Z" fill="#07110b" stroke="#33505a" strokeWidth="2" />
        <path d="M88 122c8-27 27-44 52-44 26 0 45 16 53 43l-18 17H106Z" fill="#050c08" />
        <rect x="96" y="94" width="88" height="52" rx="4" fill="#09160f" stroke={accent} strokeOpacity="0.4" strokeWidth="1.5" />
        <path d="M110 112h22M144 112h22M110 126h56" stroke={accent} strokeWidth="4" strokeOpacity="0.8" />
        <path d="M140 60V28M118 58 104 34M162 58l14-24" stroke={accent} strokeOpacity="0.45" strokeWidth="2" />
        <circle cx="140" cy="24" r="4" fill={accent} opacity="0.7" />
        <path d="M70 190 30 222l14 18 37-24Z" fill="#07110b" stroke="#2f4549" />
        <path d="M210 186l38 30-13 19-39-26Z" fill="#07110b" stroke="#2f4549" />
        <path d="M86 232h108M80 254h120M90 276h100" stroke={accent} strokeOpacity="0.12" />
        <circle cx="140" cy="210" r="40" fill="none" stroke={accent} strokeOpacity="0.18" />
        <circle cx="140" cy="210" r="25" fill="none" stroke={accent} strokeOpacity="0.26" />
        <path d="M140 170v80M100 210h80" stroke={accent} strokeOpacity="0.1" />
        <path d="M100 230 80 314M180 228l22 86" stroke="#06100a" strokeWidth="16" strokeLinecap="round" />
        <path d="M66 317h26M190 317h26" stroke="#050c08" strokeWidth="9" />
      </svg>
    )
  }

  if (variant === 'warlord') {
    return (
      <svg className="sprite sprite--boss sprite--boss-warlord" style={style} viewBox="0 0 290 340" aria-hidden="true">
        <ellipse cx="145" cy="326" rx="108" ry="12" fill="#020604" opacity="0.85" />
        <path d="M80 318 88 196h114l26 122Z" fill="#050c08" />
        <path d="M54 132c16-38 47-60 88-60 42 0 73 23 89 62l-18 96-70 24-63-32Z" fill="#07110b" stroke="#4a4f5d" strokeWidth="2.5" />
        <path d="M82 96c10-32 33-50 60-50 28 0 50 17 58 49l-24 22H106Z" fill="#050c08" stroke={accent} strokeOpacity="0.3" />
        <path d="M102 80h86l-4 16h-78Z" fill="#09160f" />
        <path d="M110 86h70" stroke={accent} strokeWidth="5" strokeOpacity="0.9" />
        <path d="M104 110c26 10 55 10 82 0" stroke="#2f6f48" strokeWidth="3" />
        <path d="M60 158 8 196l18 28 56-32Z" fill="#07110b" stroke="#363b49" strokeWidth="2" />
        <path d="M226 154l52 36-18 28-52-32Z" fill="#07110b" stroke="#363b49" strokeWidth="2" />
        <path d="M266 188l24 6-4 15-26-6Z" fill="#10251a" stroke={accent} strokeOpacity="0.55" />
        <path d="M76 220h134M68 248h150M80 276h126" stroke={accent} strokeOpacity="0.14" />
        <path d="M106 196h74l-10 66H116Z" fill={accent} opacity="0.08" />
        <circle cx="145" cy="230" r="20" fill="none" stroke={accent} strokeOpacity="0.4" />
        <circle cx="145" cy="230" r="6" fill={accent} opacity="0.6" />
        <path d="M92 212 70 322M198 208l24 114" stroke="#06100a" strokeWidth="20" strokeLinecap="round" />
        <path d="M54 325h32M200 325h32" stroke="#050c08" strokeWidth="10" />
        <path d="M40 54h30M220 48h30M145 14v20" stroke={accent} strokeOpacity="0.22" />
        <path d="M252 92v96" stroke={accent} strokeOpacity="0.3" strokeWidth="3" />
        <path d="M240 92h24l-6 18h-12Z" fill={accent} opacity="0.25" />
      </svg>
    )
  }

  return (
    <svg className="sprite sprite--boss sprite--boss-hollow" style={style} viewBox="0 0 270 350" aria-hidden="true">
      <ellipse cx="135" cy="336" rx="94" ry="11" fill="#020604" opacity="0.85" />
      <path d="M86 330 94 206h80l22 124Z" fill="#050c08" />
      <path d="M62 156c10-40 36-66 73-66 38 0 65 27 75 68l-14 70-61 18-58-22Z" fill="#07110b" stroke="#4a3f5d" strokeWidth="2" />
      <path d="M86 112c8-30 28-48 52-48 25 0 44 17 52 47l-20 20H104Z" fill="#050c08" />
      <path d="M96 100h78l-4 14H100Z" fill="#09160f" />
      <path d="M104 104h62" stroke={accent} strokeWidth="4" strokeOpacity="0.85" />
      <path d="M110 124c16 6 33 6 49 0" stroke="#3a2f4d" strokeWidth="3" />
      <path d="M100 84 90 52l14 8 12-20 10 22 9-22 11 20 14-8-10 32Z" fill={accent} opacity="0.28" stroke={accent} strokeOpacity="0.5" />
      <path d="M60 180 20 230l16 20 38-38Z" fill="#07110b" stroke="#3a3350" />
      <path d="M210 176l40 48-16 20-38-38Z" fill="#07110b" stroke="#3a3350" />
      <path d="M82 236h106M76 260h118M88 284h96" stroke={accent} strokeOpacity="0.13" />
      <path d="M135 156v122" stroke={accent} strokeOpacity="0.18" />
      <path d="M112 194h46l-8 42h-30Z" fill={accent} opacity="0.07" />
      <path d="M98 226 76 334M174 222l24 112" stroke="#06100a" strokeWidth="17" strokeLinecap="round" />
      <path d="M62 337h28M184 337h28" stroke="#050c08" strokeWidth="9" />
      <circle cx="135" cy="218" r="5" fill={accent} opacity="0.55" />
      <path d="M38 62h26M208 56h26M135 10v20" stroke={accent} strokeOpacity="0.2" />
    </svg>
  )
})
