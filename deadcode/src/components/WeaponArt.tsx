import type { WeaponId } from '../types'

export function WeaponArt({ id, accent }: { id: WeaponId; accent: string }) {
  const common = { fill: 'none', stroke: accent, strokeWidth: 2, strokeLinejoin: 'round' as const, strokeLinecap: 'round' as const }
  return (
    <svg className="weapon-art" viewBox="0 0 230 100" aria-hidden="true">
      <g {...common}>
        {id === 'pistol' && (
          <>
            <path d="M38 43h104l22 8-5 14-53 3-14 27H58l12-30-32-4Z" />
            <path d="M78 43V33h28v10M144 51h23" />
            <path d="M70 68h32" opacity="0.45" />
            <path d="M48 39h58" opacity="0.35" />
          </>
        )}
        {id === 'revolver' && (
          <>
            <path d="M27 45h113l24 7-5 13-55 4-12 28H60l10-30-43-6Z" />
            <path d="M95 45V35h27v10M145 52h24" />
            <circle cx="86" cy="56" r="12" />
            <circle cx="86" cy="56" r="4" />
            <path d="M35 41h52" opacity="0.35" />
          </>
        )}
        {id === 'shotgun' && (
          <>
            <path d="M24 42h132l34 8-4 10-34 2-8 6H44l-12-6Z" />
            <path d="M41 47h91M63 62l-9 23M92 62l-5 23" />
            <path d="M150 46h33" opacity="0.4" />
            <path d="M25 43l-8 8" opacity="0.5" />
          </>
        )}
        {id === 'rifle' && (
          <>
            <path d="M20 46h144l34 4-3 8-34 3-18 6-34 2-17 20H65l7-22-52-4Z" />
            <path d="M91 47V36h18v11M58 50h36M134 54h29" />
            <path d="M153 44h38" opacity="0.35" />
            <path d="M80 62h46" opacity="0.35" />
            <path d="M24 42l-10 6" opacity="0.5" />
          </>
        )}
        {id === 'arc' && (
          <>
            <path d="M28 47h118l31 5-3 9-31 4-11 9H52l-14-9Z" />
            <path d="M77 47V33h31v14M57 51h41M142 55h25" />
            <path d="M100 28h18M107 22h16M112 16h12" />
            <circle cx="136" cy="54" r="10" />
            <circle cx="136" cy="54" r="3" />
            <path d="M165 53h25" opacity="0.5" />
            <path d="M43 41l-12 2M36 36l-7 10" opacity="0.45" />
          </>
        )}
      </g>
      <g fill={accent} opacity="0.25">
        <rect x="27" y="58" width="2" height="2" />
        <rect x="167" y="48" width="2" height="2" />
        <rect x="113" y="39" width="2" height="2" />
      </g>
    </svg>
  )
}
