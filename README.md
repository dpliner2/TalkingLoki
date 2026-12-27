# Talking Loki

Type a line and Loki says it. His voice is made inside the page, so nothing you type is sent anywhere.

**Play at home:** double-click `Play Loki.command` (Mac, needs Node.js). Close its Terminal window to stop. Or run `node server.js` and open http://localhost:5170.

**Put it online:** upload the `public` folder to any static web host. There is no server to run.

**Things to do**
- Drag the **Treat** button to his mouth. His eyes follow it, and he bites once it is over his mouth.
- Click or tap him repeatedly to hit his scratch spot and get his back leg kicking.
- Boop his nose, squeak the cucumber, or ring the phone.

Leave him alone for a few seconds and he finds something to do: fart, get grumpy and lie down, beg for a burger, tilt his head or lick the air.

**Tweak it**
- Voices: `PRESETS` in `public/voice.js`. Lower `speed` is slower, lower `pitch` is deeper and slower, and higher `growl` or `grit` is rougher and less clear.
- What he says: `POKES`, `PHONE`, `SCRATCH`, `YUM` and `ACTS` in `public/game.js`.

**Credits:** speech by KittenTTS, ONNX Runtime and eSpeak NG (GNU GPL v3). See `public/speech`.
