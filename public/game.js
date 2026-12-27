(() => {
  const $ = id => document.getElementById(id);
  const scene = $('scene'), form = $('talk'), line = $('line'), voice = $('voice'), bubble = $('bubble');
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const pick = list => list[Math.floor(Math.random() * list.length)];
  const wait = ms => new Promise(done => setTimeout(done, ms));
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

  const POKES = {
    nose: ['Hey! Not the nose.', 'Boop yourself.', 'Ah, ah, achoo!'],
    cucumber: ['My cucumber.', 'Give it back.'],
  };
  const PHONE = ['Yes.', 'No.', 'Ho ho ho!', 'Uuugh.'];
  const SCRATCH = ['Oh yes. Right there.', "That's the spot.", "Don't stop."];
  const YUM = ['Mmm. Another.', 'Delicious.', 'Is that all?', 'Good treat.'];

  let bubbleTimer;
  function show(text, ms) { // with no time given, the bubble stays up
    clearTimeout(bubbleTimer);
    bubble.textContent = text;
    bubble.classList.toggle('long', text.length > 110);
    bubble.classList.remove('quiet');
    if (ms) bubbleTimer = setTimeout(() => bubble.classList.add('quiet'), ms);
  }

  // ---------- Talking ----------
  let action = 0; // each new action cancels the one before it
  function begin() {
    endAct();
    LokiVoice.stop();
    scene.classList.remove('ringing', 'on-phone');
    scene.dataset.state = 'idle';
    bubble.classList.add('quiet');
    return ++action;
  }
  async function say(text, id) {
    scene.dataset.state = 'thinking';
    try {
      const finished = await LokiVoice.speak(text, voice.value, () => { scene.dataset.state = 'talking'; show(text); }, () => show('Hang on, warming up my voice...'));
      if (finished) show(text, 1800);
    } catch (err) {
      if (id === action) show(err.message, 5000);
    } finally {
      if (id === action) scene.dataset.state = 'idle';
    }
  }
  form.addEventListener('submit', event => {
    event.preventDefault();
    const id = begin(), text = line.value.trim();
    if (!text) { show('Type something for me to say.', 3500); line.focus(); return; }
    line.select(); // typing again replaces the old line
    say(text, id);
  });

  // ---------- Things he does by himself ----------
  let act = null, quietSince = performance.now();
  function startAct(name) {
    act = { name, start: performance.now() };
    scene.dataset.act = name;
  }
  function endAct() {
    act = null;
    delete scene.dataset.act;
    quietSince = performance.now();
  }
  async function mutter(text, id) { // speaks if the browser allows sound yet, otherwise just the bubble
    if (LokiVoice.ready()) return say(text, id);
    show(text, 2400);
    await wait(1500);
  }
  const ACTS = {
    async fart(id) {
      await wait(500);
      if (id !== action) return;
      if (LokiVoice.ready()) LokiVoice.fart();
      await wait(2000);
      if (id === action) await mutter(pick(["Wasn't me.", 'Excuse me.', 'Oh, that is a bad one.']), id);
      await wait(1800);
    },
    async grumpy(id) { // he lies down once he has said it
      await mutter("I'm grumpy.", id);
      if (id !== action) return;
      startAct('lie');
      await wait(7000);
    },
    async beg(id) {
      await wait(1300);
      if (id === action) await mutter(pick(['Please? Just one bite.', 'Are you going to eat that?', 'I have never been fed. Ever.']), id);
      await wait(2600);
    },
    tilt: () => wait(4800),
    lick: () => wait(3300),
  };
  async function perform(name) {
    const id = begin();
    startAct(name);
    await ACTS[name](id);
    if (id === action) endAct();
  }
  // Shuffled like a deck of cards, so he does everything once before repeating.
  (async function wander() {
    let deck = [], previous;
    for (;;) {
      const pause = 5000 + Math.random() * 5000;
      do await wait(250);
      while (performance.now() - quietSince < pause);
      if (!deck.length) {
        deck = Object.keys(ACTS).map(name => [Math.random(), name]).sort((a, b) => a[0] - b[0]).map(pair => pair[1]);
        if (deck.at(-1) === previous) deck.reverse();
      }
      previous = deck.pop();
      await perform(previous);
    }
  })();

  // ---------- Nose, cucumber and phone ----------
  function hit(name) {
    const cls = `hit-${name}`;
    scene.classList.remove(cls);
    void scene.getBoundingClientRect(); // restart the animation on rapid pokes
    scene.classList.add(cls);
    setTimeout(() => scene.classList.remove(cls), 550);
  }
  async function phoneCall(id) {
    scene.dataset.state = 'thinking';
    scene.classList.add('ringing');
    LokiVoice.ring();
    await wait(850);
    if (id !== action) return;
    scene.classList.replace('ringing', 'on-phone');
    await wait(400);
    if (id !== action) return;
    await say(pick(PHONE), id);
    await wait(350);
    if (id === action) scene.classList.remove('on-phone');
  }
  async function poke(kind) {
    const id = begin();
    if (kind === 'phone') return phoneCall(id);
    hit(kind);
    if (kind === 'cucumber') {
      LokiVoice.squeak();
      await wait(420);
      if (id !== action) return;
    }
    say(pick(POKES[kind]), id);
  }

  // ---------- Scratch spot: every tap adds energy, and only #kickLeg kicks ----------
  let itch = 0, lastTap = 0, streak = 0;
  function scratch() {
    endAct();
    const now = performance.now();
    streak = now - lastTap < 900 ? streak + 1 : 1;
    lastTap = now;
    itch = Math.min(1, itch + .4);
    if (streak % 8 === 0 && scene.dataset.state === 'idle' && !held) say(pick(SCRATCH), begin());
  }
  function touch(target) {
    const spot = target.closest('.poke');
    if (spot) poke(spot.dataset.poke);
    else if (target.closest('#loki')) scratch();
  }
  scene.addEventListener('click', event => touch(event.target));
  scene.addEventListener('keydown', event => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    if (!event.repeat) touch(event.target);
  });

  // ---------- Treat ----------
  const treat = $('treat'), treatButton = $('treatButton'), mouthSpot = $('mouthSpot');
  let held = null; // { x, y, pointer, moved, since } while a treat is out
  let chewUntil = 0;
  function moveTreat(x, y) {
    held.x = x; held.y = y;
    treat.style.transform = `translate(${x}px, ${y}px)`;
  }
  function grab(x, y, pointer) {
    endAct();
    treat.getAnimations().forEach(a => a.cancel());
    held = { x, y, pointer, startX: x, startY: y, moved: false, since: 0 };
    moveTreat(x, y);
    treat.style.visibility = 'visible';
    document.body.classList.add('holding');
  }
  function letGo() {
    held = null;
    document.body.classList.remove('holding');
  }
  function mouth() {
    const box = mouthSpot.getBoundingClientRect();
    return { x: box.x + box.width / 2, y: box.y + box.height / 2, rx: box.width / 2, ry: box.height / 2 };
  }
  function overMouth() {
    const m = mouth();
    return ((held.x - m.x) / m.rx) ** 2 + ((held.y - m.y) / m.ry) ** 2 <= 1;
  }
  async function bite() {
    const { x, y } = held, m = mouth(), id = begin();
    letGo();
    treat.style.visibility = 'hidden';
    chewUntil = performance.now() + 1000;
    LokiVoice.crunch();
    for (let i = 0; i < 9; i++) {
      const crumb = document.createElement('i');
      crumb.className = 'crumb';
      crumb.style.left = `${(x + m.x) / 2}px`;
      crumb.style.top = `${(y + m.y) / 2}px`;
      document.body.append(crumb);
      const dx = (Math.random() - .5) * 130;
      crumb.animate([{ transform: 'none' }, { transform: `translate(${dx * .6}px, ${-20 - Math.random() * 25}px)`, offset: .3 }, { transform: `translate(${dx}px, 130px) rotate(200deg)`, opacity: 0 }],
        { duration: 700 + Math.random() * 300, easing: 'ease-in' }).onfinish = () => crumb.remove();
    }
    await wait(1050);
    if (id === action && !held) say(pick(YUM), id);
  }
  function putBack() {
    const { x, y, moved } = held, b = treatButton.getBoundingClientRect();
    letGo();
    treat.animate([{ transform: `translate(${x}px, ${y}px)` }, { transform: `translate(${b.x + b.width / 2}px, ${b.y + b.height / 2}px) scale(.5)` }], { duration: 260, easing: 'ease-in' })
      .onfinish = () => { if (!held) treat.style.visibility = 'hidden'; };
    if (!moved) show('Drag the treat to my mouth!', 3000);
  }
  treatButton.addEventListener('pointerdown', event => {
    if (event.button !== 0 || held) return;
    treatButton.setPointerCapture(event.pointerId);
    grab(event.clientX, event.clientY, event.pointerId);
  });
  treatButton.addEventListener('pointermove', event => {
    if (held?.pointer !== event.pointerId) return;
    if (Math.hypot(event.clientX - held.startX, event.clientY - held.startY) > 8) held.moved = true;
    moveTreat(event.clientX, event.clientY);
  });
  treatButton.addEventListener('pointerup', event => {
    if (held?.pointer === event.pointerId) overMouth() ? bite() : putBack();
  });
  for (const type of ['pointercancel', 'lostpointercapture']) {
    treatButton.addEventListener(type, event => { if (held?.pointer === event.pointerId) putBack(); });
  }
  // From the keyboard, the treat floats up to him by itself.
  treatButton.addEventListener('click', async event => {
    if (event.detail !== 0 || held) return;
    const b = treatButton.getBoundingClientRect(), x = b.x + b.width / 2, y = b.y + b.height / 2;
    grab(x, y, 'keyboard');
    const mine = held, start = performance.now();
    while (held === mine) {
      const t = Math.min(1, (performance.now() - start) / 900), m = mouth();
      moveTreat(x + (m.x - x) * t, y + (m.y - y) * t);
      await wait(16);
    }
  });
  for (const type of ['pointerup', 'touchend', 'click', 'keydown']) addEventListener(type, () => LokiVoice.unlock()); // phones differ in which of these allows sound

  // ---------- Settings ----------
  try { voice.value = localStorage.getItem('loki-voice') || 'classic'; } catch {}
  if (!voice.value) voice.value = 'classic';
  voice.addEventListener('change', () => {
    try { localStorage.setItem('loki-voice', voice.value); } catch {}
    say('Hello. I am Loki.', begin());
  });
  $('sound').addEventListener('click', event => {
    const on = event.currentTarget.getAttribute('aria-pressed') !== 'true';
    event.currentTarget.setAttribute('aria-pressed', on);
    event.currentTarget.textContent = on ? 'Sound on' : 'Sound off';
    LokiVoice.mute(!on);
  });

  // ---------- Animation ----------
  const jaw = $('jaw'), head = $('head'), loki = $('loki'), beard = $('beard'), tag = $('tag'), kickLeg = $('kickLeg'), kickShin = $('kickShin'), tail = $('tail'), brows = $('browShapes'), browL = $('browL'), browR = $('browR'), tongue = $('tongue'), collar = $('collar'), saddleBox = $('saddleBox'), chestBox = $('chestBox');
  const legs = ['legL', 'legR'].map(id => ({ column: $(id).querySelector('.legColumn'), paw: $(id).querySelector('.legPaw') }));
  const eyes = [['eyeL', 446], ['eyeR', 554]].map(([id, x]) => ({ el: $(id), x, iris: $(id).querySelector('.iris'), white: $(id).querySelector('.white'), lid: $(id).querySelector('.lid'), lookX: 0, lookY: 0 }));
  let open = 0, sway = 0, big = 0, lid = 0, blinkUntil = 0, leanX = 0, lie = 0, beg = 0, cross = 0, cock = 0, last = performance.now();
  // Eases at the same speed on any screen refresh rate.
  const ease = (from, to, speed, dt) => from + (to - from) * (1 - Math.exp(-speed * dt));

  function frame(now) {
    const dt = Math.min(.05, (now - last) / 1000), t = now / 1000, move = calm.matches ? 0 : 1;
    last = now;

    // Being busy in any way puts off the next thing he does by himself.
    if (held || itch || document.hidden || scene.dataset.state !== 'idle' || scene.matches('.ringing, .on-phone')) quietSince = now;
    const doing = act?.name, actTime = act ? (now - act.start) / 1000 : 0;
    lie = ease(lie, doing === 'lie' ? 1 : 0, 4, dt);
    beg = ease(beg, doing === 'beg' ? 1 : 0, 6, dt);
    cross = ease(cross, doing === 'grumpy' || doing === 'lie' ? 1 : 0, 8, dt);
    cock = ease(cock, doing === 'tilt' ? clamp(Math.sin(actTime * 3.9) * 2.5, -1, 1) * 17 : 0, 9, dt);
    const straining = doing === 'fart' && actTime < 1.6, licking = doing === 'lick' && actTime < 3;

    // He opens up only while the treat is over his mouth, then snaps.
    if (held) {
      if (overMouth()) {
        held.since ||= now;
        if (now - held.since > 170) bite();
      } else held.since = 0;
    }
    const chewing = now < chewUntil;
    const want = held?.since ? 1 : chewing ? Math.max(0, Math.sin((chewUntil - now) / 1000 * 26)) * .4 : licking ? .45 : LokiVoice.level();
    open = ease(open, want, want > open ? 40 : 20, dt);
    if (open < .004) open = 0;
    sway = ease(sway, open, 8, dt);

    // Eyes go huge the moment a treat is grabbed, and track it.
    const state = scene.dataset.state, thinking = state === 'thinking';
    big = ease(big, held ? 1 : doing === 'beg' ? .8 : 0, held ? 28 : 9, dt);
    itch = Math.max(0, now - lastTap > 350 ? itch - dt * 1.6 : itch);
    lid = ease(lid, held ? 0 : now < blinkUntil ? 1 : itch > .3 || chewing || straining ? .5 : cross * .42, 35, dt);
    const toLocal = held && head.getScreenCTM().inverse();
    const target = held ? new DOMPoint(held.x, held.y).matrixTransform(toLocal)
      : doing === 'beg' ? { x: 744, y: 420 } : doing === 'fart' && !straining ? { x: 760, y: 700 } : null;
    for (const eye of eyes) {
      let x = thinking ? 2 : 0, y = thinking ? -4 : 0;
      if (target) {
        const dx = target.x - eye.x, dy = target.y - 237, far = Math.hypot(dx, dy) || 1, reach = Math.min(6.5, far / 12);
        x = dx / far * reach; y = dy / far * reach;
      }
      eye.lookX = ease(eye.lookX, x, 30, dt);
      eye.lookY = ease(eye.lookY, y, 30, dt);
      eye.el.setAttribute('transform', `translate(${eye.x} 237) scale(${(1 + big * .6).toFixed(3)})`);
      eye.iris.setAttribute('transform', `translate(${eye.lookX.toFixed(2)} ${eye.lookY.toFixed(2)})`);
      eye.white.setAttribute('opacity', big.toFixed(2));
      eye.lid.setAttribute('transform', `translate(0 ${(lid * 52 - 54).toFixed(1)})`);
    }
    brows.setAttribute('transform', `translate(0 ${(-big * 22 + cross * 12).toFixed(1)})`);
    browL.setAttribute('transform', `rotate(${(cross * 20).toFixed(1)} 446 195)`);
    browR.setAttribute('transform', `rotate(${(-cross * 20).toFixed(1)} 554 195)`);

    // The tongue starts hanging down and sweeps up past his nose.
    tongue.setAttribute('visibility', licking ? 'visible' : 'hidden');
    if (licking) {
      const stroke = Math.floor(actTime * 9 / (2 * Math.PI)); // one slurp as each upward lick starts
      if (stroke !== act.stroke && actTime < 2.7 && LokiVoice.ready()) LokiVoice.slurp();
      act.stroke = stroke;
      const out = Math.min(1, actTime * 6, (3 - actTime) * 6);
      tongue.setAttribute('transform', `translate(${(500 + Math.sin(actTime * 5) * 7).toFixed(1)} ${(424 + open * 12).toFixed(1)}) scale(${out.toFixed(2)} ${(Math.cos(actTime * 9) * out).toFixed(3)})`);
    }

    // Posture: front legs shorten to lie down, or lift into dangling paws to beg.
    const paddle = move * Math.sin(t * 9) * 9 * beg;
    legs.forEach(({ column, paw }, i) => {
      const top = 590 + 300 * lie, bottom = 985 - 235 * beg + (i ? paddle : -paddle);
      column.setAttribute('transform', `translate(0 ${top.toFixed(1)}) scale(1 ${((bottom - top) / 395).toFixed(4)}) translate(0 -590)`);
      paw.setAttribute('transform', `translate(0 ${(bottom - 985).toFixed(1)})`);
    });
    const crouch = `translate(500 985) scale(${(1 + lie * .1).toFixed(3)} ${(1 - lie * .52).toFixed(3)}) translate(-500 -985)`;
    saddleBox.setAttribute('transform', crouch);
    chestBox.setAttribute('transform', crouch);
    collar.setAttribute('transform', `translate(0 ${(lie * 325).toFixed(1)})`);
    bubble.style.translate = `0 ${(lie * 350 * unit).toFixed(1)}px`;

    const kick = Math.sin(t * 40) * itch;
    kickLeg.setAttribute('transform', `rotate(${(-itch * 7 + kick * 4).toFixed(2)} 640 810)`);
    kickShin.setAttribute('transform', `rotate(${(-itch * 55 + kick * 32).toFixed(2)} 688 852)`);
    const wag = held || itch > .1 || chewing ? 9 : 2;
    tail.setAttribute('transform', `rotate(${(move * Math.sin(t * (wag > 2 ? 16 : 2)) * wag).toFixed(2)} 650 890)`);

    leanX = ease(leanX, target ? clamp((target.x - 500) / 400, -1, 1) : 0, 8, dt);
    const talking = state === 'talking';
    const tilt = move * (Math.sin(t * .7) * 1.1 + (talking ? Math.sin(t * 3.1) * 1.6 : 0) + (thinking ? 3 : 0) + leanX * 6 + itch * 7 + (straining ? Math.sin(t * 45) * 1.2 : 0)) + cock;
    jaw.setAttribute('transform', `translate(0 ${(open * 60 - 50).toFixed(2)})`);
    beard.setAttribute('transform', `skewX(${(move * (Math.sin(t * 1.3) + Math.sin(t * 7) * sway * 3) * .5).toFixed(2)})`);
    head.style.transform = `translateY(${(-open * 7 * move + lie * 350 - beg * 12).toFixed(2)}px) rotate(${tilt.toFixed(2)}deg)`;
    loki.setAttribute('transform', `translate(0 985) scale(1 ${(1 + move * Math.sin(t * 1.7) * .004).toFixed(4)}) translate(0 -985)`);
    tag.style.transform = `rotate(${(move * (Math.sin(t * 1.7) * 2 + Math.sin(t * 9) * sway * 7) + kick * 5).toFixed(2)}deg)`;
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  (async function fidget() {
    for (;;) {
      await wait(1800 + Math.random() * 3200);
      blinkUntil = performance.now() + 150;
      if (!calm.matches && Math.random() < .4) {
        const ear = pick(['twitchL', 'twitchR']);
        scene.classList.add(ear);
        await wait(460);
        scene.classList.remove(ear);
      }
    }
  })();

  // Frame Loki for the window shape and sit the speech bubble just above his head.
  let unit = 1; // screen pixels per drawing unit
  function fit() {
    const { width, height } = scene.getBoundingClientRect();
    scene.setAttribute('viewBox', width / height < .8 ? '195 -170 610 1270' : '0 -110 1000 1195');
    const top = scene.getScreenCTM(), y = 92 * top.d + top.f - $('stage').getBoundingClientRect().top;
    unit = top.d;
    bubble.style.bottom = `${height - y + 10}px`;
  }
  addEventListener('resize', fit);
  fit();
  show('Scratch me, boop my nose, or give me a treat.', 7000);
})();
