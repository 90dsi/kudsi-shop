import { memo, type CSSProperties } from 'react'
import type { EnemyKind } from '../types'

export const PlayerSprite = memo(function PlayerSprite() {
  return (
    <svg className="sprite sprite--player" viewBox="0 0 170 230" aria-hidden="true">
      <ellipse cx="82" cy="218" rx="56" ry="8" fill="#020604" opacity="0.8" />
      <path d="M55 210 61 160h42l9 50Z" fill="#050d08" />
      <path d="M72 160h30l9 44H65Z" fill="#0a1710" />
      <path d="M48 96c10-17 27-26 47-26 26 0 43 14 49 36l-10 64c-17 10-35 14-57 11l-25-8-12-44Z" fill="#07110b" stroke="#183a25" strokeWidth="1.5" />
      <path d="M70 76c1-17 12-28 27-28 16 0 27 11 27 28 0 12-10 21-26 21-17 0-28-9-28-21Z" fill="#09160f" />
      <path d="M58 63c5-16 18-26 38-26 19 0 32 8 39 25l-14 9H71Z" fill="#050c08" stroke="#1b5635" strokeWidth="1" />
      <path d="M63 62h76" stroke="#39FF88" strokeOpacity="0.6" strokeWidth="2" />
      <path d="M83 80c9-4 20-4 29 0l-3 7c-7-3-16-3-23 0Z" fill="#39FF88" opacity="0.8" />
      <path d="M91 96c6 3 12 3 18 0" stroke="#2f6f48" strokeWidth="1.5" />
      <path d="M59 108 37 139l10 14 28-20Z" fill="#07110b" stroke="#183a25" strokeWidth="1.5" />
      <path d="M117 105l25 24-8 11-31-16Z" fill="#07110b" stroke="#183a25" strokeWidth="1.5" />
      <path d="M136 126l18 5-2 9-21-2Z" fill="#10251a" stroke="#39FF88" strokeOpacity="0.35" />
      <path d="M57 128c15 5 32 5 51-1" stroke="#1b5635" strokeWidth="1" />
      <path d="M67 171h42M63 190h49" stroke="#1b5635" strokeOpacity="0.55" />
      <path d="M48 144c-7 17-9 37-7 55" stroke="#10251a" strokeWidth="7" strokeLinecap="round" />
      <path d="M55 145 32 172l-5 29 7 1 9-24 23-24Z" fill="#050d08" />
      <path d="M119 143c11 14 16 30 18 47" stroke="#0a1710" strokeWidth="7" strokeLinecap="round" />
      <path d="M72 177 68 211M98 177l4 34" stroke="#0a1710" strokeWidth="8" />
      <path d="M64 213h16M95 213h16" stroke="#050c08" strokeWidth="5" />
    </svg>
  )
})

