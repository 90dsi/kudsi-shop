import type { Settings, WeaponId } from '../types'

type AudioSettings = Pick<Settings, 'masterVolume' | 'musicVolume' | 'sfxVolume' | 'typingSound'>

class AudioEngine {
  private context: AudioContext | null = null
  private master: GainNode | null = null
  private musicBus: GainNode | null = null
  private sfxBus: GainNode | null = null
  private drone: OscillatorNode[] = []
  private droneGain: GainNode | null = null
  private musicTimer: number | null = null
  private settings: AudioSettings = {
    masterVolume: 0.7,
    musicVolume: 0.35,
    sfxVolume: 0.8,
    typingSound: true,
  }
  private musicStarted = false

  init(): void {
    if (this.context) {
      if (this.context.state === 'suspended') void this.context.resume()
      return
    }
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!Ctor) return
    const context = new Ctor()
    const master = context.createGain()
    const music = context.createGain()
    const sfx = context.createGain()
    master.gain.value = this.settings.masterVolume
    music.gain.value = this.settings.musicVolume * 0.55
    sfx.gain.value = this.settings.sfxVolume
    music.connect(master)
    sfx.connect(master)
    master.connect(context.destination)
    this.context = context
    this.master = master
    this.musicBus = music
    this.sfxBus = sfx
    this.startMusic()
  }

  setSettings(settings: AudioSettings): void {
    this.settings = settings
    if (!this.context || !this.master || !this.musicBus || !this.sfxBus) return
    this.master.gain.setTargetAtTime(settings.masterVolume, this.context.currentTime, 0.08)
    this.musicBus.gain.setTargetAtTime(settings.musicVolume * 0.55, this.context.currentTime, 0.25)
    this.sfxBus.gain.setTargetAtTime(settings.sfxVolume, this.context.currentTime, 0.08)
    if (settings.musicVolume > 0) this.startMusic()
    else this.stopMusic()
  }

  unlock(): void {
    this.init()
    if (this.context?.state === 'suspended') void this.context.resume()
  }

  private startMusic(): void {
    if (!this.context || !this.musicBus || this.musicStarted || this.settings.musicVolume <= 0) return
    const context = this.context
    this.musicStarted = true
    const gain = context.createGain()
    gain.gain.value = 0.06
    gain.connect(this.musicBus)
    this.droneGain = gain

    const low = context.createOscillator()
    low.type = 'sine'
    low.frequency.value = 55
    const high = context.createOscillator()
    high.type = 'triangle'
    high.frequency.value = 82.5
    const highGain = context.createGain()
    highGain.gain.value = 0.22
    const filter = context.createBiquadFilter()
    filter.type = 'lowpass'
    filter.frequency.value = 220
    low.connect(gain)
    high.connect(highGain)
    highGain.connect(filter)
    filter.connect(gain)
    low.start()
    high.start()
    this.drone = [low, high]

    const pulse = () => {
      if (!this.context || !this.musicBus || this.settings.musicVolume <= 0) return
      const now = this.context.currentTime
      const osc = this.context.createOscillator()
      const env = this.context.createGain()
      osc.type = 'triangle'
      osc.frequency.setValueAtTime(110, now)
      osc.frequency.exponentialRampToValueAtTime(73.42, now + 0.6)
      env.gain.setValueAtTime(0, now)
      env.gain.linearRampToValueAtTime(0.025, now + 0.08)
      env.gain.exponentialRampToValueAtTime(0.0001, now + 1.3)
      osc.connect(env)
      env.connect(this.musicBus)
      osc.start(now)
      osc.stop(now + 1.4)
    }
    pulse()
    this.musicTimer = window.setInterval(pulse, 4200)
  }

  private stopMusic(): void {
    if (this.musicTimer !== null) {
      window.clearInterval(this.musicTimer)
      this.musicTimer = null
    }
    this.drone.forEach((osc) => {
      try {
        osc.stop()
      } catch {
        // Already stopped.
      }
    })
    this.drone = []
    if (this.droneGain) {
      this.droneGain.disconnect()
      this.droneGain = null
    }
    this.musicStarted = false
  }

  private tone(freq: number, duration: number, type: OscillatorType, gainValue: number, slide = 0): void {
    if (!this.context || !this.sfxBus) return
    const now = this.context.currentTime
    const osc = this.context.createOscillator()
    const gain = this.context.createGain()
    osc.type = type
    osc.frequency.setValueAtTime(freq, now)
    if (slide !== 0) osc.frequency.exponentialRampToValueAtTime(Math.max(20, freq + slide), now + duration)
    gain.gain.setValueAtTime(0, now)
    gain.gain.linearRampToValueAtTime(gainValue, now + 0.006)
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration)
    osc.connect(gain)
    gain.connect(this.sfxBus)
    osc.start(now)
    osc.stop(now + duration + 0.02)
  }

  private noise(duration: number, gainValue: number, frequency: number): void {
    if (!this.context || !this.sfxBus) return
    const context = this.context
    const now = context.currentTime
    const length = Math.max(1, Math.floor(context.sampleRate * duration))
    const buffer = context.createBuffer(1, length, context.sampleRate)
    const data = buffer.getChannelData(0)
    for (let i = 0; i < length; i += 1) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / length)
    }
    const source = context.createBufferSource()
    source.buffer = buffer
    const filter = context.createBiquadFilter()
    filter.type = 'highpass'
    filter.frequency.value = frequency
    const gain = context.createGain()
    gain.gain.setValueAtTime(gainValue, now)
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration)
    source.connect(filter)
    filter.connect(gain)
    gain.connect(this.sfxBus)
    source.start(now)
  }

  ui(): void {
    this.tone(520, 0.045, 'square', 0.025, 120)
  }

  type(): void {
    if (!this.settings.typingSound) return
    this.noise(0.022, 0.018, 2400)
  }

  shot(weapon: WeaponId): void {
    if (weapon === 'revolver') {
      this.tone(110, 0.14, 'sawtooth', 0.07, -65)
      this.noise(0.09, 0.045, 700)
    } else if (weapon === 'shotgun') {
      this.noise(0.16, 0.06, 500)
      this.tone(85, 0.12, 'square', 0.045, -35)
    } else if (weapon === 'rifle') {
      this.tone(620, 0.035, 'square', 0.035, -380)
      this.noise(0.035, 0.022, 1800)
    } else if (weapon === 'arc') {
      this.tone(880, 0.06, 'sawtooth', 0.04, 340)
    } else {
      this.tone(420, 0.055, 'square', 0.045, -260)
      this.noise(0.045, 0.022, 1400)
    }
  }

  error(): void {
    this.tone(135, 0.09, 'square', 0.055, -55)
    this.noise(0.07, 0.025, 300)
  }

  kill(): void {
    this.noise(0.22, 0.06, 180)
    this.tone(82, 0.2, 'sawtooth', 0.04, -35)
  }

  complete(): void {
    this.tone(660, 0.08, 'triangle', 0.04, 220)
    this.tone(990, 0.11, 'sine', 0.028, 120)
  }

  hurt(): void {
    this.tone(70, 0.24, 'sawtooth', 0.075, -25)
    this.noise(0.16, 0.04, 220)
  }

  overdrive(): void {
    this.tone(220, 0.3, 'sawtooth', 0.05, 660)
    this.tone(440, 0.22, 'triangle', 0.035, 440)
  }

  bossPhase(): void {
    this.tone(110, 0.45, 'sawtooth', 0.06, -45)
    this.tone(220, 0.35, 'triangle', 0.04, 110)
  }

  victory(): void {
    const notes = [330, 392, 494, 660]
    notes.forEach((freq, index) => {
      window.setTimeout(() => this.tone(freq, 0.35, 'triangle', 0.045, 40), index * 110)
    })
  }

  defeat(): void {
    const notes = [220, 174, 146, 110]
    notes.forEach((freq, index) => {
      window.setTimeout(() => this.tone(freq, 0.4, 'sawtooth', 0.04, -20), index * 130)
    })
  }

  rankUp(): void {
    const notes = [440, 554, 659, 880]
    notes.forEach((freq, index) => {
      window.setTimeout(() => this.tone(freq, 0.25, 'square', 0.03, 20), index * 90)
    })
  }
}

export const audio = new AudioEngine()
