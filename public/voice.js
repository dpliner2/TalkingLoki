// Turns text into Loki's voice and reports how loud he is, for the lip sync.
const LokiVoice = (() => {
  // mix: which of the model's voices to blend, adding up to 1. speed: how fast he talks.
  // pitch: playback speed (lower is deeper, bigger and slower). growl: how much the loudness flutters.
  const PRESETS = {
    classic: { mix: { otis: 1 }, speed: 1.05, pitch: .76, bass: 4, grit: 1.1, growl: .04 },
    gent: { mix: { vincent: 1 }, speed: 1, pitch: .78, bass: 3, grit: .8, growl: 0 },
    growly: { mix: { otis: 1 }, speed: 1.2, pitch: .68, bass: 4, grit: 1.8, growl: .12 },
    grandpa: { mix: { otis: .6, edith: .4 }, speed: 1, pitch: .72, bass: 3, grit: .8, growl: .06 },
    goodboy: { mix: { danny: 1 }, speed: 1, pitch: .85, bass: 3, grit: .8, growl: 0 },
  };
  const GAP = .12; // seconds between sentences

  // Speech is made in the page by speech/worker.js, so nothing typed is sent anywhere.
  const script = new URL('speech/worker.js', document.currentScript.src);
  const OFFLINE = "My voice didn't load. Check your connection and try again.";
  const UNABLE = "My voice won't start on this device.";
  const PATIENCE = 45000; // ms without a word from the worker before giving up on it
  let worker, loaded = false, listener = null, requests = 0, percent = 0, watchdog;
  let watch = () => {};
  const warming = () => percent < 100 ? `Hang on, warming up my voice... ${percent}%` : 'Almost ready...';
  function startWorker() {
    if (worker) return;
    worker = new Worker(script, { type: 'module' });
    percent = 0;
    const fail = err => {
      console.error('Speech failed to load:', err);
      clearTimeout(watchdog);
      worker.terminate();
      worker = undefined; // start afresh next time
      loaded = false;
      listener?.({ error: err, message: /fetch|load|network|kitten|: \d{3}/i.test(err) ? OFFLINE : `${UNABLE} (${String(err).slice(0, 80)})` });
    };
    // Phones can quietly kill or freeze a worker, which looks the same as it being slow.
    watch = () => {
      clearTimeout(watchdog);
      watchdog = setTimeout(() => {
        if (loaded && !listener) return; // he was interrupted, so there's nothing to wait for
        fail(loaded ? 'stuck speaking' : percent < 100 ? 'stuck downloading' : 'stuck starting');
      }, PATIENCE);
    };
    watch();
    worker.onerror = event => fail(event.message);
    worker.onmessage = ({ data }) => {
      if (data.ready || (data.id === requests && (data.done || data.error))) clearTimeout(watchdog);
      else watch();
      if (data.ready) {
        loaded = true;
        listener?.({ status: 'Let me think...' });
        if (listener) watch();
      } else if ('percent' in data) {
        percent = data.percent;
        listener?.({ status: warming() });
      } else if (data.failed) fail(data.failed);
      else if (data.id === requests) listener?.(data);
    };
  }

  let muted = false;
  let ctx, master, analyser, samples, playing = [], turn = 0;

  function unlock() { // browsers only allow sound after a click or key press
    if (navigator.audioSession) navigator.audioSession.type = 'playback'; // or an iPhone's silent switch mutes him
    ctx ??= new AudioContext();
    if (!analyser) {
      master = node('Gain', { gain: muted ? 0 : 1 });
      master.connect(ctx.destination);
      analyser = ctx.createAnalyser();
      analyser.fftSize = 1024;
      samples = new Float32Array(analyser.fftSize);
    }
    if (ctx.state === 'running') return;
    // Phones can leave this waiting for a tap, so never let it hold up the game. Sound starts at the next tap.
    return Promise.race([ctx.resume().catch(() => {}), new Promise(next => setTimeout(next, 500))]);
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
    listener?.({ stopped: true });
    listener = null;
    for (const source of playing) source.stop();
    playing = [];
  }

  // Everything between the raw voice and the speakers.
  function effects(p) {
    const input = node('Gain', { gain: 1 });
    const growl = node('Gain', { gain: 1 - p.growl });
    const flutter = node('Oscillator', { type: 'triangle', frequency: 31 });
    flutter.connect(node('Gain', { gain: p.growl })).connect(growl.gain);
    flutter.start();
    input.connect(analyser); // measured before effects so the jaw follows the words
    input.connect(node('BiquadFilter', { type: 'highpass', frequency: 55 }))
      .connect(node('BiquadFilter', { type: 'lowshelf', frequency: 190, gain: p.bass }))
      .connect(node('WaveShaper', { curve: gritCurve(p.grit), oversample: '2x' }))
      .connect(growl)
      .connect(node('BiquadFilter', { type: 'peaking', frequency: 2800, Q: .8, gain: 3 }))
      .connect(node('DynamicsCompressor', { threshold: -20, ratio: 5 }))
      .connect(node('Gain', { gain: .8 }))
      .connect(master);
    return { input, end: () => { flutter.stop(); input.disconnect(); } };
  }

  // Resolves true when Loki finishes, or false if something interrupted him.
  async function speak(text, voice, onStart = () => {}, onLoading = () => {}) {
    stop();
    const mine = turn, p = PRESETS[voice];
    await unlock();
    if (mine !== turn) return false;
    startWorker();
    if (!loaded) onLoading(warming());

    const chain = effects(p);
    let nextAt = 0, waiting = 0, made = false;
    try {
      return await new Promise((resolve, reject) => {
        const check = () => { if (made && !waiting) resolve(true); };
        listener = ({ audio, rate, done, error, message, stopped, status }) => {
          if (status) return nextAt || onLoading(status);
          if (stopped) return resolve(false);
          if (error) return reject(new Error(message ?? 'I lost my voice. Try again.'));
          if (done) {
            if (!nextAt) return reject(new Error("I can't say that one. Try some words."));
            made = true;
            return check();
          }
          const buffer = ctx.createBuffer(1, audio.length, rate);
          buffer.copyToChannel(audio, 0);
          const peak = audio.reduce((max, s) => Math.max(max, Math.abs(s)), 0);
          const source = node('BufferSource', { buffer, playbackRate: p.pitch });
          source.connect(node('Gain', { gain: Math.min(6, .8 / (peak || 1)) })).connect(chain.input); // same loudness for every voice
          if (!nextAt) onStart();
          const at = Math.max(ctx.currentTime, nextAt);
          source.start(at);
          nextAt = at + buffer.duration / p.pitch + GAP;
          waiting++;
          playing.push(source);
          source.onended = () => { waiting--; check(); };
        };
        worker.postMessage({ id: ++requests, text: text.replace(/[\[\]<>_]/g, ' '), voice: { mix: p.mix, speed: p.speed } });
        watch();
      });
    } finally {
      chain.end();
      if (mine === turn) { listener = null; playing = []; }
    }
  }

  function level() { // 0 is silent, 1 is loud
    if (!playing.length) return 0;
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
  async function slurp() { // one wet lick, ending in a little smack
    await unlock();
    const t = ctx.currentTime, long = .3;
    const buffer = ctx.createBuffer(1, ctx.sampleRate * long, ctx.sampleRate), data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      const at = i / data.length;
      data[i] = (Math.random() * 2 - 1) * Math.sin(Math.PI * at) ** 1.5 * (.55 + .45 * Math.sin(at * 75 + Math.sin(at * 23) * 3)); // bubbly
    }
    const wet = node('BufferSource', { buffer }), throat = node('BiquadFilter', { type: 'bandpass', Q: 3.5 });
    throat.frequency.setValueAtTime(450 + Math.random() * 120, t);
    throat.frequency.exponentialRampToValueAtTime(2100 + Math.random() * 500, t + long);
    wet.connect(throat).connect(node('Gain', { gain: 1.3 })).connect(master);
    wet.start(t);
    const smack = node('Oscillator', { type: 'sine' }), pop = node('Gain', { gain: 0 }), hit = t + long * .9;
    smack.frequency.setValueAtTime(320, hit);
    smack.frequency.exponentialRampToValueAtTime(1150, hit + .05);
    pop.gain.setValueAtTime(.3, hit);
    pop.gain.exponentialRampToValueAtTime(.001, hit + .06);
    smack.connect(pop).connect(master);
    smack.start(hit);
    smack.stop(hit + .07);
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

  startWorker(); // early, so his first words come quickly
  return { speak, stop, level, squeak, ring, crunch, fart, slurp, ready, mute, unlock };
})();
