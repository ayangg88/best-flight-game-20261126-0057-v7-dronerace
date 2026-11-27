// Synthesised sound: no audio files, everything is built with WebAudio on the
// first user gesture. A prop hum whose pitch follows the throttle, wind that
// rises with speed, and short blips for gates, laps, boosts and crashes.

export function createAudio() {
  let ctx = null;
  let master = null;
  let humOscA = null;
  let humOscB = null;
  let humGain = null;
  let windSrc = null;
  let windGain = null;
  let windFilter = null;
  let muted = false;
  let started = false;

  function ensure() {
    if (started) return;
    started = true;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.5;
      master.connect(ctx.destination);

      // Prop hum: two detuned saws through a low-pass, the quad's buzz.
      humOscA = ctx.createOscillator();
      humOscA.type = 'sawtooth';
      humOscA.frequency.value = 82;
      humOscB = ctx.createOscillator();
      humOscB.type = 'sawtooth';
      humOscB.frequency.value = 86;
      const humFilter = ctx.createBiquadFilter();
      humFilter.type = 'lowpass';
      humFilter.frequency.value = 420;
      humGain = ctx.createGain();
      humGain.gain.value = 0;
      humOscA.connect(humFilter);
      humOscB.connect(humFilter);
      humFilter.connect(humGain);
      humGain.connect(master);
      humOscA.start();
      humOscB.start();

      // Wind: looped noise through a band-pass, louder and brighter at speed.
      const len = ctx.sampleRate * 2;
      const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < len; i += 1) data[i] = Math.random() * 2 - 1;
      windSrc = ctx.createBufferSource();
      windSrc.buffer = buffer;
      windSrc.loop = true;
      windFilter = ctx.createBiquadFilter();
      windFilter.type = 'bandpass';
      windFilter.frequency.value = 500;
      windFilter.Q.value = 0.6;
      windGain = ctx.createGain();
      windGain.gain.value = 0;
      windSrc.connect(windFilter);
      windFilter.connect(windGain);
      windGain.connect(master);
      windSrc.start();
    } catch {
      ctx = null;
    }
  }

  function blip(freq, dur, type, vol, slideTo) {
    if (!ctx || muted) return;
    const osc = ctx.createOscillator();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, ctx.currentTime + dur);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(vol || 0.2, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
    osc.connect(gain);
    gain.connect(master);
    osc.start();
    osc.stop(ctx.currentTime + dur + 0.02);
  }

  function thud() {
    if (!ctx || muted) return;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(120, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(32, ctx.currentTime + 0.3);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.5, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
    osc.connect(gain);
    gain.connect(master);
    osc.start();
    osc.stop(ctx.currentTime + 0.4);
  }

  return {
    get muted() {
      return muted;
    },
    unlock() {
      ensure();
      if (ctx && ctx.state === 'suspended') ctx.resume();
    },
    toggleMute() {
      muted = !muted;
      if (master) master.gain.value = muted ? 0 : 0.5;
      return muted;
    },
    // Called every frame while racing: hum pitch + wind follow the drone.
    update(speed01, throttle01, boosting) {
      if (!ctx || muted) return;
      const t = ctx.currentTime;
      const base = 70 + throttle01 * 90 + (boosting ? 40 : 0);
      humOscA.frequency.setTargetAtTime(base, t, 0.05);
      humOscB.frequency.setTargetAtTime(base * 1.05, t, 0.05);
      humGain.gain.setTargetAtTime(0.05 + throttle01 * 0.06, t, 0.08);
      windGain.gain.setTargetAtTime(speed01 * speed01 * 0.16, t, 0.1);
      windFilter.frequency.setTargetAtTime(350 + speed01 * 1400, t, 0.1);
    },
    idle() {
      if (!ctx || muted) return;
      const t = ctx.currentTime;
      humGain.gain.setTargetAtTime(0, t, 0.1);
      windGain.gain.setTargetAtTime(0, t, 0.1);
    },
    gate() {
      blip(880, 0.12, 'sine', 0.22);
      setTimeout(() => blip(1318, 0.16, 'sine', 0.2), 70);
    },
    miss() {
      blip(220, 0.25, 'square', 0.12, 160);
    },
    crash() {
      thud();
      blip(90, 0.3, 'sawtooth', 0.2, 50);
    },
    boost() {
      blip(300, 0.35, 'sine', 0.16, 900);
    },
    pad() {
      blip(523, 0.1, 'sine', 0.18);
      setTimeout(() => blip(784, 0.14, 'sine', 0.18), 80);
    },
    count(final) {
      blip(final ? 1320 : 660, final ? 0.3 : 0.14, 'sine', 0.22);
    },
    lap() {
      [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => blip(f, 0.16, 'sine', 0.2), i * 90));
    },
    finish() {
      [523, 659, 784, 1046, 1318].forEach((f, i) => setTimeout(() => blip(f, 0.22, 'sine', 0.2), i * 110));
    },
  };
}