export const EnemySprite = memo(function EnemySprite({ kind, accent = '#39FF88' }: { kind: EnemyKind; accent?: string }) {
  const style = { '--accent': accent } as CSSProperties
  if (kind === 'runner') {
    return (
      <svg className="sprite sprite--enemy sprite--runner" style={style} viewBox="0 0 130 180" aria-hidden="true">
        <ellipse cx="64" cy="171" rx="41" ry="5" fill="#020604" opacity="0.8" />
        <path d="M47 163 43 118l39-5 13 50Z" fill="#06100a" />
        <path d="M50 74c9-12 22-17 38-14l17 16-8 38-39 7-19-18Z" fill="#08140d" stroke="#2c4c33" strokeWidth="1.2" />
        <path d="M66 48c1-12 10-20 22-20 13 0 21 9 21 21 0 9-8 16-21 16-14 0-22-7-22-17Z" fill="#09160f" />
        <path d="M58 49c5-15 16-23 33-23 17 0 28 8 32 21l-15 6-39 1Z" fill="#050c08" />
        <path d="M82 49h23l-1 5H83Z" fill={accent} opacity="0.75" />
        <path d="M98 68 121 84l-6 7-20-10Z" fill="#07110b" />
        <path d="M119 84l17 3-1 6-17-2Z" fill="#10251a" stroke={accent} strokeOpacity="0.5" />
        <path d="M51 89 18 103l4 8 29-7Z" fill="#07110b" stroke="#25452d" />
        <path d="M18 103 6 97l-2 5 12 8Z" fill="#0b1a11" />
        <path d="M46 119 23 144M57 120l-1 43M82 117l12 47" stroke="#06100a" strokeWidth="8" strokeLinecap="round" />
        <path d="M18 147h13M54 168h13M90 169h13" stroke="#050c08" strokeWidth="5" />
        <path d="M56 78c14 4 25 3 37-2" stroke={accent} strokeOpacity="0.25" />
        <path d="M42 100c-12 3-18 7-26 12M38 108c-9 2-15 6-20 12" stroke={accent} strokeOpacity="0.2" strokeWidth="2" />
      </svg>
    )
  }
  if (kind === 'armored') {
    return (
      <svg className="sprite sprite--enemy sprite--armored" style={style} viewBox="0 0 150 200" aria-hidden="true">
        <ellipse cx="74" cy="190" rx="55" ry="6" fill="#020604" opacity="0.8" />
        <path d="M44 183 49 122h54l12 61Z" fill="#06100a" />
        <path d="M34 81 46 57h66l15 28-7 55-48 10-32-15Z" fill="#0a1710" stroke="#31503a" strokeWidth="2" />
        <path d="M40 81h78l-8 17H48Z" fill="#10251a" stroke={accent} strokeOpacity="0.35" />
        <path d="M53 58c4-18 15-28 33-28 17 0 29 10 33 28Z" fill="#07110b" stroke="#2b4b34" strokeWidth="1.5" />
        <path d="M59 63h40l-3 11H62Z" fill="#050c08" />
        <path d="M66 68h26" stroke={accent} strokeWidth="3" strokeOpacity="0.8" />
        <path d="M49 92 21 115l8 14 27-12Z" fill="#07110b" stroke="#29462f" />
        <path d="M112 90l24 25-9 12-28-20Z" fill="#07110b" stroke="#29462f" />
        <path d="M28 117 8 125l4 8 20-6Z" fill="#10251a" />
        <path d="M52 130h51M48 146h58M51 162h52" stroke="#1b5635" strokeOpacity="0.55" />
        <path d="M58 122h38v9H58Z" fill={accent} opacity="0.14" />
        <path d="M49 136 35 184M102 135l14 49" stroke="#06100a" strokeWidth="11" strokeLinecap="round" />
        <path d="M28 187h20M109 187h20" stroke="#050c08" strokeWidth="6" />
        <path d="M47 105h16M101 105h16" stroke="#0b1a11" strokeWidth="5" />
        <circle cx="75" cy="88" r="3" fill={accent} opacity="0.5" />
      </svg>
    )
  }
  if (kind === 'hacker') {
    return (
      <svg className="sprite sprite--enemy sprite--hacker" style={style} viewBox="0 0 140 190" aria-hidden="true">
        <ellipse cx="68" cy="181" rx="45" ry="6" fill="#020604" opacity="0.8" />
        <path d="M47 175 48 116l39-3 14 62Z" fill="#06100a" />
        <path d="M43 74c7-16 18-24 32-24 16 0 29 10 35 27l-9 49-35 8-25-17Z" fill="#07110b" stroke="#274631" strokeWidth="1.2" />
        <path d="M48 63c8-17 18-25 34-25 15 0 26 7 34 22l-20 8-31 2Z" fill="#050c08" />
        <path d="M45 66c-4 16-4 29 0 42l-8 6-7-43 8-17Z" fill="#050c08" />
        <path d="M57 58c7-11 17-16 29-16 11 0 20 5 26 14l-9 14H66Z" fill="#09160f" />
        <path d="M63 68h34l-2 9H65Z" fill={accent} opacity="0.2" />
        <path d="M66 71h28" stroke={accent} strokeWidth="2.5" strokeOpacity="0.9" />
        <path d="M58 88 37 101l4 8 22-7Z" fill="#07110b" />
        <path d="M96 87l17 14-5 6-18-11Z" fill="#07110b" />
        <path d="M98 104h19v22H99Z" fill="#0a1710" stroke="#31503a" />
        <path d="M102 109h11M102 114h7M102 119h10" stroke={accent} strokeOpacity="0.6" strokeWidth="1" />
        <path d="M54 125 40 175M82 123l14 52" stroke="#06100a" strokeWidth="8" strokeLinecap="round" />
        <path d="M34 177h15M90 177h15" stroke="#050c08" strokeWidth="5" />
        <path d="M107 111c13 4 18 12 18 24" stroke={accent} strokeOpacity="0.2" fill="none" />
        <path d="M51 50v-9M68 46V35M86 48v-7" stroke={accent} strokeOpacity="0.35" />
      </svg>
    )
  }
  if (kind === 'elite') {
    return (
      <svg className="sprite sprite--enemy sprite--elite" style={style} viewBox="0 0 160 220" aria-hidden="true">
        <ellipse cx="80" cy="210" rx="57" ry="7" fill="#020604" opacity="0.8" />
        <path d="M47 201 50 119l58-3 13 85Z" fill="#06100a" />
        <path d="M41 79c8-20 23-31 43-31 22 0 37 11 44 32l-10 58-42 10-31-20Z" fill="#07110b" stroke="#35513c" strokeWidth="1.6" />
        <path d="M58 55c5-15 15-23 29-23 14 0 24 8 29 23l-8 14H66Z" fill="#09160f" />
        <path d="M55 53c7-18 20-28 38-28 17 0 30 8 37 26l-17 9H72Z" fill="#050c08" stroke={accent} strokeOpacity="0.35" />
        <path d="M66 57h47l-2 6H68Z" fill={accent} opacity="0.65" />
        <path d="M70 72h31" stroke={accent} strokeOpacity="0.35" />
        <path d="M42 99 14 124l10 16 27-17Z" fill="#07110b" stroke="#29462f" />
        <path d="M120 96l28 20-8 14-29-17Z" fill="#07110b" stroke="#29462f" />
        <path d="M134 112l22 4-2 8-22-3Z" fill="#10251a" stroke={accent} strokeOpacity="0.5" />
        <path d="M49 128h59M46 144h66M51 160h54" stroke={accent} strokeOpacity="0.18" />
        <path d="M76 90 67 125h27L84 90Z" fill={accent} opacity="0.1" />
        <path d="M52 134 38 202M108 132l17 70" stroke="#06100a" strokeWidth="10" strokeLinecap="round" />
        <path d="M30 205h18M114 205h18" stroke="#050c08" strokeWidth="6" />
        <path d="M62 165h39l-4 23H66Z" fill="#0a1710" stroke={accent} strokeOpacity="0.2" />
        <circle cx="80" cy="57" r="2.5" fill={accent} opacity="0.8" />
      </svg>
    )
  }
  return (
    <svg className="sprite sprite--enemy sprite--grunt" style={style} viewBox="0 0 130 175" aria-hidden="true">
      <ellipse cx="65" cy="166" rx="40" ry="5" fill="#020604" opacity="0.8" />
      <path d="M48 160 50 111l31-3 12 52Z" fill="#06100a" />
      <path d="M45 77c8-13 19-20 32-20 15 0 27 8 33 22l-7 38-30 7-23-15Z" fill="#08140d" stroke="#2c4c33" strokeWidth="1.2" />
      <path d="M55 52c2-13 11-21 24-21 14 0 23 9 23 22 0 9-9 15-23 15-15 0-24-6-24-16Z" fill="#09160f" />
      <path d="M54 46c7-12 17-18 30-18 14 0 23 6 29 18l-12 7H64Z" fill="#050c08" />
      <path d="M68 47h31l-1 5H69Z" fill={accent} opacity="0.55" />
      <path d="M52 88 32 107l6 8 21-11Z" fill="#07110b" />
      <path d="M97 84l19 13-5 7-20-10Z" fill="#07110b" />
      <path d="M112 96l14 1-1 6-15-1Z" fill="#10251a" stroke={accent} strokeOpacity="0.45" />
      <path d="M50 119 39 164M82 117l10 47" stroke="#06100a" strokeWidth="8" strokeLinecap="round" />
      <path d="M32 166h15M86 166h15" stroke="#050c08" strokeWidth="5" />
      <path d="M54 98c12 4 23 4 35 0" stroke="#1b5635" strokeOpacity="0.5" />
      <path d="M76 105h12v9H76Z" fill={accent} opacity="0.13" />
      <path d="M52 80h13" stroke="#1b5635" strokeWidth="2" />
      <path d="M72 70h19" stroke={accent} strokeOpacity="0.25" />
    </svg>
  )
})

