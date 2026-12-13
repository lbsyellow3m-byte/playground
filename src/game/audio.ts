import type { WorldId } from './types';

let activeClubAudio: ClubAudio | null = null;

export class ClubAudio {
  ctx: AudioContext | null = null;
  master: GainNode | null = null;
  filter: BiquadFilterNode | null = null;
  playing = false;
  step = 0;
  private timerId: number | null = null;
  private sfxTimers = new Set<number>();
  private loopGen = 0;
  private disposed = false;
  private getWorldState: () => {
    world: WorldId;
    zone: string;
    fishing?: 'off' | 'calm' | 'battle';
    armActive?: boolean;
  };

  constructor(
    getWorldState: () => {
      world: WorldId;
      zone: string;
      fishing?: 'off' | 'calm' | 'battle';
      armActive?: boolean;
    }
  ) {
    this.getWorldState = getWorldState;
  }

  init() {
    if (this.disposed) return;
    if (activeClubAudio && activeClubAudio !== this) {
      activeClubAudio.dispose();
    }
    activeClubAudio = this;
    if (this.ctx && this.ctx.state !== 'closed') return;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    this.ctx = new AudioCtx();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.24;
    this.filter = this.ctx.createBiquadFilter();
    this.filter.type = 'lowpass';
    this.filter.frequency.value = 1100;
    this.filter.connect(this.master);
    this.master.connect(this.ctx.destination);
  }

  setMuffle(muffled: boolean) {
    if (!this.filter || !this.ctx || this.ctx.state === 'closed') return;
    this.filter.frequency.setTargetAtTime(muffled ? 920 : 18000, this.ctx.currentTime, 0.2);
  }

  start() {
    if (this.disposed || !this.ctx || this.ctx.state === 'closed' || this.playing) return;
    if (activeClubAudio && activeClubAudio !== this) {
      activeClubAudio.dispose();
    }
    activeClubAudio = this;
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    this.playing = true;
    if (this.timerId !== null) {
      window.clearTimeout(this.timerId);
      this.timerId = null;
    }
    this.loopGen += 1;
    this.loop(this.loopGen);
  }

  stop() {
    this.playing = false;
    this.loopGen += 1;
    if (this.timerId !== null) {
      window.clearTimeout(this.timerId);
      this.timerId = null;
    }
  }

  dispose() {
    this.disposed = true;
    this.stop();
    for (const id of this.sfxTimers) {
      window.clearTimeout(id);
    }
    this.sfxTimers.clear();
    if (activeClubAudio === this) {
      activeClubAudio = null;
    }
    const oldCtx = this.ctx;
    this.ctx = null;
    this.master = null;
    this.filter = null;
    if (oldCtx && oldCtx.state !== 'closed') {
      oldCtx.close().catch(() => {});
    }
  }

  nudgeModeChange() {
    if (this.disposed || !this.playing || !this.ctx || this.ctx.state === 'closed') return;
    if (this.timerId !== null) {
      window.clearTimeout(this.timerId);
      this.timerId = null;
    }
    this.step = 0;
    this.loopGen += 1;
    this.loop(this.loopGen);
  }

