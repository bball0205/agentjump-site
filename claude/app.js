// 頁面互動：全頁共用同一份對話狀態（看板、瀏海、手機、開啟的視窗都讀它），捲動位置決定卡片隊形。
(() => {
  const $ = (id) => document.getElementById(id);
  const I = JSON.parse($('i18n').textContent);
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fine = matchMedia('(hover: hover) and (pointer: fine)').matches;
  const root = document.documentElement;
  const { clamp, smooth, COLOR, INK, mix3 } = window.Space;
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  // 狀態圖示：和 App 看板同一組意思（三角驚嘆號、問號泡泡、閃電、勾、月亮）
  const svg = (d) => `<svg viewBox="0 0 16 16" aria-hidden="true">${d}</svg>`;
  const BOLT = '<path d="M9.600.8 2.800 9.300h4.300L6 15.200l7.200-8.900H8.700z"/>';
  const SYM = {
    block: svg('<path fill-rule="evenodd" d="M8 1.300c.6 0 1 .3 1.300.8l6 10.600c.6 1-.1 2.100-1.200 2.100H1.900c-1.100 0-1.800-1.100-1.200-2.100l6-10.600c.3-.5.7-.8 1.300-.8zM7.100 5.300l.25 4.500h1.300l.25-4.500zM8 10.900a1 1 0 1 0 0 2 1 1 0 0 0 0-2z"/>'),
    ask: svg('<path d="M3.500 1.500h9A2.300 2.300 0 0 1 14.800 3.800v6a2.300 2.300 0 0 1-2.300 2.300H8.300L5 15v-2.900H3.500a2.300 2.300 0 0 1-2.300-2.300v-6a2.300 2.300 0 0 1 2.300-2.300z"/><path class="cut" d="M6.200 5.300C6.300 3.200 9.900 3.300 9.800 5.400 9.800 6.600 8 6.700 8 8M8 9.900v.1"/>'),
    work: svg(BOLT),
    done: svg('<circle cx="8" cy="8" r="7"/><path class="cut" d="m4.900 8.200 2.200 2.300 4-4.700"/>'),
    idle: svg('<path d="M14 10.300A6.500 6.500 0 0 1 6 2a6.500 6.500 0 1 0 8 8.300z"/>'),
  };

  // ---- 共用狀態 ----
  const rows = I.rows.map((r, i) => ({ ...r, phase: ['block', 'ask', 'work', 'work', 'done', 'done', 'idle'][i], at: Date.now() - [1, 4, 6, 2, 9, 23, 41][i] * 6e4, eta: [0, 0, 5, 1e9, 0, 0, 0][i], cmd: 0 }));
  const byId = Object.fromEntries(rows.map((r) => [r.id, r]));
  const subs = []; const emit = () => subs.forEach((f) => f());
  const clock = (t) => new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  const label = (r) => (r.phase === 'ask' ? (r.denied ? I.denied : r.question || I.phase.ask) : I.phase[r.phase]);
  const count = (p) => rows.filter((r) => r.phase === p).length;
  const ask = (r) => r.asks && r.asks[r.cmd % r.asks.length];
  function set(r, phase, extra) { Object.assign(r, { phase, at: Date.now(), denied: false }, extra); emit(); }
  function answer(r, ok) {
    if (ok) { r.cmd++; set(r, 'work', { eta: 7 + Math.random() * 5 }); } else set(r, 'ask', { denied: true });
    space?.kick(0.25);
  }
  let live = false, quiet = 0, opened = null, ticks = 0;
  setInterval(() => {
    if (!live || document.hidden) return; ticks++;
    let ch = false;
    for (const r of rows) if (r.phase === 'work' && r !== opened && (r.eta -= 1) <= 0) { r.phase = 'done'; r.at = Date.now(); ch = true; }
    if (ticks === 8 && byId.r4.phase === 'work') { Object.assign(byId.r4, { phase: 'block', at: Date.now() }); ch = true; }
    quiet = rows.some((x) => x.phase === 'block' && x.service === 'Claude') ? 0 : quiet + 1;   // 隨時留一個可以按「允許」的
    if (quiet > 5) { const r = rows.find((x) => x.asks && x !== opened && x.service === 'Claude' && x.phase !== 'ask'); if (r) { r.phase = 'block'; r.at = Date.now(); ch = true; } quiet = 0; }
    if (!count('work') && ticks % 9 === 0) { const r = rows.find((x) => x.phase === 'done' && x !== opened); if (r) { r.phase = 'work'; r.eta = 9; r.at = Date.now(); ch = true; } }
    if (ch) emit();
  }, 1000);

  // 一張對話卡片：看板、手機、瀏海共用，版面照 App 的卡片（燈號、服務標誌、標題、專案列、狀態膠囊、時間、允許／拒絕）
  function rowView(r) {
    const box = el('div', 'rowbox'), b = el('button', 'row'); box.append(b);
    const main = el('span', 'main'), t = el('span', 't'), ic = el('span', 'ic'); ic.dataset.s = r.service; ic.setAttribute('role', 'img'); ic.setAttribute('aria-label', r.service); t.append(ic, el('span', 'tt', r.title));
    const m = el('span', 'm'); m.append(el('b', '', r.project), el('span', '', r.place));
    if (r.ctx) {
      const c = el('span', 'ctx', r.ctx + '%'), k = el('span', 'cache' + (r.cache <= 10 ? ' low' : '')); c.style.setProperty('--p', r.ctx);
      k.innerHTML = svg(BOLT); k.append(I.cache.replace('#', r.cache)); m.append(c, k);
    }
    main.append(t, m); const side = el('span', 'side'), st = el('span', 'st'), sy = el('span', 'sy'), sx = el('span', 'sx'), tm = el('span', 'tm'); st.append(sy, sx); side.append(st, tm); b.append(el('i', 'dot'), main, side);
    b.addEventListener('click', () => open(r, b));
    const ap = el('div', 'approve'), inner = el('div'), cmd = el('code'), no = el('button', 'no', I.deny), yes = el('button', 'yes', I.allow);
    inner.append(cmd, no, yes); ap.append(inner); box.append(ap);
    no.addEventListener('click', () => answer(r, false)); yes.addEventListener('click', () => answer(r, true));
    let last = '';
    const draw = () => {
      if (last !== r.phase) sy.innerHTML = SYM[r.phase];
      box.dataset.p = r.phase; sx.textContent = label(r); tm.textContent = (r.phase === 'work' ? I.sent : I.stopped).replace('#', clock(r.at));
      const can = r.phase === 'block' && r.service === 'Claude'; box.classList.toggle('can', can); no.disabled = yes.disabled = !can; inner.inert = !can;
      if (can) { cmd.textContent = ''; cmd.append(el('b', '', 'Bash'), ' ' + ask(r)); }
      if (last && last !== r.phase && !reduced) box.animate([{ filter: 'brightness(1.7)' }, { filter: 'none' }], { duration: 700, easing: 'ease-out' });
      last = r.phase;
    };
    subs.push(draw); draw(); return box;
  }
  rows.forEach((r) => $('rows').append(rowView(r)));
  rows.slice(0, 5).forEach((r) => $('phoneRows').append(rowView(r)));
  rows.forEach((r) => $('notchRows').append(rowView(r)));
  const auras = [...document.querySelectorAll('.aura i')];
  const cnodes = ['block', 'ask', 'work', 'done'].map((p) => { const d = el('div'); d.dataset.p = p; const b = el('b'); d.append(b, el('span', '', I.phase[p])); $('counts').append(d); return [p, b]; });
  subs.push(() => {
    cnodes.forEach(([p, b]) => { const n = count(p); if (b.textContent !== String(n)) { b.textContent = n; b.parentNode.classList.toggle('zero', !n); } });
    document.querySelectorAll('.cnt').forEach((c) => {
      const b = c.querySelector('b'), n = String(count(c.dataset.c)); if (b.textContent === n) return; const first = b.textContent === ''; b.textContent = n; c.hidden = n === '0';
      if (!first && !reduced) c.animate([{ transform: 'translateY(-70%) scale(1.5)' }, { transform: 'none' }], { duration: 480, easing: 'cubic-bezier(.2,1.6,.4,1)' });
    });
    // 瀏海背後的光：永遠是現在最急的那個狀態
    const top = ['block', 'ask', 'work', 'done'].find(count); auras.forEach((a) => a.classList.toggle('on', a.dataset.c === top));
    const w = rows.filter((r) => r.phase === 'block'), is = $('island'); is.classList.toggle('on', w.length > 0); is.textContent = w.length ? I.island.replace('#', w.length) : '';
    document.querySelectorAll('.place').forEach((p) => { const r = byId[p.dataset.row]; p.dataset.p = r.phase; p.querySelector('em').textContent = label(r); });
  });
  emit();

  // ---- 跳到對話 ----
  const win = $('win'); let from = null;
  // 用滑鼠或觸控操作時不畫鍵盤焦點框（關掉對話後焦點會回到那一列）；按 Tab 才顯示
  addEventListener('pointerdown', () => { root.dataset.mouse = 1; }, true);
  addEventListener('keydown', (e) => { if (e.key === 'Tab') delete root.dataset.mouse; }, true);
  function open(r, btn) {
    closeNotch(); opened = r; from = btn; paint(r); const a = btn.getBoundingClientRect(); win.showModal(); space?.kick(1);
    if (!reduced) {
      const b = win.getBoundingClientRect();
      win.animate([{ transform: `translate(${a.left + a.width / 2 - b.left - b.width / 2}px,${a.top + a.height / 2 - b.top - b.height / 2}px) scale(${a.width / b.width},${a.height / b.height})`, opacity: 0.2 }, { transform: 'none', opacity: 1 }], { duration: 520, easing: 'cubic-bezier(.16,1.1,.3,1)' });
    }
  }
  function paint(r) {
    win.dataset.p = r.phase; $('winTitle').textContent = r.title; $('winIc').dataset.s = r.service; $('winApp').textContent = r.app;
    const body = $('winBody'); body.className = 'wbody ' + r.look; body.textContent = '';
    body.append(el('p', 'me', r.me)); r.log.forEach((l) => body.append(el('p', l.startsWith('●') || l.startsWith('⎿') ? 'tool' : 'ai', l)));
    const act = $('winAct'); act.textContent = '';
    const btn = (text, cls, f) => { const b = el('button', cls, text); b.addEventListener('click', f); act.append(b); return b; };
    if (r.phase === 'block') { act.append(el('code', '', ask(r))); btn(I.deny, 'no', () => { answer(r, false); paint(r); }); btn(I.allow, 'yes', () => { answer(r, true); paint(r); }).autofocus = true; }
    else if (r.phase === 'ask' && !r.denied) { act.append(el('p', '', r.question || I.ask_default)); (r.options || [I.go_on]).forEach((o) => btn(o, 'opt', () => { body.append(el('p', 'me', o)); set(r, 'work', { eta: 9 }); paint(r); })); }
    else act.append(el('p', 'state', r.denied ? I.denied : I.win[r.phase]));
  }
  const shut = () => { win.close(); };
  win.addEventListener('close', () => { opened = null; from?.focus({ preventScroll: true }); });
  win.addEventListener('click', (e) => { if (e.target === win) shut(); }); $('winClose').addEventListener('click', shut);

  // ---- 瀏海 ----
  // 展開後是整份清單，和 App 一樣。後面的看板同時收掉、整頁變暗，兩側換成瀏海的說明，同一份清單不會出現兩次
  const notch = $('notch'), nbtn = $('notchBtn'); let nt = 0, pt0 = 0, peek = false;
  function setNotch(o) {
    clearTimeout(nt); if (o === peek) return; peek = o; if (o) live = true;
    notch.classList.toggle('open', o); nbtn.setAttribute('aria-expanded', o); $('notchDrop').inert = !o;
    clearTimeout(pt0); root.classList.add('peeking'); void root.offsetWidth; root.classList.toggle('peek', o); if (!o) pt0 = setTimeout(() => root.classList.remove('peeking'), 480);
  }
  function closeNotch() { setNotch(false); }
  $('notchDrop').inert = true;
  nbtn.addEventListener('click', () => setNotch(fine && notch.matches(':hover') ? true : !peek));
  // 和 App 一樣：停一下才展開（只是經過不會彈開），離開 0.3 秒才收
  if (fine) {
    notch.addEventListener('mouseenter', () => { clearTimeout(nt); nt = setTimeout(() => setNotch(true), 90); });
    notch.addEventListener('mouseleave', () => { clearTimeout(nt); nt = setTimeout(closeNotch, 300); });
  }
  document.addEventListener('pointerdown', (e) => { if (!notch.contains(e.target)) closeNotch(); });
  notch.addEventListener('focusout', (e) => { if (e.relatedTarget && !notch.contains(e.relatedTarget)) closeNotch(); });
  $('nBoard').addEventListener('click', () => { closeNotch(); glide(boardY(), 1100); });

  // ---- 捲動 ----
  const hero = $('hero'), statesEl = $('states'), finale = $('install'), chaos = $('chaos'), landed = $('board'), app = $('app');
  const vh = () => innerHeight, top = (n) => n.getBoundingClientRect().top + scrollY;
  let anim = 0;
  function glide(y, ms) {
    cancelAnimationFrame(anim); if (reduced) { scrollTo(0, y); return; }
    const a = scrollY, t0 = performance.now();
    const go = (t) => { const k = clamp((t - t0) / ms), e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2; scrollTo(0, a + (y - a) * e); if (k < 1) anim = requestAnimationFrame(go); };
    anim = requestAnimationFrame(go);
  }
  ['wheel', 'touchstart'].forEach((n) => addEventListener(n, () => cancelAnimationFrame(anim), { passive: true }));
  const boardY = () => vh() * 1.35;
  const jump = () => glide(boardY(), 1700);
  $('jumpBtn').addEventListener('click', jump);
  document.querySelectorAll('a[href^="#"]').forEach((a) => a.addEventListener('click', (e) => {
    const id = a.getAttribute('href').slice(1), n = $(id); if (!n) return; e.preventDefault(); closeNotch();
    glide(id === 'top' ? 0 : id === 'board' ? boardY() : top(n) + (id === 'states' ? 2 : 0), 1100); history.replaceState(null, '', '#' + id);
  }));
  addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setNotch(!peek); if (peek) nbtn.focus({ preventScroll: true }); return; }
    if (e.key === 'Escape' && peek) closeNotch();
    if (e.code === 'Space' && !e.metaKey && !e.ctrlKey && !win.open && scrollY < vh() * 0.6 && !e.target.closest('a,button,input,summary')) { e.preventDefault(); if (!e.repeat) jump(); }
  });

  // ---- 狀態色牆 ----
  const PH = ['block', 'ask', 'work', 'done'], panels = [...document.querySelectorAll('.panel')], lights = [...$('lights').children];
  lights.forEach((b, i) => b.addEventListener('click', () => glide(top(statesEl) + (statesEl.offsetHeight - vh()) * (i + 0.35) / 4, 900)));

  // ---- 開在哪裡 ----
  const places = [...document.querySelectorAll('.place')]; let hoverPlace = null;
  places.forEach((p) => {
    p.addEventListener('click', () => open(byId[p.dataset.row], p));
    if (fine) { p.addEventListener('mouseenter', () => { hoverPlace = p; }); p.addEventListener('mouseleave', () => { hoverPlace = null; }); }
  });

  // ---- 額度：拉一拉看變色（75% 橘、90% 紅，和 App 相同）----
  document.querySelectorAll('.g input').forEach((inp) => {
    const g = inp.closest('.g'), out = g.querySelector('b');
    const draw = () => { g.style.setProperty('--v', inp.value + '%'); out.textContent = inp.value + '%'; g.dataset.l = inp.value >= 90 ? 'hot' : inp.value >= 75 ? 'warn' : ''; };
    inp.addEventListener('input', draw); draw();
  });

  // ---- 手機傾斜 ----
  const hold = $('hold'), phone = $('phone');
  if (fine && !reduced) addEventListener('pointermove', (e) => {
    const r = hold.getBoundingClientRect(); if (r.bottom < 0 || r.top > vh()) return;
    phone.style.transform = `rotateY(${clamp((e.clientX - r.left - r.width / 2) / innerWidth, -0.6, 0.6) * 34}deg) rotateX(${clamp((r.top + r.height / 2 - e.clientY) / innerHeight, -0.6, 0.6) * 16}deg)`;
  }, { passive: true });

  // ---- 拖進資料夾就下載 ----
  const pick = $('pick'), folder = $('folder'); let d = null, moved = false;
  pick.addEventListener('pointerdown', (e) => { if (e.button) return; d = { x: e.clientX, y: e.clientY }; moved = false; pick.setPointerCapture(e.pointerId); pick.classList.add('held'); });
  pick.addEventListener('pointermove', (e) => {
    if (!d) return; const x = e.clientX - d.x, y = e.clientY - d.y; if (Math.hypot(x, y) > 5) moved = true;
    pick.style.transform = `translate(${x}px,${y}px) scale(1.08)`; folder.classList.toggle('over', over());
  });
  const over = () => { const a = pick.getBoundingClientRect(), b = folder.getBoundingClientRect(), x = a.left + a.width / 2, y = a.top + a.height / 2; return x > b.left - 24 && x < b.right + 24 && y > b.top - 24 && y < b.bottom + 24; };
  const drop = (ok) => {
    if (!d) return; d = null; pick.classList.remove('held'); folder.classList.remove('over');
    if (ok && moved && over()) {
      pick.classList.add('in'); $('dropped').textContent = I.dropped; kickFinale = 1; space?.kick(0.9); location.href = pick.href;
      setTimeout(() => { pick.classList.remove('in'); pick.style.transform = ''; }, 2600);
    } else pick.style.transform = '';
  };
  let kickFinale = 0;
  pick.addEventListener('pointerup', () => drop(true)); pick.addEventListener('pointercancel', () => drop(false));
  pick.addEventListener('click', (e) => { if (moved) e.preventDefault(); });

  // ---- 主迴圈 ----
  const canvas = $('space'); let space = null;
  try { space = window.Space.create(canvas, { titles: I.titles, stale: I.stale, reduced }); } catch (e) { console.warn('WebGL', e); }
  if (!space) root.classList.add('nogl');
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); space = null; root.classList.add('nogl'); });
  if (space) {
    const P = space.ptr, mv = (x, y) => { P.x = x; P.y = y; P.on = true; };
    addEventListener('pointermove', (e) => mv(e.clientX, e.clientY), { passive: true });
    addEventListener('touchmove', (e) => mv(e.touches[0].clientX, e.touches[0].clientY), { passive: true });
    document.addEventListener('mouseleave', () => { P.on = false; });
  }
  const reds = space ? space.reds : 5, total = space ? space.count : 72;
  document.querySelectorAll('[data-n]').forEach((n) => { n.textContent = n.dataset.n === 'reds' ? reds : total; });
  let found = 0, huntStart = 0, huntTime = 0, p = 0, kS = 0, build = 0, intro = reduced || scrollY > 100 ? 1 : 0, prev = performance.now(), t = 40, lastY = scrollY, lastW = 0, lastH = 0;
  const score = $('score'), verdict = $('verdict');
  const fill = (s, o) => s.replace(/\{(\w+)\}/g, (_, k) => o[k]);
  const drawScore = () => { score.textContent = ''; for (let i = 0; i < reds; i++) score.append(el('i', i < found ? 'on' : '')); score.append(el('span', '', found === reds ? fill(I.score_all, { s: Math.round(huntTime) }) : fill(I.score, { a: found, b: reds }))); };
  drawScore();
  const islot = $('iconslot');

  function loop(now) {
    const dt = Math.min(0.05, (now - prev) / 1000); prev = now; t += dt;
    const H = vh(), y = scrollY, vel = Math.abs(y - lastY) / Math.max(dt, 0.008) / H; lastY = y;
    if (space && (canvas.clientWidth !== lastW || canvas.clientHeight !== lastH)) { lastW = canvas.clientWidth; lastH = canvas.clientHeight; space.resize(); }
    if (intro < 1) intro = Math.min(1, intro + dt / 2.1);
    const pt = reduced ? (y > H * 0.5 ? 1 : 0) : clamp((y - H * 0.04) / (H * 1.12)); p += (pt - p) * (reduced ? 1 : 1 - Math.exp(-dt * 10)); if (Math.abs(pt - p) < 0.0008) p = pt;
    const sr = statesEl.getBoundingClientRect(), fr = finale.getBoundingClientRect(), hr = hero.getBoundingClientRect();

    const out = smooth(0.06, 0.3, p), inn = smooth(0.9, 0.99, p);
    chaos.style.opacity = 1 - out; chaos.style.transform = `scale(${1 - out * 0.35})`; chaos.inert = p > 0.2; chaos.style.visibility = out >= 1 ? 'hidden' : '';
    landed.style.setProperty('--in', inn); landed.classList.toggle('on', inn > 0.02); landed.inert = inn < 0.5;
    if (p > 0.9) live = true;

    // 色牆
    const run = sr.height - H, kt = clamp(-sr.top / run) * 4, kk = Math.min(3.999, kt), ki = Math.floor(kk), fr_ = kk - ki;
    const wipe = ki < 3 ? smooth(0.72, 1, fr_) : 0, shown = wipe > 0.5 ? ki + 1 : ki;
    if (kS !== shown || !panels[0].dataset.init) { panels.forEach((n, i) => { n.classList.toggle('on', i === shown); n.inert = i !== shown; n.dataset.init = 1; }); lights.forEach((n, i) => n.setAttribute('aria-pressed', i === shown)); kS = shown; }

    const tone = peek ? 'light' : sr.top < 30 && sr.bottom > 30 ? 'dark' : $('places').getBoundingClientRect().top < 30 && $('iphone').getBoundingClientRect().top > 30 ? 'paper' : 'light';
    if (root.dataset.tone !== tone) root.dataset.tone = tone;

    if (places[0].getBoundingClientRect().top < H && places.at(-1).getBoundingClientRect().bottom > 0) {
      let act = hoverPlace;
      if (!act) { let best = 1e9; for (const q of places) { const b = q.getBoundingClientRect(), dd = Math.abs(b.top + b.height / 2 - H * 0.5); if (dd < best) { best = dd; act = q; } } }
      places.forEach((q) => q.classList.toggle('on', q === act));
    }

    const finIn = fr.top < H * 0.62; build += ((finIn ? 1 : 0) - build) * (reduced ? 1 : 1 - Math.exp(-dt * (finIn ? 1.5 : 4))); if (finIn && build > 0.995) build = 1;
    islot.classList.toggle('on', build > 0.93);

    const colors = PH.map((k) => COLOR[k]);
    if (space && !document.hidden) {
      const W = canvas.clientWidth, CH = canvas.clientHeight;
      if (sr.top < H && sr.bottom > 0) {
        const L = lights[Math.min(3, ki + 1)].getBoundingClientRect(), R = Math.hypot(W, CH) * 1.05;
        canvas.style.visibility = '';
        space.frame(t, dt, { mode: 'states', k: shown, tone: colors[shown], lift: H * 0.02 - Math.max(0, sr.top), p: 1, intro: 1, warp: 0,
          bg: { a: colors[ki], b: colors[Math.min(3, ki + 1)], top: INK, split: sr.top, x: L.left + L.width / 2, y: L.top + L.height / 2, r: wipe > 0 ? wipe * R : -9 } });
      } else if (hr.bottom > 0) {
        canvas.style.visibility = '';
        const R = []; if (p > 0.3) for (const n of $('rows').children) { const b = n.getBoundingClientRect(); if (b.width && n.offsetParent) R.push({ x: b.left, y: b.top, w: b.width, h: b.height, r: 12, state: n.dataset.p }); }
        const hunt = p < 0.05 && intro >= 1; if (hunt && space.ptr.on && !huntStart) huntStart = t; if (hunt && huntStart && found < reds) huntTime = t - huntStart;
        const got = space.frame(t, dt, { mode: 'hero', p, rows: R, intro, hunt, warp: Math.max(Math.sin(p * Math.PI) * 0.75 * (p > 0.02 && p < 0.98 ? 1 : 0), (1 - intro) * 0.9, p < 1 ? Math.min(0.3, vel * 0.1) : 0), bg: { a: INK, b: INK, x: 0, y: 0, r: -9 } });
        if (got.length) { found += got.length; drawScore(); verdict.textContent = found === reds ? fill(I.verdict_all, { s: Math.round(huntTime), n: total }) : fill(I.verdict_some, { s: Math.max(1, Math.round(huntTime)), a: found, b: reds }); }
      } else if (fr.top < H) {
        canvas.style.visibility = ''; const s = islot.getBoundingClientRect(); kickFinale *= Math.exp(-dt * 2);
        space.frame(t, dt, { mode: 'finale', slot: { x: s.left, y: s.top, w: s.width }, build, p: 0, intro: 1, warp: (1 - build) * 0.25 * (finIn ? 1 : 0) + kickFinale * 0.4, bg: { a: INK, b: INK, x: 0, y: 0, r: -9 } });
      } else canvas.style.visibility = 'hidden';
    } else if (!space) statesEl.firstElementChild.style.background = `rgb(${colors[shown].map((v) => v * 255).join()})`;
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
  if (location.hash === '#board') scrollTo(0, boardY());
})();
