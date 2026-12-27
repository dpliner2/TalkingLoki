# Speech engine

Loki's pronunciation comes from [eSpeak NG](https://github.com/espeak-ng/espeak-ng), using the browser build
[@echogarden/espeak-ng-emscripten 0.3.5](https://github.com/echogarden-project/espeak-ng-emscripten).
It is free software under the GNU GPL v3; see `COPYING`.

Changed on 2026-12-27: data for languages other than English was removed, and the file list in
`espeak-ng.js` was updated to match. `tools/trim-espeak.mjs` repeats the change.