  private loop(gen: number) {
    if (this.disposed || !this.playing || gen !== this.loopGen || !this.ctx || this.ctx.state === 'closed' || !this.filter) return;
    if (this.timerId !== null) {
      window.clearTimeout(this.timerId);
      this.timerId = null;
    }
    const t = this.ctx.currentTime;
    const { world, zone, fishing = 'off', armActive = false } = this.getWorldState();
    const isFishingBattle = fishing === 'battle';
    const isFishingCalm = fishing === 'calm';
    const isArm = !isFishingBattle && !isFishingCalm && world === 'arm';
    const isPlaza = !isFishingBattle && !isFishingCalm && !isArm && (world === 'plaza' || world === 'shop' || world === 'garage');
    const isSlap = !isFishingBattle && !isFishingCalm && !isArm && world === 'slap';
    const hiphop = (world === 'club1' && zone === '2F') || world === 'club2';
    const bpm = isFishingBattle
      ? 168
      : isArm
        ? armActive
          ? 152
          : 118
        : isFishingCalm
          ? 86
          : isPlaza
            ? 104
            : isSlap
              ? 112
              : hiphop
                ? 96
                : 128;

    if (isFishingBattle) {
      // Urgent, fast-paced boss-fight reeling music (168 BPM A-minor / D-minor chase!)
      const lead = [
        440.0, 523.25, 659.25, 587.33, 659.25, 783.99, 659.25, 523.25,
        493.88, 587.33, 698.46, 659.25, 783.99, 880.0, 783.99, 659.25,
      ];
      const bass = [
        110.0, 110.0, 164.81, 110.0, 130.81, 130.81, 164.81, 130.81,
        146.83, 146.83, 174.61, 146.83, 164.81, 164.81, 196.0, 164.81,
      ];
      const s = this.step % 16;

      // Crisp urgent sawtooth lead arp
      const lo = this.ctx.createOscillator();
      const lg = this.ctx.createGain();
      lo.type = 'sawtooth';
      lo.frequency.setValueAtTime(lead[s], t);
      lg.gain.setValueAtTime(0.11, t);
      lg.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
      lo.connect(lg);
      lg.connect(this.filter);
      lo.start(t);
      lo.stop(t + 0.12);

      // Driving square bassline on every 8th note
      if (s % 2 === 0) {
        const bo = this.ctx.createOscillator();
        const bg = this.ctx.createGain();
        bo.type = 'square';
        bo.frequency.setValueAtTime(bass[s], t);
        bg.gain.setValueAtTime(0.14, t);
        bg.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
        bo.connect(bg);
        bg.connect(this.filter);
        bo.start(t);
        bo.stop(t + 0.15);
      }

      // Punchy kick on 0, 4, 8, 12, 14
      if (s % 4 === 0 || s === 14) {
        const ko = this.ctx.createOscillator();
        const kg = this.ctx.createGain();
        ko.type = 'sine';
        ko.frequency.setValueAtTime(155, t);
        ko.frequency.exponentialRampToValueAtTime(38, t + 0.09);
        kg.gain.setValueAtTime(0.55, t);
        kg.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
        ko.connect(kg);
        kg.connect(this.filter);
        ko.start(t);
        ko.stop(t + 0.12);
      }

      // Crisp tension hi-hat tick on odd 16ths
      if (s % 2 === 1) {
        const hlen = Math.floor(this.ctx.sampleRate * 0.032);
        const hbuf = this.ctx.createBuffer(1, hlen, this.ctx.sampleRate);
        const hd = hbuf.getChannelData(0);
        for (let i = 0; i < hlen; i++) {
          hd[i] = (Math.random() * 2 - 1) * Math.exp(-i / (hlen * 0.25));
        }
        const hsrc = this.ctx.createBufferSource();
        hsrc.buffer = hbuf;
        const hp = this.ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.value = 5400;
        const hg = this.ctx.createGain();
        hg.gain.setValueAtTime(s % 4 === 3 ? 0.18 : 0.09, t);
        hsrc.connect(hp);
        hp.connect(hg);
        hg.connect(this.filter);
        hsrc.start(t);
      }
    } else if (isFishingCalm) {
      // Serene lakeside kalimba / acoustic harp arpeggio (86 BPM Fmaj7 -> G6 -> Em7 -> Am7)
      const arp = [
        349.23, 440.0, 523.25, 659.25, 392.0, 493.88, 587.33, 659.25,
        329.63, 392.0, 493.88, 587.33, 220.0, 329.63, 440.0, 523.25,
      ];
      const padBass = [174.61, 196.0, 164.81, 110.0];
      const s = this.step % 16;

      // Warm bell-like kalimba pluck
      const ko = this.ctx.createOscillator();
      const kg = this.ctx.createGain();
      ko.type = 'triangle';
      ko.frequency.setValueAtTime(arp[s], t);
      kg.gain.setValueAtTime(0.001, t);
      kg.gain.linearRampToValueAtTime(0.14, t + 0.015);
      kg.gain.exponentialRampToValueAtTime(0.001, t + 0.42);
      ko.connect(kg);
      kg.connect(this.filter);
      ko.start(t);
      ko.stop(t + 0.45);

      // Gentle shimmering water overtone every 4th step
      if (s % 4 === 2) {
        const sh = this.ctx.createOscillator();
        const sg = this.ctx.createGain();
        sh.type = 'sine';
        sh.frequency.setValueAtTime(arp[s] * 2, t);
        sg.gain.setValueAtTime(0.045, t);
        sg.gain.exponentialRampToValueAtTime(0.001, t + 0.55);
        sh.connect(sg);
        sg.connect(this.filter);
        sh.start(t);
        sh.stop(t + 0.58);
      }

      // Soft warm lakeside bass pad on chord changes
      if (s % 4 === 0) {
        const bo = this.ctx.createOscillator();
        const bg = this.ctx.createGain();
        bo.type = 'sine';
        bo.frequency.setValueAtTime(padBass[Math.floor(s / 4) % padBass.length], t);
        bg.gain.setValueAtTime(0.001, t);
        bg.gain.linearRampToValueAtTime(0.18, t + 0.06);
        bg.gain.exponentialRampToValueAtTime(0.001, t + 0.72);
        bo.connect(bg);
        bg.connect(this.filter);
        bo.start(t);
        bo.stop(t + 0.76);
      }
    } else if (isPlaza) {
      // Cozy Animal Crossing island marimba/plucky groove
      const melody = [523.25, 0, 659.25, 0, 587.33, 0, 783.99, 659.25, 523.25, 0, 440, 0, 493.88, 587.33, 523.25, 0];
      const note = melody[this.step % melody.length];
      if (note > 0) {
        const o = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        o.type = 'sine';
        o.frequency.setValueAtTime(note, t);
        g.gain.setValueAtTime(0.16, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
        o.connect(g);
        g.connect(this.filter);
        o.start(t);
        o.stop(t + 0.25);
      }
      if (this.step % 4 === 0) {
        const b = this.ctx.createOscillator();
        const bg = this.ctx.createGain();
        b.type = 'triangle';
        b.frequency.setValueAtTime(this.step % 8 === 0 ? 130.8 : 196.0, t);
        bg.gain.setValueAtTime(0.22, t);
        bg.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
        b.connect(bg);
        bg.connect(this.filter);
        b.start(t);
        b.stop(t + 0.23);
      }
    } else if (isArm) {
      // Energetic arm-wrestling arena stomp & synth riff (heats up when match is active!)
      const s = this.step % 16;
      const riff = [220, 0, 261.63, 293.66, 329.63, 0, 293.66, 261.63, 220, 0, 196, 220, 261.63, 293.66, 329.63, 392];
      if (s % 4 === 0 || (armActive && s % 4 === 2)) {
        const ko = this.ctx.createOscillator();
        const kg = this.ctx.createGain();
        ko.type = 'sine';
        ko.frequency.setValueAtTime(armActive ? 148 : 115, t);
        ko.frequency.exponentialRampToValueAtTime(36, t + 0.12);
        kg.gain.setValueAtTime(armActive ? 0.52 : 0.3, t);
        kg.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
        ko.connect(kg);
        kg.connect(this.filter);
        ko.start(t);
        ko.stop(t + 0.16);
      }
      if (armActive && riff[s] > 0) {
        const ro = this.ctx.createOscillator();
        const rg = this.ctx.createGain();
        ro.type = 'sawtooth';
        ro.frequency.setValueAtTime(riff[s], t);
        rg.gain.setValueAtTime(0.09, t);
        rg.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
        ro.connect(rg);
        rg.connect(this.filter);
        ro.start(t);
        ro.stop(t + 0.13);
      }
    } else if (isSlap) {
      // Tense arena low heartbeat bass pulse
      if (this.step % 8 === 0 || this.step % 8 === 2) {
        const b = this.ctx.createOscillator();
        const bg = this.ctx.createGain();
        b.type = 'sine';
        b.frequency.setValueAtTime(this.step % 8 === 0 ? 82 : 68, t);
        b.frequency.exponentialRampToValueAtTime(36, t + 0.16);
        bg.gain.setValueAtTime(0.32, t);
        bg.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
        b.connect(bg);
        bg.connect(this.filter);
        b.start(t);
        b.stop(t + 0.22);
      }
    } else if ((hiphop && (this.step % 8 === 0 || this.step % 8 === 3)) || (!hiphop && this.step % 4 === 0)) {
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.frequency.setValueAtTime(hiphop ? 115 : 145, t);
      o.frequency.exponentialRampToValueAtTime(34, t + 0.14);
      g.gain.setValueAtTime(0.82, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      o.connect(g);
      g.connect(this.filter);
      o.start(t);
      o.stop(t + 0.23);
    }

    this.step = (this.step + 1) % 16;
    this.timerId = window.setTimeout(() => {
      this.timerId = null;
      this.loop(gen);
    }, (60 / bpm / 4) * 1000);
  }

  playSfx(f1: number, f2: number, dur = 0.12) {
    if (!this.ctx || !this.master) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(f1, t);
    o.frequency.exponentialRampToValueAtTime(f2, t + dur);
    g.gain.setValueAtTime(0.24, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g);
    g.connect(this.master);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  playSlapWindupSfx() {
    if (!this.ctx || !this.master) return;
    const t = this.ctx.currentTime;
    const dur = 0.28;
    const bufLen = Math.floor(this.ctx.sampleRate * dur);
    const buf = this.ctx.createBuffer(1, bufLen, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < bufLen; i++) {
      const u = i / bufLen;
      data[i] = (Math.random() * 2 - 1) * Math.pow(u, 1.5);
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(340, t);
    bp.frequency.exponentialRampToValueAtTime(1650, t + dur);
    bp.Q.value = 2.2;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.06, t);
    g.gain.linearRampToValueAtTime(0.42, t + dur);
    src.connect(bp);
    bp.connect(g);
    g.connect(this.master);
    src.start(t);
  }

  playCrowdCheer(intensity01: number, isKo = false) {
    if (!this.ctx || !this.master) return;
    const t = this.ctx.currentTime;
    const p = Math.max(0.3, Math.min(1, intensity01));
    const dur = isKo ? 2.8 : 1.35 + p * 0.95;

    // Multi-formant stadium crowd roar ("WAAAAAH!!")
    const bufLen = Math.floor(this.ctx.sampleRate * dur);
    const buf = this.ctx.createBuffer(1, bufLen, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    for (let i = 0; i < bufLen; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.96 * b0 + w * 0.14;
      b1 = 0.85 * b1 + w * 0.28;
      const u = i / bufLen;
      const env = u < 0.12 ? u / 0.12 : Math.pow(1 - (u - 0.12) / 0.88, 1.35);
      data[i] = (b0 + b1 + w * 0.35) * env;
    }

    const formants = [
      { freq: 560, q: 2.1, gain: 0.45 * p },
      { freq: 1180, q: 2.4, gain: 0.42 * p },
      { freq: 2250, q: 1.9, gain: 0.34 * p },
    ];
    for (const f of formants) {
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(f.freq * 0.86, t);
      bp.frequency.linearRampToValueAtTime(f.freq * 1.12, t + dur * 0.35);
      bp.frequency.linearRampToValueAtTime(f.freq * 0.92, t + dur);
      bp.Q.value = f.q;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(isKo ? f.gain * 1.35 : f.gain, t);
      src.connect(bp);
      bp.connect(g);
      g.connect(this.master);
      src.start(t);
    }

    // Scattered crowd claps & shouts bursts
    const clapCount = isKo ? 14 : Math.round(5 + p * 7);
    for (let c = 0; c < clapCount; c++) {
      const ct = t + 0.08 + Math.random() * (dur * 0.72);
      const clen = Math.floor(this.ctx.sampleRate * 0.045);
      const cbuf = this.ctx.createBuffer(1, clen, this.ctx.sampleRate);
      const cd = cbuf.getChannelData(0);
      for (let i = 0; i < clen; i++) {
        cd[i] = (Math.random() * 2 - 1) * Math.exp(-i / (clen * 0.25));
      }
      const csrc = this.ctx.createBufferSource();
      csrc.buffer = cbuf;
      const cbp = this.ctx.createBiquadFilter();
      cbp.type = 'bandpass';
      cbp.frequency.value = 1400 + Math.random() * 1400;
      cbp.Q.value = 1.4;
      const cg = this.ctx.createGain();
      cg.gain.value = (0.14 + Math.random() * 0.14) * p;
      csrc.connect(cbp);
      cbp.connect(cg);
      cg.connect(this.master);
      csrc.start(ct);
    }

    // Stadium horn / hype brass fanfare on PERFECT or KO
    if (isKo || p >= 0.92) {
      const notes = isKo ? [293.66, 369.99, 440, 587.33] : [329.63, 440, 554.37];
      notes.forEach((freq, idx) => {
        if (!this.ctx || !this.master) return;
        const o = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        o.type = 'sawtooth';
        const lp = this.ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 1600;
        const st = t + 0.06 + idx * 0.04;
        const ndur = isKo ? 0.75 : 0.42;
        o.frequency.setValueAtTime(freq, st);
        g.gain.setValueAtTime(0.001, st);
        g.gain.linearRampToValueAtTime(0.11, st + 0.05);
        g.gain.exponentialRampToValueAtTime(0.001, st + ndur);
        o.connect(lp);
        lp.connect(g);
        g.connect(this.master);
        o.start(st);
        o.stop(st + ndur + 0.03);
      });
    }
  }

  playSlapSfx(power01: number, isKo = false) {
    if (!this.ctx || !this.master) return;
    const t = this.ctx.currentTime;
    const p = Math.max(0.25, Math.min(1, power01));

    // 1. Explosive dual-layer hand slap whip-crack
    const bufLen = Math.floor(this.ctx.sampleRate * 0.2);
    const buf = this.ctx.createBuffer(1, bufLen, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < bufLen; i++) {
      const env = Math.exp(-i / (bufLen * (0.14 + p * 0.2)));
      data[i] = (Math.random() * 2 - 1) * env;
    }
    const noise = this.ctx.createBufferSource();
    noise.buffer = buf;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1950 + p * 1650, t);
    bp.Q.value = 0.75;
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.85 + p * 0.65, t);
    ng.gain.exponentialRampToValueAtTime(0.001, t + 0.19);
    noise.connect(bp);
    bp.connect(ng);
    ng.connect(this.master);
    noise.start(t);

    // 2. Heavy sub-bass shockwave impact cannon
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(175 + p * 110, t);
    o.frequency.exponentialRampToValueAtTime(28, t + (isKo ? 0.34 : 0.22));
    g.gain.setValueAtTime(0.75 + p * 0.55, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + (isKo ? 0.36 : 0.24));
    o.connect(g);
    g.connect(this.master);
    o.start(t);
    o.stop(t + 0.38);

    // 3. Comic flying launch whoosh + floor bounce thuds on CRITICAL / PERFECT / KO
    if (p >= 0.72 || isKo) {
      const wOsc = this.ctx.createOscillator();
      const wGain = this.ctx.createGain();
      wOsc.type = 'triangle';
      wOsc.frequency.setValueAtTime(isKo ? 1150 : 880, t + 0.04);
      wOsc.frequency.exponentialRampToValueAtTime(220, t + 0.58);
      wGain.gain.setValueAtTime(0.18, t + 0.04);
      wGain.gain.exponentialRampToValueAtTime(0.001, t + 0.6);
      wOsc.connect(wGain);
      wGain.connect(this.master);
      wOsc.start(t + 0.04);
      wOsc.stop(t + 0.62);

      // Stage floor impact thud + secondary bounce
      const thudTimes = p >= 0.92 || isKo ? [0.56, 0.88] : [0.52];
      thudTimes.forEach((delay, idx) => {
        if (!this.ctx || !this.master) return;
        const tt = t + delay;
        const th = this.ctx.createOscillator();
        const tg = this.ctx.createGain();
        th.type = 'sine';
        th.frequency.setValueAtTime(idx === 0 ? 112 : 84, tt);
        th.frequency.exponentialRampToValueAtTime(32, tt + 0.16);
        tg.gain.setValueAtTime(idx === 0 ? 0.62 : 0.32, tt);
        tg.gain.exponentialRampToValueAtTime(0.001, tt + 0.18);
        th.connect(tg);
        tg.connect(this.master);
        th.start(tt);
        th.stop(tt + 0.2);
      });
    }

    // 4. Instant stadium crowd roar & cheer response!
    const tid = window.setTimeout(() => {
      this.sfxTimers.delete(tid);
      this.playCrowdCheer(Math.min(1, p + (isKo ? 0.25 : 0)), isKo);
    }, 90);
    this.sfxTimers.add(tid);
  }

  playArmBurstSfx() {
    if (!this.ctx || !this.master) return;
    const t = this.ctx.currentTime;
    [220, 329.63, 440, 659.25].forEach((freq, idx) => {
      if (!this.ctx || !this.master) return;
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = 'sawtooth';
      const st = t + idx * 0.03;
      o.frequency.setValueAtTime(freq, st);
      o.frequency.exponentialRampToValueAtTime(freq * 1.18, st + 0.22);
      g.gain.setValueAtTime(0.12, st);
      g.gain.exponentialRampToValueAtTime(0.001, st + 0.24);
      o.connect(g);
      g.connect(this.master);
      o.start(st);
      o.stop(st + 0.26);
    });
  }

  playArmPinSfx() {
    if (!this.ctx || !this.master) return;
    const t = this.ctx.currentTime;
    // Heavy table slam thud
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(170, t);
    o.frequency.exponentialRampToValueAtTime(28, t + 0.28);
    g.gain.setValueAtTime(0.82, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
    o.connect(g);
    g.connect(this.master);
    o.start(t);
    o.stop(t + 0.32);
    // Victory bell ring
    [880, 1318.5].forEach((f, idx) => {
      if (!this.ctx || !this.master) return;
      const bo = this.ctx.createOscillator();
      const bg = this.ctx.createGain();
      bo.type = 'triangle';
      bo.frequency.setValueAtTime(f, t + 0.06 + idx * 0.05);
      bg.gain.setValueAtTime(0.24, t + 0.06 + idx * 0.05);
      bg.gain.exponentialRampToValueAtTime(0.001, t + 0.65);
      bo.connect(bg);
      bg.connect(this.master);
      bo.start(t + 0.06 + idx * 0.05);
      bo.stop(t + 0.68);
    });
    const tid = window.setTimeout(() => {
      this.sfxTimers.delete(tid);
      this.playCrowdCheer(0.95, true);
    }, 110);
    this.sfxTimers.add(tid);
  }
}
