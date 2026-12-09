import type { ButtonHTMLAttributes, ReactNode } from 'react'

interface GameButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'gold'
  size?: 'sm' | 'md' | 'lg'
  icon?: ReactNode
  trailing?: ReactNode
  full?: boolean
}

export function GameButton({
  children,
  variant = 'secondary',
  size = 'md',
  icon,
  trailing,
  full = false,
  className = '',
  ...props
}: GameButtonProps) {
  return (
    <button
      className={`game-btn game-btn--${variant} game-btn--${size} ${full ? 'game-btn--full' : ''} ${className}`}
      {...props}
    >
      {icon && <span className="game-btn__icon">{icon}</span>}
      <span className="game-btn__label">{children}</span>
      {trailing && <span className="game-btn__trailing">{trailing}</span>}
    </button>
  )
}

export function PanelHeader({
  eyebrow,
  title,
  right,
}: {
  eyebrow?: string
  title: string
  right?: ReactNode
}) {
  return (
    <div className="panel-header">
      <div>
        {eyebrow && <span className="eyebrow">{eyebrow}</span>}
        <h2>{title}</h2>
      </div>
      {right && <div className="panel-header__right">{right}</div>}
    </div>
  )
}

export function StatLine({ label, value, tone }: { label: string; value: ReactNode; tone?: 'good' | 'warn' | 'bad' }) {
  return (
    <div className="stat-line">
      <span>{label}</span>
      <strong className={tone ? `tone-${tone}` : ''}>{value}</strong>
    </div>
  )
}

export function ProgressBar({
  value,
  max = 100,
  accent,
  thin = false,
  label,
}: {
  value: number
  max?: number
  accent?: string
  thin?: boolean
  label?: string
}) {
  const ratio = Math.max(0, Math.min(1, value / max))
  return (
    <div className={`progress ${thin ? 'progress--thin' : ''}`} aria-label={label} role="progressbar" aria-valuenow={value} aria-valuemax={max}>
      <div className="progress__fill" style={{ width: `${ratio * 100}%`, background: accent }} />
    </div>
  )
}
