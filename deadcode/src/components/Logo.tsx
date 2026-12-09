export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <div className={`logo ${compact ? 'logo--compact' : ''}`} aria-label="DEADCODE">
      <div className="logo__main">
        <span className="logo__dead">DEAD</span>
        <span className="logo__code">CODE</span>
      </div>
      {!compact && (
        <div className="logo__sub">
          <span>TYPE</span>
          <span className="logo__slash">/</span>
          <span>OR</span>
          <span className="logo__slash">/</span>
          <span>DIE</span>
        </div>
      )}
      <span className="logo__glitch" aria-hidden="true">
        DEADCODE
      </span>
    </div>
  )
}
