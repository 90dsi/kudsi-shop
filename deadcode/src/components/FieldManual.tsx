import { Modal } from './Modal'
import { KeyboardIcon } from './Icons'

export function FieldManualContent() {
  return (
    <div>
      <div className="manual-note">
        <span>///</span>
        <span>
          <strong>Every correct key is a bullet.</strong> Hostiles carry words and broken code. Type the target
          exactly. Mistakes break your combo and drain your overdrive charge. If a hostile reaches you, you lose
          integrity.
        </span>
      </div>
      <div className="manual-grid">
        <div className="manual-step">
          <span className="manual-step__index">01 // TYPE</span>
          <h3>Shoot</h3>
          <p>Type the word floating over the active hostile. Each correct character fires. Finish the word to trigger a kill shot.</p>
        </div>
        <div className="manual-step">
          <span className="manual-step__index">02 // READ</span>
          <h3>Repair</h3>
          <p>Armored units show incomplete code. Hackers show a bug. Type the missing or corrected fragment exactly.</p>
        </div>
        <div className="manual-step">
          <span className="manual-step__index">03 // SURVIVE</span>
          <h3>Switch</h3>
          <p>Press Tab to lock another target. Keep the combo alive, watch the lanes, and clear every phase before the boss timer expires.</p>
        </div>
      </div>
      <div className="manual-keys">
        <div className="manual-key-row">
          <span>Type / fire</span>
          <kbd>ANY KEY</kbd>
        </div>
        <div className="manual-key-row">
          <span>Switch target</span>
          <kbd>TAB</kbd>
        </div>
        <div className="manual-key-row">
          <span>Pause</span>
          <kbd>ESC</kbd>
        </div>
        <div className="manual-key-row">
          <span>Overdrive</span>
          <span className="green" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <KeyboardIcon size={13} /> AUTO AT FULL CHARGE
          </span>
        </div>
      </div>
    </div>
  )
}

export function FieldManualModal({ onClose }: { onClose: () => void }) {
  return (
    <Modal title="Field Manual" eyebrow="SURVIVAL PROTOCOL // 01" onClose={onClose} wide>
      <FieldManualContent />
    </Modal>
  )
}