export const BossSprite = memo(function BossSprite({ variant, accent = '#FF6B6B' }: { variant: string; accent?: string }) {
  const style = { '--accent': accent } as CSSProperties
  if (variant === 'typo') {
    return (
      <svg className="sprite sprite--boss sprite--boss-typo" style={style} viewBox="0 0 260 320" aria-hidden="true">
        <ellipse cx="128" cy="305" rx="95" ry="11" fill="#020604" opacity="0.85" />
        <path d="M75 296 82 190h91l22 106Z" fill="#050c08" />
        <path d="M60 137c13-34 39-54 70-54 34 0 62 22 75 58l-17 88-60 19-49-28Z" fill="#07110b" stroke="#3a5a43" strokeWidth="2" />
        <path d="M84 104c8-32 29-51 56-51 28 0 48 17 55 48l-19 18H101Z" fill="#050c08" stroke={accent} strokeOpacity="0.25" />
        <path d="M91 92h86l-5 18H96Z" fill="#09160f" />
        <path d="M103 97h50" stroke={accent} strokeWidth="4" strokeOpacity="0.85" />
        <path d="M65 162 17 198l14 22 50-25Z" fill="#07110b" stroke="#29462f" />
        <path d="M196 158l43 26-13 23-45-24Z" fill="#07110b" stroke="#29462f" />
        <path d="M225 181l26 4-2 11-27-3Z" fill="#10251a" stroke={accent} strokeOpacity="0.55" />
        <path d="M78 218h98M72 240h110M82 262h91" stroke={accent} strokeOpacity="0.18" />
        <path d="M96 195h61l-9 52H102Z" fill={accent} opacity="0.08" />
        <path d="M84 202 63 304M172 199l24 105" stroke="#06100a" strokeWidth="17" strokeLinecap="round" />
        <path d="M51 307h29M184 307h29" stroke="#050c08" strokeWidth="9" />
        <path d="M37 76h27M198 70h25M118 23h26" stroke={accent} strokeOpacity="0.2" />
        <text x="129" y="235" textAnchor="middle" fill={accent} fillOpacity="0.18" fontSize="28" fontFamily="monospace">;</text>
      </svg>
    )
  }
  if (variant === 'null-prophet') {
    return (
      <svg className="sprite sprite--boss sprite--boss-prophet" style={style} viewBox="0 0 270 330" aria-hidden="true">
        <ellipse cx="134" cy="316" rx="101" ry="11" fill="#020604" opacity="0.85" />
        <path d="M78 307 84 190h100l22 117Z" fill="#050c08" />
        <path d="M61 142c12-36 40-59 73-59 36 0 64 24 75 61l-18 85-61 18-55-28Z" fill="#07110b" stroke="#3b4f58" strokeWidth="2" />
        <path d="M80 105c8-37 31-58 58-58 29 0 52 21 59 57l-24 22H103Z" fill="#050c08" />
        <path d="M92 91c10-23 27-36 48-36 22 0 39 12 48 36l-10 15H102Z" fill="#09160f" />
        <path d="M101 94h62l-4 8h-54Z" fill={accent} opacity="0.18" />
        <path d="M108 98h48" stroke={accent} strokeWidth="3" strokeOpacity="0.8" />
        <path d="M61 171 22 222l17 18 36-37Z" fill="#07110b" stroke="#2f4549" />
        <path d="M207 166l36 41-16 18-34-36Z" fill="#07110b" stroke="#2f4549" />
        <circle cx="135" cy="184" r="35" fill="none" stroke={accent} strokeOpacity="0.25" />
        <circle cx="135" cy="184" r="21" fill="none" stroke={accent} strokeOpacity="0.18" />
        <path d="M135 145v78M96 184h78" stroke={accent} strokeOpacity="0.12" />
        <path d="M86 220h98M80 244h111M90 268h92" stroke={accent} strokeOpacity="0.15" />
        <path d="M88 210 67 310M181 207l24 103" stroke="#06100a" strokeWidth="18" strokeLinecap="round" />
        <path d="M55 314h30M191 314h30" stroke="#050c08" strokeWidth="9" />
        <path d="M43 63h24M211 58h24M135 17v18" stroke={accent} strokeOpacity="0.25" />
        <text x="135" y="120" textAnchor="middle" fill={accent} fillOpacity="0.3" fontSize="26" fontFamily="monospace">null</text>
      </svg>
    )
  }
  return (
    <svg className="sprite sprite--boss sprite--boss-architect" style={style} viewBox="0 0 300 360" aria-hidden="true">
      <ellipse cx="150" cy="344" rx="116" ry="12" fill="#020604" opacity="0.85" />
      <path d="M87 334 93 197h113l27 137Z" fill="#050c08" />
      <path d="M63 141c15-40 46-65 84-65 40 0 72 27 85 68l-20 100-69 20-59-31Z" fill="#07110b" stroke="#4a4f5d" strokeWidth="2" />
      <path d="M85 102c9-41 35-64 65-64 32 0 57 23 64 63l-26 25H108Z" fill="#050c08" stroke={accent} strokeOpacity="0.25" />
      <path d="M98 88c10-25 29-39 53-39 24 0 42 13 52 38l-12 16H110Z" fill="#09160f" />
      <path d="M109 92h71l-5 9h-61Z" fill={accent} opacity="0.22" />
      <path d="M116 97h57" stroke={accent} strokeWidth="4" strokeOpacity="0.9" />
      <path d="M67 173 14 215l16 24 51-33Z" fill="#07110b" stroke="#363b49" />
      <path d="M236 169l49 35-14 24-52-31Z" fill="#07110b" stroke="#363b49" />
      <path d="M268 198l28 5-3 13-28-5Z" fill="#10251a" stroke={accent} strokeOpacity="0.55" />
      <path d="M91 224h117M84 249h132M94 274h111" stroke={accent} strokeOpacity="0.16" />
      <path d="M150 158v116M111 218h78" stroke={accent} strokeOpacity="0.2" />
      <circle cx="150" cy="219" r="34" fill="none" stroke={accent} strokeOpacity="0.25" />
      <circle cx="150" cy="219" r="22" fill="none" stroke={accent} strokeOpacity="0.4" />
      <circle cx="150" cy="219" r="5" fill={accent} opacity="0.65" />
      <path d="M95 216 72 340M205 213l27 126" stroke="#06100a" strokeWidth="20" strokeLinecap="round" />
      <path d="M58 343h34M208 343h34" stroke="#050c08" strokeWidth="10" />
      <path d="M45 62h29M226 55h28M150 12v20" stroke={accent} strokeOpacity="0.22" />
      <text x="150" y="130" textAnchor="middle" fill={accent} fillOpacity="0.22" fontSize="23" fontFamily="monospace">0101</text>
    </svg>
  )
})
