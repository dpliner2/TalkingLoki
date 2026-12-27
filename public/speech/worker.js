// Runs in the background so Loki keeps moving while he works out what to say.
// eSpeak NG turns text into phonemes, then the KittenTTS neural model turns those into speech.
import * as ort from './ort.js';
import startEspeak from './espeak/espeak-ng.js';

const here = file => new URL(file, import.meta.url).href;
const STYLES = ['otis', 'vincent', 'danny', 'edith'], ROWS = 510, WIDTH = 256;
const RATE = 24000, LAST_TOKEN = 10;

// eSpeak's spelling of sounds, rewritten in the model's alphabet. Order matters.
const SOUNDS = Object.entries({
  _: '', 'aɪ': 'I', 'aʊ': 'W', 'dʒ': 'ʤ', 'eɪ': 'A', 'tʃ': 'ʧ', 'ɔɪ': 'Y', 'oʊ': 'O', 'əl': 'ᵊl', 'ɚ': 'əɹ', r: 'ɹ', x: 'k', 'ç': 'k',
  'ɐ': 'ə', 'ɬ': 'l', 'ɜːɹ': 'ɜɹ', 'ɜː': 'ɜɹ', 'ɪə': 'iə', 'ː': '', e: 'A', o: 'ɔ', 'ɾ': 'T', 'ʔ': 't', '\u0329': '', '\u0303': '',
});

async function get(file, as) {
  const res = await fetch(here(file));
  if (!res.ok) throw new Error(`${file}: ${res.status}`);
  return res[as]();
}

// The model is most of the download, so its progress stands for the whole.
const MODEL_BYTES = 17364795;
async function getModel() {
  const res = await fetch(here('kitten.onnx'));
  if (!res.ok) throw new Error(`kitten.onnx: ${res.status}`);
  const model = new Uint8Array(MODEL_BYTES), reader = res.body.getReader();
  let size = 0, shown = -1;
  for (let part; !(part = await reader.read()).done; size += part.value.length) {
    model.set(part.value, size);
    const percent = Math.floor(size / MODEL_BYTES * 100);
    if (percent > shown) postMessage({ percent: shown = percent });
  }
  if (size !== MODEL_BYTES) throw new Error('kitten.onnx: download was cut short');
  postMessage({ percent: 100 });
  return model;
}

ort.env.wasm.numThreads = 1; // more threads need special headers most web hosts don't send
ort.env.wasm.wasmPaths = { 'ort-wasm-simd.wasm': here('ort.wasm') };
const ready = Promise.all([
  getModel().then(model => ort.InferenceSession.create(model, { executionProviders: ['wasm'] })),
  get('voices.bin', 'arrayBuffer').then(data => new Float32Array(data)),
  get('vocab.json', 'json'),
  startEspeak({ locateFile: file => here(`espeak/${file}`) }).then(module => {
    const espeak = new module.eSpeakNGWorker();
    espeak.set_voice('en-us');
    return espeak;
  }),
]);

function phonemes(text, espeak) {
  // Punctuation is kept because it shapes the rhythm; split leaves it at odd positions.
  return text.split(/([.,!?;:…—]+)(?=\s|$)/).map((piece, i) => {
    if (i % 2) return `${/[!?]/.exec(piece)?.[0] ?? piece[0]} `;
    if (!piece.trim()) return '';
    let ipa = espeak.synthesize_ipa(piece.trim()).ipa.replace(/\s+/g, ' ').trim();
    for (const [from, to] of SOUNDS) ipa = ipa.replaceAll(from, to);
    return ipa;
  }).join('').trim();
}

// Sentence by sentence, so a long line starts playing before all of it is made.
function sentences(text) {
  const parts = [];
  for (const sentence of text.match(/.+?(?:[.!?…]+(?=\s|$)|$)/g) ?? []) {
    // Very long sentences are cut at commas, or between words if there are none.
    const clauses = sentence.length > 140 ? sentence.match(/[^,;:]+[,;:]*\s*/g) ?? [sentence] : [sentence];
    const pieces = clauses.flatMap(clause => clause.length > 220 ? clause.match(/.{1,200}(?:\s|$)|.{1,200}/g) : [clause]);
    for (const piece of pieces) {
      if (parts.length && parts.at(-1).length + piece.length < 45) parts[parts.length - 1] += piece;
      else parts.push(piece);
    }
  }
  return parts;
}

async function synthesize(text, { mix, speed }) {
  const [model, voices, vocab, espeak] = await ready;
  const spoken = [...phonemes(text, espeak)].map(symbol => vocab[symbol]).filter(id => id !== undefined);
  if (spoken.every(id => id <= 16)) return null; // nothing but punctuation
  const ids = [0, ...spoken, LAST_TOKEN, 0];

  // Each voice has one style per length of text. A mix of voices blends their styles.
  const row = Math.min(ids.length - 1, ROWS - 1), style = new Float32Array(WIDTH);
  for (const [name, share] of Object.entries(mix)) {
    const start = (STYLES.indexOf(name) * ROWS + row) * WIDTH;
    for (let i = 0; i < WIDTH; i++) style[i] += share * voices[start + i];
  }
  const result = await model.run({
    input_ids: new ort.Tensor('int64', BigInt64Array.from(ids, BigInt), [1, ids.length]),
    style: new ort.Tensor('float32', style, [1, WIDTH]),
    speed: new ort.Tensor('float32', [speed], [1]),
  });
  const wave = result[model.outputNames[0]].data, frames = Array.from(result[model.outputNames[1]].data, Number);
  const frame = Math.max(1, Math.round(wave.length / frames.reduce((a, b) => a + b, 0)));
  const audio = wave.slice(0, wave.length - Math.max(0, frames.at(-1) - 1) * frame);
  const fade = Math.min(120, audio.length >> 3);
  for (let i = 0; i < fade; i++) { audio[i] *= i / fade; audio[audio.length - 1 - i] *= i / fade; }
  return audio;
}

let newest = 0, queue = Promise.resolve();
onmessage = ({ data }) => {
  newest = data.id;
  queue = queue.then(() => answer(data)); // the model can only do one thing at a time
};
async function answer({ id, text, voice }) {
  try {
    for (const sentence of sentences(text)) {
      if (id !== newest) return; // he was interrupted
      const audio = await synthesize(sentence, voice);
      if (audio) postMessage({ id, audio, rate: RATE }, [audio.buffer]);
      await new Promise(next => setTimeout(next)); // let an interruption in
    }
    postMessage({ id, done: true });
  } catch (err) {
    postMessage({ id, error: String(err) });
  }
}
ready.then(() => postMessage({ ready: true }), err => postMessage({ failed: String(err) }));
