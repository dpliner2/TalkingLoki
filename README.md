# Talking Loki

Type a line and Loki says it. Everything runs on this Mac; nothing you type leaves it.

**Play:** double-click `Play Loki.command`. Close its Terminal window to stop. (Or run `node server.js` and open http://localhost:5170.)

**Things to do**
- Drag the **Treat** button to his mouth. His eyes follow it, and he bites once it is over his mouth.
- Click or tap him repeatedly to hit his scratch spot and get his back leg kicking.
- Boop his nose, squeak the cucumber, or ring the phone.

Leave him alone for a few seconds and he finds something to do: fart, get grumpy and lie down, beg for a burger, tilt his head or lick the air.

**Tweak it**
- Voice sound: `PRESETS` at the top of `public/voice.js`. A lower `pitch` is deeper; a higher `growl` or `grit` is rougher and less clear.
- Mac voice and speaking speed: `VOICES` in `server.js`. Run `say -v '?'` to list the voices, and restart the game afterward.
- What he says: `POKES`, `PHONE`, `SCRATCH`, `YUM` and `ACTS` in `public/game.js`.

Needs macOS and Node.js.
