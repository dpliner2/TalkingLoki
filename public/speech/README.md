# Loki's voice

Everything here runs in the visitor's browser. `worker.js` ties it together.

| Files | What | License |
|---|---|---|
| `kitten.onnx`, `voices.bin`, `vocab.json` | [KittenTTS 2 Nano](https://huggingface.co/KittenML/kitten-tts-2-nano), English, int8. `voices.bin` holds four of its voices (Otis, Vincent, Danny, Edith) joined together. | Apache 2.0 |
| `ort.js`, `ort-loader.js`, `ort.wasm` | [ONNX Runtime Web](https://github.com/microsoft/onnxruntime) 1.31.1, files renamed | MIT |
| `espeak/` | [eSpeak NG](https://github.com/espeak-ng/espeak-ng), used only to work out pronunciation | GPL v3 |
