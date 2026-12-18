class PartySoundEngine {
  private ctx: AudioContext | null = null;
  private muted = false;

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(mute: boolean): void {
    this.muted = mute;
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    return this.muted;
  }

  private playTone(
    freq: number,
    duration: number,
    type: OscillatorType = 'sine',
    volume = 0.08,
    delay = 0,
    endFreq?: number
  ): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    }

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  // --- BLOK EKİBİ (Architectural Blueprint Marimba/Click Palette) ---
  public blokMove(): void {
    this.playTone(540, 0.045, 'triangle', 0.04, 0, 620);
  }

  public blokRotate(): void {
    this.playTone(680, 0.06, 'sine', 0.055, 0, 880);
  }

  public blokSwap(): void {
    this.playTone(480, 0.07, 'triangle', 0.06, 0, 720);
    this.playTone(720, 0.08, 'triangle', 0.05, 0.05, 960);
  }

  public blokLock(heightRatio: number): void {
    const base = 310 + Math.min(1, heightRatio) * 220;
    this.playTone(base, 0.11, 'triangle', 0.09, 0, base * 0.92);
    this.playTone(base * 1.5, 0.14, 'sine', 0.055, 0.03);
  }

  public blokLifeLost(): void {
    this.playTone(220, 0.18, 'sawtooth', 0.075, 0, 110);
    this.playTone(140, 0.24, 'triangle', 0.085, 0.07, 72);
  }

  public blokVictory(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, i) => {
      this.playTone(n, 0.24, 'triangle', 0.085, i * 0.09);
    });
  }

  public blokDefeat(): void {
    const notes = [349.23, 311.13, 261.63, 196.0];
    notes.forEach((n, i) => {
      this.playTone(n, 0.22, 'sawtooth', 0.055, i * 0.11);
    });
  }

  // --- KULE KAPIŞMASI (Tactile Wood / Brass / Stone Studio Palette) ---
  public kuleSlide(): void {
    this.playTone(260, 0.035, 'sine', 0.03, 0, 290);
  }

  public kuleFlip(): void {
    this.playTone(390, 0.065, 'triangle', 0.06, 0, 520);
  }

  public kulePlace(weightKg: number, risky: boolean): void {
    const pitch = Math.max(95, 210 - weightKg * 14);
    this.playTone(pitch, 0.14, 'triangle', 0.11, 0, pitch * 0.65);
    if (risky) {
      this.playTone(320, 0.16, 'sawtooth', 0.035, 0.06, 285);
    } else {
      this.playTone(pitch * 2, 0.11, 'sine', 0.045, 0.03);
    }
  }

  public kuleCollapse(): void {
    // Cascading wood & stone clatter
    const hits = [
      { f: 160, d: 0.22, t: 0 },
      { f: 125, d: 0.24, t: 0.07 },
      { f: 95, d: 0.28, t: 0.16 },
      { f: 185, d: 0.16, t: 0.24 },
      { f: 78, d: 0.34, t: 0.31 },
    ];
    hits.forEach((h) => {
      this.playTone(h.f, h.d, 'sawtooth', 0.075, h.t, h.f * 0.45);
      this.playTone(h.f * 1.4, h.d * 0.7, 'triangle', 0.06, h.t + 0.01, h.f * 0.6);
    });
  }

  public kuleRoundAward(): void {
    this.playTone(440, 0.16, 'triangle', 0.07, 0);
    this.playTone(554.37, 0.18, 'triangle', 0.07, 0.08);
    this.playTone(659.25, 0.26, 'sine', 0.08, 0.16);
  }

  // --- RENK KAPIŞMASI (Velvet Card Table Palette) ---
  public cardPlay(): void {
    this.playTone(520, 0.055, 'triangle', 0.065, 0, 760);
    this.playTone(320, 0.05, 'sine', 0.04, 0.015, 240);
  }

  public cardDraw(): void {
    this.playTone(340, 0.065, 'sine', 0.05, 0, 480);
  }

  public cardAction(): void {
    this.playTone(440, 0.09, 'triangle', 0.075, 0, 660);
    this.playTone(660, 0.11, 'sine', 0.06, 0.055, 880);
  }

  public cardWild(): void {
    const notes = [440, 554.37, 659.25, 880];
    notes.forEach((n, idx) => {
      this.playTone(n, 0.15, 'sine', 0.06, idx * 0.045);
    });
  }

  public cardLastShout(): void {
    this.playTone(783.99, 0.12, 'triangle', 0.09, 0);
    this.playTone(1046.5, 0.22, 'triangle', 0.09, 0.09);
  }

  public cardPenalty(): void {
    this.playTone(240, 0.15, 'sawtooth', 0.06, 0, 145);
    this.playTone(185, 0.18, 'triangle', 0.07, 0.08, 120);
  }

  // --- DOMİNO (Ivory Bone & Mahogany Parlor Palette) ---
  public dominoPlace(isDouble: boolean): void {
    // Crisp high-frequency ivory click + warm hollow wood resonance
    this.playTone(980, 0.038, 'triangle', 0.09, 0, 520);
    this.playTone(230, 0.085, 'sine', 0.09, 0.005, 130);
    if (isDouble) {
      this.playTone(1180, 0.045, 'triangle', 0.07, 0.045, 740);
    }
  }

  public dominoDraw(): void {
    this.playTone(390, 0.055, 'triangle', 0.045, 0, 310);
  }

  public dominoPass(): void {
    // Classic double knuckle knock on wood table
    this.playTone(165, 0.07, 'sine', 0.08, 0, 110);
    this.playTone(175, 0.07, 'sine', 0.07, 0.11, 115);
  }

  public dominoWin(): void {
    const chord = [392.0, 493.88, 587.33, 783.99];
    chord.forEach((n, idx) => {
      this.playTone(n, 0.28, 'triangle', 0.08, idx * 0.085);
    });
  }
}

export const soundFX = new PartySoundEngine();
