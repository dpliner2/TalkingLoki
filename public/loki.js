// Grows Loki's fur: hundreds of little curls laid over the flat shapes in index.html.
(() => {
  const $ = id => document.getElementById(id);
  let seed = 20;
  const rand = (a = 0, b = 1) => { // seeded, so he looks the same every time
    seed = (seed * 16807) % 2147483647;
    return a + (b - a) * (seed / 2147483647);
  };
  const n = v => v.toFixed(1);

  // One path per colour keeps the drawing light enough to animate.
  function paint(group, colors, width, strokes) {
    const byColor = colors.map(() => '');
    strokes.forEach(d => { byColor[Math.floor(rand(0, colors.length))] += d; });
    byColor.forEach((d, i) => {
      const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      for (const [k, v] of Object.entries({ d, fill: 'none', stroke: colors[i], 'stroke-width': width, 'stroke-linecap': 'round' })) p.setAttribute(k, v);
      $(group).append(p);
    });
  }
  function curl(x, y, angle, len, bend) {
    const dx = Math.cos(angle), dy = Math.sin(angle), s = rand() < .5 ? -bend : bend;
    const at = (t, side) => `${n(x + dx * len * t - dy * side)} ${n(y + dy * len * t + dx * side)}`;
    return `M${n(x)} ${n(y)}C${at(.35, s)} ${at(.9, s * 1.2)} ${at(1, -s * .3)}`;
  }
  // Curls scattered over a shape, plus a fluffy fringe around its edge.
  function coat(group, shapeId, { count, len, bend, colors, width = 3, fringe = 8, flow = Math.PI / 2, spread = .8, keep = () => true }) {
    const shape = $(shapeId), box = shape.getBBox(), svg = $('scene'), out = [];
    const inside = (x, y) => { const p = svg.createSVGPoint(); p.x = x; p.y = y; return shape.isPointInFill(p); };
    for (let tries = 0; out.length < count && tries < count * 6; tries++) {
      const x = rand(box.x, box.x + box.width), y = rand(box.y, box.y + box.height);
      if (inside(x, y) && keep(x, y)) out.push(curl(x, y, flow + rand(-spread, spread), len * rand(.7, 1.2), bend));
    }
    if (fringe) {
      const total = shape.getTotalLength();
      for (let d = 0; d < total; d += fringe) {
        const a = shape.getPointAtLength(d), b = shape.getPointAtLength(Math.min(d + 1, total));
        let normal = Math.atan2(b.y - a.y, b.x - a.x) + Math.PI / 2;
        if (inside(a.x + Math.cos(normal) * 4, a.y + Math.sin(normal) * 4)) normal += Math.PI;
        if (keep(a.x, a.y)) out.push(curl(a.x - Math.cos(normal) * 5, a.y - Math.sin(normal) * 5, normal + rand(-.7, .7), len * rand(.6, 1), bend));
      }
    }
    paint(group, colors, width, out);
  }
  // Long wispy hair hanging from a line of roots.
  function wisps(group, { count, from, to, y, len, colors, width = 3, bend = 12, fan = .5 }) {
    const out = [];
    for (let i = 0; i < count; i++) {
      const t = rand(), side = t * 2 - 1;
      out.push(curl(from + (to - from) * t, y(side) + rand(-8, 8), Math.PI / 2 - side * fan + rand(-.2, .2), len(side) * rand(.65, 1.15), bend * rand(.5, 1.3)));
    }
    paint(group, colors, width, out);
  }

  const gold = ['#f0bf7c', '#e2a050', '#cc8238', '#f6d197', '#a9602a'];
  const light = ['#efbd7b', '#dd9d54', '#cf8a42', '#e8af69'];
  const dark = ['#3b3535', '#4b4341', '#242020', '#564b46'];

  coat('tailFur', 'tailShape', { count: 90, len: 16, bend: 6, colors: dark, fringe: 5, keep: (x, y) => !(x > 712 && x < 748 && y > 680 && y < 760) });
  coat('saddleFur', 'saddle', { count: 480, len: 18, bend: 7, colors: dark, fringe: 5 });
  coat('chestFur', 'chest', { count: 380, len: 19, bend: 8, colors: ['#d79a53', '#b87430', '#c98a43', '#a96729'], fringe: 0 });
  for (const s of ['L', 'R']) {
    const flow = s === 'L' ? 1.9 : 1.24;
    coat(`hind${s}Fur`, `hind${s}Shape`, { count: 200, len: 18, bend: 7, colors: ['#d9974f', '#b87430', '#c88742', '#e0a45f'], fringe: 5 });
    coat(`shin${s}Fur`, `shin${s}Shape`, { count: 80, len: 17, bend: 7, colors: light, fringe: 6, keep: (x, y) => y < 935 });
    coat(`leg${s}Fur`, `leg${s}Shape`, { count: 240, len: 18, bend: 7, colors: light, fringe: 0, keep: (x, y) => Math.abs(Math.abs(x - 500) - 53) < 40 && y > 612 });
    coat(`ear${s}Fur`, `ear${s}Shape`, { count: 100, len: 15, bend: 5, flow, spread: .5, colors: ['#e0a05a', '#b8702f', '#cc8840', '#a35f26'], fringe: 5, keep: x => s === 'L' ? x < 372 : x > 628 });
  }
  coat('armFur', 'armShape', { count: 220, len: 18, bend: 7, colors: light, fringe: 6 });
  coat('faceFur', 'face', { count: 380, len: 13, bend: 4, colors: ['#f0c081', '#e6ab65', '#d6944c', '#f3ca92'], width: 2.4, fringe: 5,
    keep: (x, y) => !(Math.hypot(Math.abs(x - 500) - 54, y - 240) < 36) });

  // Beard hangs from the jaw; the moustache hangs from the muzzle and hides the corners of the mouth.
  wisps('beardBack', { count: 110, from: 404, to: 596, y: s => 440 - s * s * 40, len: s => 130 - s * s * 36, colors: ['#b8702f', '#cc8238', '#9c5826'], width: 4.5, bend: 15 });
  wisps('beard', { count: 95, from: 436, to: 564, y: s => 474 - s * s * 24, len: s => 90 - s * s * 20, colors: gold, width: 3.5, bend: 15 });
  for (const [from, to, tilt] of [[376, 452, .5], [548, 624, -.5]]) {
    const out = [];
    for (let i = 0; i < 110; i++) out.push(curl(rand(from, to), rand(338, 418), Math.PI / 2 + tilt + rand(-.45, .45), rand(46, 94), rand(9, 21)));
    paint('moustache', gold, 3.5, out);
  }
  // The mop of curls on top of his head.
  const mop = [];
  for (let i = 0; i < 170; i++) {
    const x = rand(402, 598), side = (x - 500) / 98;
    mop.push(curl(x, rand(112, 160) + side * side * 12, -Math.PI / 2 + side * .8 + rand(-.6, .6), rand(18, 44), rand(6, 14)));
  }
  paint('topknot', ['#f3ca92', '#e2a35c', '#cf8a42', '#eeb974'], 3.5, mop);
})();
