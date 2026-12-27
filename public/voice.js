// Turns text into Loki's voice and reports how loud he is, for the lip sync.
const LokiVoice = (() => {
  // voice, tone, speed and range go to the speech engine; the rest shape its sound.
  // pitch: playback speed (lower is deeper and bigger). growl: how much the loudness flutters.
  const PRESETS = {
    classic: { voice: 'en-us+m3', tone: 25, speed: 170, range: 45, pitch: .88, bass: 4, grit: 1.1, growl: .04 },
    gent: { voice: 'en-gb-x-rp+m1', tone: 58, speed: 180, range: 60, pitch: .9, bass: 3, grit: .8, growl: .02 },
    growly: { voice: 'en-us+Storm', tone: 45, speed: 165, range: 45, pitch: .88, bass: 5, grit: 1.8, growl: .1 },
    grandpa: { voice: 'en-us+grandpa', tone: 35, speed: 165, range: 50, pitch: .92, bass: 3, grit: 1, growl: .04 },
    goodboy: { voice: 'en-us+Reed', tone: 45, speed: 170, range: 60, pitch: .96, bass: 3, grit: .8, growl: .02 },
  };
  const FOLDER = new URL('espeak/', document.currentScript.src);

  // The speech engine (eSpeak NG) runs in the page, so nothing typed is sent anywhere.
  let engine;
  function loadEngine() {
    engine ??= import(new URL('espeak-ng.js', FOLDER))
      .then(({ default: start }) => start({ locateFile: file => new URL(file, FOLDER).href }))
      .then(espeak => new espeak.eSpeakNGWorker());
    engine.catch(() => { engine = undefined; }); // try again next time
    return engine;
  }
  async function synthesize(text, p) {
    let worker;
    try {
      worker = await loadEngine();
    } catch (err) {
      console.error(err);
      throw new Error("My voice didn't load. Check your connection and try again.");
    }
    worker.set_voice(p.voice);
    worker.set_pitch(p.tone);
    worker.set_rate(p.speed);
    worker.set_range(p.range);
    const parts = [];
    // Brackets are dropped because the engine can read them as commands.
    worker.synthesize(text.replace(/[\[\]<>]/g, ' '), audio => { if (audio?.length) parts.push(audio); });
    const length = parts.reduce((sum, part) => sum + part.length, 0);
    if (!parts.some(part => part.some(value => Math.abs(value) > 300))) throw new Error("I can't say that one. Try some words.");
    const buffer = ctx.createBuffer(1, length, worker.get_samplerate()), samples = buffer.getChannelData(0);
    let i = 0;
    for (const part of parts) for (const value of part) samples[i++] = value / 32768;
    return buffer;
  }

  let muted = false;
  let ctx, master, analyser, samples, current = null, turn = 0;

  function unlock() { // browsers only allow sound after a click or key press
    ctx ??= new AudioContext();
    if (!analyser) {
      master = node('Gain', { gain: muted ? 0 : 1 });
      master.connect(ctx.destination);
      analyser = ctx.createAnalyser();
      analyser.fftSize = 1024;
      samples = new Float32Array(analyser.fftSize);
    }
    return ctx.resume();
  }
  function gritCurve(amount) {
    const curve = new Float32Array(1025);
    for (let i = 0; i < curve.length; i++) curve[i] = Math.tanh((i / 512 - 1) * amount) / Math.tanh(amount);
    return curve;
  }
  const node = (type, props) => {
    const made = ctx[`create${type}`]();
    for (const [k, v] of Object.entries(props)) made[k] instanceof AudioParam ? made[k].value = v : made[k] = v;
    return made;
  };

  function stop() {
    turn++;
    current?.stop();
    current = null;
  }

  // Resolves true when Loki finishes, or false if something interrupted him.
  async function speak(text, voice, onStart = () => {}) {
    stop();
    const mine = turn, p = PRESETS[voice];
    try {
      await unlock();
      const buffer = await synthesize(text, p);
      if (mine !== turn) return false;

      const source = node('BufferSource', { buffer, playbackRate: p.pitch });
      // The voices differ in loudness, so bring them all to the same peak.
      const peak = buffer.getChannelData(0).reduce((max, s) => Math.max(max, Math.abs(s)), 0);
      const trim = node('Gain', { gain: Math.min(6, .8 / (peak || 1)) });
      source.connect(trim);
      const growl = node('Gain', { gain: 1 - p.growl });
      const flutter = node('Oscillator', { type: 'triangle', frequency: 31 });
      const depth = node('Gain', { gain: p.growl });
      flutter.connect(depth).connect(growl.gain);
      trim.connect(analyser); // measured before effects so the jaw follows the words
      trim.connect(node('BiquadFilter', { type: 'highpass', frequency: 55 }))
        .connect(node('BiquadFilter', { type: 'lowshelf', frequency: 190, gain: p.bass }))
        .connect(node('WaveShaper', { curve: gritCurve(p.grit), oversample: '2x' }))
        .connect(growl)
        .connect(node('BiquadFilter', { type: 'peaking', frequency: 2800, Q: .8, gain: 5 }))
        .connect(node('BiquadFilter', { type: 'lowpass', frequency: 9500 }))
        .connect(node('DynamicsCompressor', { threshold: -20, ratio: 5 }))
        .connect(node('Gain', { gain: .8 }))
        .connect(master);

      current = source;
      onStart();
      await new Promise(done => { source.onended = done; flutter.start(); source.start(); });
      flutter.stop();
      if (mine !== turn) return false;
      current = null;
      return true;
    } catch (err) {
      if (mine !== turn) return false;
      throw err;
    }
  }

  function level() { // 0 is silent, 1 is loud
    if (!current) return 0;
    analyser.getFloatTimeDomainData(samples);
    const rms = Math.sqrt(samples.reduce((sum, s) => sum + s * s, 0) / samples.length);
    return Math.min(1, Math.max(0, rms - .012) * 6);
  }

  async function tone(notes, volume = .15) { // [start Hz, end Hz, start time, length]
    await unlock();
    for (const [from, to, at, length] of notes) {
      const osc = node('Oscillator', { type: 'square' }), gain = node('Gain', { gain: 0 }), t = ctx.currentTime + at;
      osc.frequency.setValueAtTime(from, t);
      osc.frequency.exponentialRampToValueAtTime(to, t + length);
      gain.gain.setValueAtTime(volume, t);
      gain.gain.exponentialRampToValueAtTime(.001, t + length);
      osc.connect(node('BiquadFilter', { type: 'lowpass', frequency: 3200 })).connect(gain).connect(master);
      osc.start(t);
      osc.stop(t + length);
    }
  }
  const squeak = () => tone([[700, 1500, 0, .13], [1400, 620, .15, .17]]);
  const ring = () => tone(Array.from({ length: 14 }, (_, i) => [i % 2 ? 950 : 760, i % 2 ? 950 : 760, i * .05, .06]), .08);

  async function crunch() { // a few short bursts of noise
    await unlock();
    const buffer = ctx.createBuffer(1, ctx.sampleRate * .09, ctx.sampleRate), data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 3;
    for (const at of [0, .24, .48, .72]) {
      const burst = node('BufferSource', { buffer });
      burst.connect(node('BiquadFilter', { type: 'bandpass', frequency: 1300 + Math.random() * 900, Q: .7 }))
        .connect(node('Gain', { gain: at ? .5 : .9 })).connect(master);
      burst.start(ctx.currentTime + at);
    }
  }
  async function fart() {
    await unlock();
    const t = ctx.currentTime, end = t + 1.1;
    const buzz = node('Oscillator', { type: 'sawtooth' }), wobble = node('Oscillator', { type: 'square', frequency: 23 });
    const wobbleDepth = node('Gain', { gain: 22 }), gain = node('Gain', { gain: 0 });
    for (const [hz, at] of [[95, 0], [125, .2], [78, .55], [105, .8], [55, 1.1]]) buzz.frequency.linearRampToValueAtTime(hz, t + at);
    for (const [volume, at] of [[0, 0], [.5, .04], [.38, .45], [.5, .7], [.001, 1.1]]) gain.gain.linearRampToValueAtTime(volume, t + at);
    wobble.connect(wobbleDepth).connect(buzz.frequency);
    buzz.connect(node('BiquadFilter', { type: 'lowpass', frequency: 620, Q: 3 })).connect(gain).connect(master);
    for (const osc of [buzz, wobble]) { osc.start(t); osc.stop(end); }
  }
  // Browsers stay silent until the page has been clicked or typed in once.
  const ready = () => ctx?.state === 'running' || (navigator.userActivation?.hasBeenActive ?? false);

  function mute(on) {
    muted = on;
    if (master) master.gain.value = on ? 0 : 1;
  }

  loadEngine().catch(() => {}); // start early so his first words come quickly
  return { speak, stop, level, squeak, ring, crunch, fart, ready, mute, unlock };
})();
