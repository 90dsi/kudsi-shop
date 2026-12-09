import type { Challenge } from '../types'

function CodeBlock({ code }: { code: string }) {
  const parts = code.split(/(_{2,})/g)
  return (
    <pre className="code-block">
      {parts.map((part, index) =>
        /^_{2,}$/.test(part) ? (
          <mark key={index} className="code-blank">{part}</mark>
        ) : (
          <span key={index}>{part}</span>
        ),
      )}
    </pre>
  )
}

const KIND_LABEL: Record<Challenge['kind'], string> = {
  type: 'FAST TYPING',
  complete: 'CODE COMPLETION',
  debug: 'CODE REPAIR',
  logic: 'LOGIC ANALYSIS',
}

export function TypingConsole({
  challenge,
  typed,
  hint,
  showHint,
  compact = false,
}: {
  challenge: Challenge
  typed: string
  hint?: string
  showHint?: boolean
  compact?: boolean
}) {
  const chars = challenge.target.split('')
  return (
    <div className={`typing-console typing-console--${challenge.kind} ${compact ? 'typing-console--compact' : ''}`}>
      <div className="typing-console__left">
        <div className="typing-console__tag">
          <span className="typing-console__kind">{KIND_LABEL[challenge.kind]}</span>
          <span className="typing-console__lang">{challenge.language.toUpperCase()}</span>
        </div>
        <p className="typing-console__instruction">{challenge.instruction}</p>
        {challenge.code && <CodeBlock code={challenge.code} />}
        {!challenge.code && (
          <div className="typing-console__reticle" aria-hidden="true">
            <span />
            <span />
            <span />
            <i />
          </div>
        )}
        {showHint && hint && <p className="typing-console__hint">// {hint}</p>}
      </div>
      <div className="typing-console__right">
        <span className="eyebrow">Target sequence</span>
        <div className="target-line" aria-label={`Type: ${challenge.target}`}>
          {chars.map((char, index) => {
            const state = index < typed.length ? 'typed' : index === typed.length ? 'current' : 'pending'
            return (
              <span
                key={`${char}-${index}`}
                className={`target-char target-char--${state} ${char === ' ' ? 'target-char--space' : ''}`}
              >
                {char === ' ' && state !== 'typed' ? '·' : char}
              </span>
            )
          })}
        </div>
        <div className="typing-console__meter">
          <span>{typed.length}/{challenge.target.length} CHARS</span>
          <span className="typing-console__prompt">TYPE EXACTLY // NO BACKSPACE</span>
        </div>
      </div>
    </div>
  )
}
