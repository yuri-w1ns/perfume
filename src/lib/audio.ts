/**
 * Pure Web Audio API procedural sound engine for NOCTURNE № 04.
 * Zero external audio files. Lazy initialization strictly on user gesture.
 * Muted by default to respect browser autoplay policies.
 */
class NocturneAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private droneNodes: AudioNode[] = [];
  private pinkNoiseBuffer: AudioBuffer | null = null;
  private muted = true;
  private initialized = false;

  public isMuted(): boolean {
    return this.muted;
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === "undefined") return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }

    if (this.ctx.state === "suspended") {
      void this.ctx.resume();
    }

    if (!this.initialized && this.ctx) {
      this.initialized = true;
      const ctx = this.ctx;

      const master = ctx.createGain();
      master.gain.value = 0.0001;
      master.connect(ctx.destination);
      this.masterGain = master;

      // Ambient dark low-pass filtered drone (harmonic fifth: 55Hz + 82.4Hz + soft sub)
      const lpFilter = ctx.createBiquadFilter();
      lpFilter.type = "lowpass";
      lpFilter.frequency.value = 160;
      lpFilter.Q.value = 1.4;
      lpFilter.connect(master);

      const droneGain = ctx.createGain();
      droneGain.gain.value = 0.16;
      droneGain.connect(lpFilter);

      const freqs = [55, 82.41, 110.2];
      freqs.forEach((f, idx) => {
        const osc = ctx.createOscillator();
        osc.type = idx === 0 ? "sine" : "triangle";
        osc.frequency.value = f;
        osc.detune.value = idx === 2 ? 4 : -2;
        const g = ctx.createGain();
        g.gain.value = idx === 0 ? 0.55 : idx === 1 ? 0.28 : 0.14;
        osc.connect(g);
        g.connect(droneGain);
        osc.start();
        this.droneNodes.push(osc, g);
      });

      // Slow LFO gently breathing the low-pass cutoff
      const lfo = ctx.createOscillator();
      lfo.type = "sine";
      lfo.frequency.value = 0.08;
      const lfoGain = ctx.createGain();
      lfoGain.gain.value = 42;
      lfo.connect(lfoGain);
      lfoGain.connect(lpFilter.frequency);
      lfo.start();
      this.droneNodes.push(lfo, lfoGain, lpFilter, droneGain);

      // Pre-generate 1.2s pink-noise buffer for atomized spray burst
      const sampleRate = ctx.sampleRate;
      const length = Math.floor(sampleRate * 1.2);
      const buffer = ctx.createBuffer(1, length, sampleRate);
      const data = buffer.getChannelData(0);
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.96900 * b2 + white * 0.1538520;
        b3 = 0.86650 * b3 + white * 0.3104856;
        b4 = 0.55000 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.0168980;
        data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.08;
        b6 = white * 0.115926;
      }
      this.pinkNoiseBuffer = buffer;
    }

    return this.ctx;
  }

  public toggleMute(): boolean {
    this.muted = !this.muted;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return this.muted;

    const now = ctx.currentTime;
    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setValueAtTime(
      Math.max(0.0001, this.masterGain.gain.value),
      now
    );
    this.masterGain.gain.exponentialRampToValueAtTime(
      this.muted ? 0.0001 : 0.42,
      now + 0.45
    );

    return this.muted;
  }

  /**
   * Subtle metallic transient mimicking a weighted magnetic brass cap click.
   */
  public playCapClick(removing: boolean): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(removing ? 920 : 680, now);
    osc.frequency.exponentialRampToValueAtTime(removing ? 280 : 185, now + 0.065);

    const ping = ctx.createOscillator();
    ping.type = "sine";
    ping.frequency.setValueAtTime(removing ? 2850 : 2100, now);
    ping.frequency.exponentialRampToValueAtTime(1400, now + 0.09);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.24, now + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);

    const pingGain = ctx.createGain();
    pingGain.gain.setValueAtTime(0.0001, now);
    pingGain.gain.linearRampToValueAtTime(0.08, now + 0.003);
    pingGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.095);

    osc.connect(gain);
    ping.connect(pingGain);
    gain.connect(this.masterGain);
    pingGain.connect(this.masterGain);

    osc.start(now);
    ping.start(now);
    osc.stop(now + 0.12);
    ping.stop(now + 0.12);
  }

  /**
   * Short filtered pink-noise atomized perfume spray burst.
   */
  public playSprayBurst(): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || !this.pinkNoiseBuffer) return;

    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.pinkNoiseBuffer;

    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(2900, now);
    bp.frequency.exponentialRampToValueAtTime(1550, now + 0.42);
    bp.Q.value = 0.72;

    const hp = ctx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.value = 950;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(0.95, now + 0.018);
    env.gain.exponentialRampToValueAtTime(0.32, now + 0.16);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 0.46);

    src.connect(bp);
    bp.connect(hp);
    hp.connect(env);
    env.connect(this.masterGain);

    src.start(now);
    src.stop(now + 0.48);
  }

  public dispose(): void {
    if (this.ctx) {
      this.droneNodes.forEach((n) => {
        try {
          if ("stop" in n && typeof (n as OscillatorNode).stop === "function") {
            (n as OscillatorNode).stop();
          }
          n.disconnect();
        } catch {
          // Ignore already stopped nodes
        }
      });
      this.droneNodes = [];
      void this.ctx.close();
      this.ctx = null;
      this.masterGain = null;
      this.pinkNoiseBuffer = null;
      this.initialized = false;
      this.muted = true;
    }
  }
}

export const audioEngine = new NocturneAudioEngine();
