// 頁面互動：全頁共用同一份對話狀態（看板、瀏海、手機、開啟的視窗都讀它），捲動位置決定卡片隊形。
(() => {
  const $ = (id) => document.getElementById(id);
  const I = JSON.parse($('i18n').textContent);
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fine = matchMedia('(hover: hover) and (pointer: fine)').matches;
  const root = document.documentElement;
  // 分享預覽圖（site/og.sh 用 ?og 開啟、強制減少動態效果）：停在「視窗全收」那一幕，只留瀏海的燈、引言、大標和四顆膠囊
  const og = /[?&]og(?:[&=]|$)/.test(location.search); if (og) root.classList.add('og');
  const { clamp, smooth } = window.Space;
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const fill = (s, o) => s.replace(/\{(\w+)\}/g, (_, k) => o[k]);
  // 記憶體大小的寫法和 App 相同：不到 1 GB 用 MB，其餘用 GB。卡片上「本機 768 MB」這一段也和 App 一樣，Codex 是整台共用的合計
  const [MB, GB] = root.lang === 'fr' ? [' Mo', ' Go'] : [' MB', ' GB'];
  const mtext = (mb) => (mb < 1000 ? Math.round(mb) + MB : (mb / 1024).toLocaleString(root.lang, { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + GB);
  const where = (r) => r.place + (r.mb ? ' ' + (r.service === 'Codex' ? I.mem.shared.replace('#', mtext(r.mb)) : mtext(r.mb)) : '');
  // 狀態圖示：和 App 看板同一組意思（三角驚嘆號、問號泡泡、閃電、勾、月亮）
  const svg = (d) => `<svg viewBox="0 0 16 16" aria-hidden="true">${d}</svg>`;
  const BOLT = '<path d="M9.600.8 2.800 9.300h4.300L6 15.200l7.200-8.900H8.700z"/>';
  const SYM = {
    block: svg('<path fill-rule="evenodd" d="M8 1.300c.6 0 1 .3 1.300.8l6 10.600c.6 1-.1 2.100-1.200 2.100H1.900c-1.100 0-1.800-1.100-1.200-2.100l6-10.600c.3-.5.7-.8 1.300-.8zM7.100 5.300l.25 4.500h1.300l.25-4.500zM8 10.900a1 1 0 1 0 0 2 1 1 0 0 0 0-2z"/>'),
    ask: svg('<path d="M3.500 1.500h9A2.300 2.300 0 0 1 14.800 3.800v6a2.300 2.300 0 0 1-2.300 2.300H8.300L5 15v-2.900H3.500a2.300 2.300 0 0 1-2.300-2.300v-6a2.300 2.300 0 0 1 2.300-2.300z"/><path class="cut" d="M6.200 5.300C6.300 3.200 9.900 3.300 9.800 5.400 9.800 6.600 8 6.700 8 8M8 9.900v.1"/>'),
    work: svg(BOLT),
    done: svg('<circle cx="8" cy="8" r="7"/><path class="cut" d="m4.900 8.200 2.200 2.300 4-4.700"/>'),
    idle: svg('<path d="M14 10.300A6.500 6.500 0 0 1 6 2a6.500 6.500 0 1 0 8 8.300z"/>'),
    off: svg('<path d="m3.500 3.500 9 9m0-9-9 9" fill="none" stroke="currentColor" stroke-width="2.600" stroke-linecap="round"/>'),
  };

  // ---- 共用狀態 ----
  // 起始：一個等你確認、一個等你決定、兩個在忙（瀏覽器那個幾秒後做完；Claude Code 那個等一下會要授權）、兩個完成、一個待命
  // chat＝聊天與任務的卡片（瀏覽器分頁或桌面 App），來源寫法、時間和移除的說明都照 App 的網頁卡片；gate＝Claude Code 的對話，授權可以直接在看板、通知和手機上回答
  const rows = I.rows.map((r, i) => ({ ...r, log: [...r.log], phase: ['block', 'ask', 'work', 'done', 'done', 'work', 'idle'][i], then: i === 5 ? 'block' : '', at: Date.now() - [1, 4, 6, 2, 9, 3, 41][i] * 6e4, eta: [0, 0, 4, 0, 0, 12, 0][i], cmd: 0 }));
  const byId = Object.fromEntries(rows.map((r) => [r.id, r]));
  const subs = []; const emit = () => subs.forEach((f) => f());
  const clock = (t) => new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  // 膠囊的字和 App 相同：Claude Code 要你授權的寫「需要授權」，其他就是狀態名稱
  const stamp = (r) => (r.chat ? clock(r.at) : (r.phase === 'work' ? I.sent : I.stopped).replace('#', clock(r.at)));
  const source = (r) => (r.chat ? [r.project, r.place] : [r.cli ? 'Claude CLI' : r.service, r.project, r.place]).join(' · ');
  const mark = (ic, r) => { ic.dataset.s = r.icon || r.service; };
  const label = (r) => (r.phase === 'block' && r.gate ? I.auth : I.phase[r.phase]);
  const count = (p) => rows.filter((r) => r.phase === p).length;
  // 卡片依狀態上色；「待決策」設為待命的（asked）是紫灰色，排在灰色待命的上面，和 App 一樣
  const tone = (n, r) => { n.dataset.p = r.phase; n.toggleAttribute('data-q', r.phase === 'idle' && !!r.asked); };
  const askedFirst = (a, b) => !!b.asked - !!a.asked;
  const ask = (r) => r.asks[r.cmd % r.asks.length];
  const note = (r, lines) => { r.log = [...r.log, ...lines].slice(-16); };
  function set(r, phase, extra) { Object.assign(r, { phase, at: Date.now(), then: '', mine: false, off: false, asked: false }, extra); emit(); }
  // 點狀態膠囊，規則和 App 相同：「完成」「待決策」設為待命（排到最下面），已經是待命的才從狀態板移除；還在進行的不能點，等於點整列
  // mine＝訪客設的待命；asked＝設為待命前是「待決策」，問題還沒回答；off＝已從狀態板移除；going＝正在淡出
  const canTap = (r) => !r.off && !r.going && (r.phase === 'ask' || r.phase === 'done' || r.phase === 'idle');
  // 點的位置在不在膠囊上。用座標判斷：按鈕裡的元素在各家瀏覽器收到的點擊目標不一致；鍵盤和程式觸發的點擊座標是 0，不算
  const onPill = (e, st) => { const b = st.getBoundingClientRect(), pad = 5; return !!(e.clientX || e.clientY) && b.width > 0 && e.clientX > b.left - pad && e.clientX < b.right + pad && e.clientY > b.top - pad && e.clientY < b.bottom + pad; };
  /// 回傳做了什麼：'idle' 設為待命、'off' 移除、'ask' 先問、'wait' 連點兩下不算、'' 這個狀態不能點。
  /// ask(r, yes)＝怎麼問（Mac 的確認框或手機的對話框）；after(did)＝真的設為待命或移除之後
  function tapStatus(r, ask, after) {
    if (!canTap(r)) return r.going ? 'wait' : '';
    if (r.phase !== 'idle') { const asked = r.phase === 'ask'; retract(r.id); set(r, 'idle', { mine: true, asked }); after?.('idle'); return 'idle'; }
    if (r.mine && Date.now() - r.at < 1000) return 'wait';   // 剛設為待命就又點到：不要接著把它移除
    const gone = () => { r.going = false; r.off = true; r.at = Date.now(); emit(); after?.('off'); };
    const leave = () => {
      if (reduced) { gone(); return; }
      r.going = true; const out = r.boxes.filter((n) => n.isConnected).map((n) => n.animate([{ opacity: 1 }, { opacity: 0, transform: 'scale(.97)' }], { duration: 200, easing: 'ease-in', fill: 'forwards' }));
      setTimeout(() => { gone(); out.forEach((a) => a.cancel()); }, 210);   // 用計時器而不是等動畫結束：分頁在背景時動畫不會走完
    };
    // 原本是「待決策」的還有問題沒回答：和 App 一樣，移除前一定先問
    if (r.asked && ask) { ask(r, () => { if (canTap(r) && r.phase === 'idle') leave(); }); return 'ask'; }
    leave(); return 'off';
  }
  // 移除前的確認框。標題和說明照 App：先講還有問題沒回答，再講移除會發生什麼事（終端機裡的 Claude CLI 另有說法）
  const askText = (r) => [I.ask.title.replace('#', r.title), [I.ask.pending, r.cli ? I.ask.note_cli : r.chat ? I.ask.note_chat : I.ask.note]];
  // Mac 的確認框：Enter＝移除，Esc＝取消
  const rmAsk = $('rmAsk'); let rmYes = null; $('rmGo').textContent = I.ask.yes; $('rmNo').textContent = I.ask.no;
  function macAsk(r, yes) { const [title, lines] = askText(r); $('rmT').textContent = title; $('rmP').textContent = ''; lines.forEach((t) => $('rmP').append(el('span', '', t))); rmYes = yes; if (!rmAsk.open) rmAsk.showModal(); $('rmGo').focus({ preventScroll: true }); }
  $('rmGo').addEventListener('click', () => { const yes = rmYes; rmYes = null; rmAsk.close(); yes?.(); }); $('rmNo').addEventListener('click', () => rmAsk.close());
  // 清單排成 want 的順序，不在裡面的拿掉；位置變了的滑過去，回到板上的淡入
  function reorder(list, want, scroller) {
    const now = [...list.children]; if (now.length === want.length && want.every((n, i) => now[i] === n)) return;
    const was = new Map(now.map((n) => [n, n.offsetTop])), y = scroller ? scroller.scrollTop : 0;
    // 只搬位置不對的；搬動會讓裡面的按鈕失去鍵盤焦點，搬完放回去
    const held = list.contains(document.activeElement) ? document.activeElement : null;
    now.forEach((n) => { if (!want.includes(n)) n.remove(); }); want.forEach((n, i) => { if (list.children[i] !== n) list.insertBefore(n, list.children[i] || null); });
    if (scroller) scroller.scrollTop = y; if (held && held.isConnected && document.activeElement !== held) held.focus({ preventScroll: true });
    if (reduced || !now.length) return;
    want.forEach((n) => { const d = was.has(n) ? was.get(n) - n.offsetTop : 0; if (d) n.animate([{ transform: `translateY(${d}px)` }, { transform: 'none' }], { duration: 420, easing: 'cubic-bezier(.3,.9,.3,1)' }); else if (!was.has(n)) n.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 420, easing: 'ease-out' }); });
  }
  const rowOf = new WeakMap();
  /// 膠囊旁邊給鍵盤和螢幕閱讀器用的按鈕（滑鼠和手指直接點膠囊）。回傳更新它的函式：can＝這個狀態現在能不能點
  function statusButton(r, box, ask, after) {
    const sb = el('button', 'stb'); box.append(sb); (r.boxes ||= []).push(box);
    sb.addEventListener('click', () => { const near = box.nextElementSibling || box.previousElementSibling; tapStatus(r, ask, (did) => { after?.(did); if (did === 'off') near?.querySelector('button')?.focus({ preventScroll: true }); }); });
    return (can) => { sb.hidden = !can; sb.textContent = can ? (r.phase === 'idle' ? I.tap.off_x : I.tap.idle_x).replace('#', r.title) : ''; };
  }
  /// 回答授權：允許就繼續跑，拒絕的話 Claude 會停下來問你接下來怎麼做
  function answer(r, ok) {
    const a = ask(r), lines = ok ? a.run : (r.gate ? I.denied : I.denied_chat).log; note(r, [a.k || '$ ' + a.c, ...lines]);
    if (ok) { r.cmd++; set(r, 'work', { eta: 5 + Math.random() * 3 }); } else if (!r.gate) set(r, 'work', { eta: 2 }); else { r.opts = I.denied.opts; r.after = I.denied.after; set(r, 'work', { eta: 3, then: 'ask' }); }
    space?.kick(0.25); return lines;
  }
  /// 這一輪跑完：換成下一個狀態
  function finish(r) { if (r.tail) { note(r, r.tail); r.tail = null; } set(r, r.then || 'done'); }
  let live = false, quiet = 0, calm = 0, opened = null, held_ = false;   // opened：正在看的對話；held_：演示中，其他對話先別動
  setInterval(() => {
    if (!live || document.hidden || held_) return;
    for (const r of rows) if (r.phase === 'work' && r !== opened && (r.eta -= 1) <= 0) finish(r);
    const rest = (f) => rows.filter((r) => r.phase === 'done' && r !== opened && f(r)).sort((a, b) => a.at - b.at)[0];
    // 沒有「完成」的可以再開工時，輪到訪客設為待命或移除、放了半分鐘以上的：和 App 一樣，又開始工作就解除待命、回到狀態板
    const back = (f) => rows.filter((r) => (r.mine || r.off) && !r.going && Date.now() - r.at > 3e4 && f(r)).sort((a, b) => a.at - b.at)[0];
    // Claude Code 那個對話沒有在等授權時，過一會兒讓它再開工，接著來要授權（只有它的授權能在看板上按）
    quiet = rows.some((r) => r.gate && (r.phase === 'block' || r.then === 'block')) ? 0 : quiet + 1;
    if (quiet > 5) { const r = rest((x) => x.gate) || back((x) => x.gate); if (r) { set(r, 'work', { eta: 5, then: 'block' }); quiet = 0; } }
    calm = count('work') ? 0 : calm + 1;
    if (calm > 9) { const r = rest((x) => !x.gate) || rest(() => true) || back(() => true); if (r) { r.tail = I.rows.find((x) => x.id === r.id).tail || null; set(r, 'work', { eta: 8 }); } calm = 0; }
  }, 1000);

  // 一張對話卡片：看板、手機、瀏海共用，版面照 App 的卡片（燈號、服務標誌、標題、專案列、狀態膠囊、時間、允許／拒絕）
  function rowView(r) {
    const box = el('div', 'rowbox'), b = el('button', 'row'); box.append(b); rowOf.set(box, r); const sb = statusButton(r, box, macAsk);
    const main = el('span', 'main'), t = el('span', 't'), ic = el('span', 'ic'); mark(ic, r); ic.setAttribute('role', 'img'); ic.setAttribute('aria-label', r.icon ? r.service + ' · ' + r.place : r.service); t.append(ic, el('span', 'tt', r.title)); box.toggleAttribute('data-chat', !!r.chat);
    const m = el('span', 'm'); m.append(el('b', '', r.project), el('span', '', where(r)));
    if (r.ctx) {
      const c = el('span', 'ctx', r.ctx + '%'), k = el('span', 'cache' + (r.cache <= 10 ? ' low' : '')); c.style.setProperty('--p', r.ctx);
      k.innerHTML = svg(BOLT); k.append(I.cache.replace('#', r.cache)); m.append(c, k);
    }
    main.append(t, m); const side = el('span', 'side'), st = el('span', 'st'), sy = el('span', 'sy'), sx = el('span', 'sx'), tm = el('span', 'tm'); side.append(st, tm); b.append(el('i', 'dot'), main, side);
    // 滑鼠移到膠囊上，換成點下去會變成的狀態（待命或移除）。兩種字疊在同一格，寬度先留好，換字時不會忽大忽小
    const cur = el('span', 'pnow'), nx = el('span', 'pnext'), ny = el('span', 'sy'), nt = el('span', 'sx'); nx.setAttribute('aria-hidden', 'true'); cur.append(sy, sx); nx.append(ny, nt); st.append(cur, nx);
    b.addEventListener('click', (e) => { if (!(onPill(e, st) && tapStatus(r, macAsk))) open(r, b); });
    const ap = el('div', 'approve'), inner = el('div'), cmd = el('code'), no = el('button', 'no', I.deny), yes = el('button', 'yes', I.allow);
    inner.append(cmd, no, yes); ap.append(inner); box.append(el('i', 'sheen'), el('i', 'nowon'), ap);   // 第一個要是 .row、最後一個要是 .approve：fitRows 靠它們量高度
    no.addEventListener('click', () => answer(r, false)); yes.addEventListener('click', () => answer(r, true));
    let last = '';
    const draw = () => {
      if (last !== r.phase) sy.innerHTML = SYM[r.phase];
      tone(box, r); sx.textContent = label(r); tm.textContent = stamp(r);
      const tap = canTap(r); st.classList.toggle('tap', tap); st.title = !tap ? '' : r.phase === 'idle' ? I.tap.off : I.tap.idle; sb(tap);
      nx.hidden = !tap; if (tap) { const to = r.phase === 'idle' ? 'off' : 'idle'; if (nx.dataset.to !== to) { nx.dataset.to = to; ny.innerHTML = SYM[to]; nt.textContent = to === 'off' ? I.ask.yes : I.phase.idle; } }
      const can = r.phase === 'block' && !!r.gate; box.classList.toggle('can', can); no.disabled = yes.disabled = !can; inner.inert = !can;
      if (can) { cmd.textContent = ''; cmd.append(el('b', '', 'Bash'), ' ' + ask(r).c); }
      if (last && last !== r.phase && !reduced) box.animate([{ filter: 'brightness(1.7)' }, { filter: 'none' }], { duration: 700, easing: 'ease-out' });
      last = r.phase;
    };
    subs.push(draw); draw(); return box;
  }
  // 看板上的順序：待命的排到最下面（還沒回答的在上面，再來新的在前），其他照原本的順序；從狀態板移除的不放
  const onBoard = () => rows.filter((r) => !r.off).sort((a, b) => (a.phase === 'idle') - (b.phase === 'idle') || (a.phase === 'idle' ? askedFirst(a, b) || b.at - a.at : 0));
  [$('rows'), $('notchRows')].forEach((list) => { const m = new Map(rows.map((r) => [r, rowView(r)])), lay = () => reorder(list, onBoard().map((r) => m.get(r))); list.dataset.none = I.none; subs.push(lay); lay(); });
  const glow = window.Glow || null, PH = ['block', 'ask', 'work', 'done'];
  glow?.hide(root.classList.contains('pre'));   // 還沒收進瀏海之前，瀏海是空的，邊緣也不亮
  subs.push(() => document.querySelectorAll('[data-cn]').forEach((n) => { const c = count(n.dataset.cn); n.textContent = c; n.parentNode.hidden = !c; }));
  subs.push(() => {
    document.querySelectorAll('.cnt').forEach((c) => {
      const b = c.querySelector('b'), n = String(count(c.dataset.c)); if (b.textContent === n) return; const first = b.textContent === ''; b.textContent = n; c.hidden = n === '0';
      if (!first && !reduced) c.animate([{ transform: 'translateY(-70%) scale(1.5)' }, { transform: 'none' }], { duration: 480, easing: 'cubic-bezier(.2,1.6,.4,1)' });
    });
    glow?.rest(PH.find(count) || null);   // 瀏海邊緣的光：永遠是現在最急的那個狀態
    document.querySelectorAll('.place').forEach((p) => { const r = byId[p.dataset.row]; tone(p, r); p.querySelector('em').textContent = label(r); });
  });
  emit();
  // 剛變色的卡片：瀏海散出那個顏色的光，和 App 一樣急的先播、同色只播一次。
  // 只在第一畫面和看板播：往下讀其他段落時不打擾（瀏海邊緣照樣亮著），「四種顏色」那段由訪客自己點；瀏海展開時也不播
  const shade = Object.fromEntries(rows.map((r) => [r.id, r.phase])), heroEl = $('hero'); let burstAt = 0;
  // 「視窗全收」那一幕照 App 的定時提醒（src/NotchReminders.swift）：一次只閃一種，依紅、紫、綠取現在最急的；黃色不參加定時提醒，只在變色當下閃
  const NAG = ['block', 'ask', 'done'], NAG_MS = 3000, urgent = () => NAG.find(count) || null; let calmOn = false, nagWas = urgent(), nagFor = null, nagAt = 0;
  const changeFlash = (fresh, was, cur) => { for (const p of NAG) { if (p === cur) { if (fresh.has(p) && was !== p) return p; break; } if (fresh.has(p)) return p; } return fresh.has('work') ? 'work' : null; };
  // 每一格呼叫一次：最急的顏色換了才重新計時；別的光還在散就跳過這一次，不插播也不補播
  const nag = (now) => {
    const p = calmOn && !peek ? urgent() : null;
    if (p !== nagFor) { nagFor = p; nagAt = now + NAG_MS; return; }
    if (!p || now < nagAt) return;
    nagAt = now - nagAt > NAG_MS ? now + NAG_MS : nagAt + NAG_MS; if (glow && !glow.playing) glow.play([p]);
  };
  subs.push(() => {
    const was = nagWas, cur = nagWas = urgent();
    const fresh = new Set(); rows.forEach((r) => { if (shade[r.id] !== r.phase) { shade[r.id] = r.phase; if (!r.off && !r.mine) fresh.add(r.phase); } });
    if (!fresh.size || !glow || !live || peek || document.hidden || root.classList.contains('pre') || scrollY > heroEl.offsetHeight - innerHeight * 0.5) return;
    const now = performance.now(); if (now - burstAt < 2600) return;
    const one = calmOn ? changeFlash(fresh, was, cur) : null;
    if (glow.play(calmOn ? [one] : PH.filter((p) => fresh.has(p)))) burstAt = now;
  });

  // 用滑鼠或觸控操作時不畫鍵盤焦點框（關掉對話後焦點會回到那一列）；按 Tab 才顯示
  addEventListener('pointerdown', () => { root.dataset.mouse = 1; }, true);
  addEventListener('keydown', (e) => { if (e.key === 'Tab') delete root.dataset.mouse; }, true);

  // ---- 跳到對話：每個工具畫成自己的視窗 ----
  const win = $('win'), frame = $('frame'), body = $('winBody'), act = $('winAct'); let from = null, shutting = false;
  // 正在看的對話（示範視窗開著的那一個），它在看板和瀏海清單的卡片邊緣內側泛白光，和 App 一樣（src/Views.swift 的 currentGlow）
  const lookAt = (r) => document.querySelectorAll('#rows>.rowbox,#notchRows>.rowbox').forEach((b) => b.classList.toggle('viewing', !!r && rowOf.get(b) === r));
  const wait = (ms) => new Promise((f) => setTimeout(f, ms));
  // 同一套內容畫在三個地方：對話視窗、手機裡的 App、Mac 上的視窗。run 是播放代號，換對話或關掉就作廢
  const V = { el: win, body, act, run: 0, look: (r) => r.look, up: () => win.open && !shutting, leave: () => shut(), repaint: (r) => paint(r) };
  const tail = (v) => { v.body.scrollTop = v.body.scrollHeight; };
  const VERB = { codex: { Bash: 'Ran', Edit: 'Edited', Read: 'Read' } };
  // 一行內容：「$ 指令」「@ 工具 檔案」「= 輸出」，其他是對話文字
  function line(look, s) {
    const term = look === 'term', k = s.slice(0, 2);
    if (k === '= ') return el('p', 'out', s.slice(2));
    if (k !== '$ ' && k !== '@ ') return el('p', 'ai', s);
    const [name, arg] = k === '$ ' ? ['Bash', s.slice(2)] : [s.split(' ')[1], s.split(' ').slice(2).join(' ')], n = el('p', 'tool');
    n.append(el('i'), el('b', '', VERB[look]?.[name] || name), term ? `(${arg})` : el('code', '', arg)); return n;
  }
  const button = (text, cls, f) => { const b = el('button', cls, text); b.addEventListener('click', f); return b; };
  function composer(look, text, busy, hint = I.reply[look]) {
    if (look === 'term') {
      const c = el('div', 'tin'), p = el('p', 'tp'); p.append(el('span', 'tx', text || ''), el('i', 'cur')); c.append(p); return [c, el('p', 'thint', busy ? '' : '? for shortcuts')];
    }
    const c = el('div', 'comp'), row = el('div', 'crow'); c.append(el('p', 'tx' + (text ? '' : ' ph'), text || hint));
    row.append(el('span', 'plus'), el('span', 'mode', look === 'claude' ? I.mode : ''), el('span', busy ? 'send stop' : 'send')); c.append(row); return [c];
  }
  // 底部：依狀態換成授權詢問、等你回覆、執行中或輸入框
  function foot(v, r, mode) {
    clearInterval(v.tick); const { act } = v, look = v.look(r), term = look === 'term'; act.textContent = ''; act.dataset.m = mode;
    if (mode === 'block') {
      const a = ask(r), go = (ok) => (v.still ? answer(r, ok) : decide(v, r, ok));
      if (term) {
        const c = el('div', 'task'); c.append(el('p', 'th', 'Bash command'), el('p', 'tc', a.c), el('p', '', 'Do you want to proceed?'));
        c.append(button('1. Yes', 'tq', () => go(true)), button(`2. Yes, and don’t ask again for ${a.c.split(' ').slice(0, 2).join(' ')} commands`, 'tq', () => go(true)), button('3. No, and tell Claude what to do differently (esc)', 'tq', () => go(false)));
        act.append(c);
      } else {
        const c = el('div', 'perm'), b = el('div', 'pb'); b.append(button(I.deny, 'no', () => go(false)), button(I.once, 'yes', () => go(true))); c.append(el('p', '', a.q || I.perm), el('code', '', a.c), b); act.append(c, ...composer(look));
      }
    } else if (mode === 'ask') {
      const c = el('div', term ? 'task' : 'chips'); r.opts.forEach((o, i) => c.append(button(term ? `${i + 1}. ${o}` : o, term ? 'tq' : 'opt', () => choose(v, r, o)))); act.append(c, ...composer(look));
    } else if (mode === 'work') {
      const s = el('p', 'busy'), t0 = performance.now(), tick = () => { const n = Math.round((performance.now() - t0) / 1000); s.lastChild.textContent = v.still ? I.running : term ? `Running… (${n}s · esc to interrupt)` : `${I.running} ${n}s`; };
      s.append(el('i', 'spin'), el('span')); tick(); if (!v.still) v.tick = setInterval(tick, 500); act.append(s, ...composer(look, '', true));
    } else act.append(...composer(look, '', false, r.path ? I.reply.agy : undefined));
    tail(v);
  }
  /// 把接下來的內容一行一行跑出來；中途換對話或關視窗就停。播完回傳 true
  async function play(v, r, lines, me) {
    const ok = () => me === v.run && v.up(), { body } = v;
    for (const s of lines) {
      const n = line(v.look(r), s); body.append(n); tail(v);
      if (n.className === 'tool') { n.classList.add('on'); await wait(650); n.classList.remove('on'); }
      else if (n.className === 'out') await wait(260);
      else if (!reduced) { n.textContent = ''; for (const ch of s.match(/[\x21-\x7e]+\s?|[^]/g)) { n.textContent += ch; tail(v); await wait(24); if (!ok()) return false; } await wait(200); }
      if (!ok()) return false;
    }
    return true;
  }
  /// 按了允許或拒絕：先看到它真的跑起來，再自動回到看板（示範不用撐太久）
  async function decide(v, r, ok) {
    const me = ++v.run, lines = answer(r, ok); v.el.dataset.p = r.phase; foot(v, r, 'work');
    const p = v.body.querySelector('.pend'); p.className = 'tool on'; await wait(ok ? 900 : 350); p.className = 'tool';
    if (me === v.run && await play(v, r, lines, me)) leave(v, me);
  }
  async function choose(v, r, text) {
    const me = ++v.run; v.act.querySelector('.chips,.task')?.remove();
    const tx = v.act.querySelector('.tx'); tx.classList.remove('ph'); tx.textContent = '';
    if (!reduced) for (const ch of text) { tx.textContent += ch; await wait(38); if (me !== v.run) return; }
    await wait(260); if (me !== v.run || !v.up()) return;
    const lines = r.after; r.log = [...r.log, '> ' + text, ...lines].slice(-16); set(r, 'work', { eta: 5 }); if (v.still) return;
    v.el.dataset.p = 'work'; space?.kick(0.25); v.body.append(el('p', 'me', text)); foot(v, r, 'work'); await wait(450);
    if (me === v.run && await play(v, r, lines, me)) leave(v, me);
  }
  async function leave(v, me) { clearInterval(v.tick); await wait(1000); if (me === v.run) v.leave(); }
  const FOLDER = '<svg viewBox="0 0 20 16" aria-hidden="true"><path d="M1.800 13V3a1.500 1.500 0 0 1 1.500-1.500h4L9.200 3.600h7.500a1.500 1.500 0 0 1 1.500 1.500V13a1.500 1.500 0 0 1-1.500 1.500H3.300A1.500 1.500 0 0 1 1.800 13z" fill="none" stroke="currentColor" stroke-width="1.500" stroke-linejoin="round"/></svg>';
  const heading = (r) => (r.look === 'term' ? `${r.project} — ✳ ${r.title}` : r.look === 'code' ? `${r.file} — ${r.project}` : r.title);
  function talk(v, r) {
    const { body } = v, look = v.look(r); v.el.dataset.p = r.phase;
    body.textContent = ''; if (r.path) { const n = el('div', 'blank'); n.innerHTML = FOLDER; n.append(el('b', '', r.project), el('span', '', r.place), el('code', '', r.path)); body.append(n); } else body.append(el('p', 'me', r.me)); r.log.forEach((l) => body.append(l.startsWith('> ') ? el('p', 'me', l.slice(2)) : line(look, l)));
    if (r.phase === 'block') { const n = line(look, ask(r).k || '$ ' + ask(r).c); n.className = 'tool pend'; body.append(n); }
    foot(v, r, r.phase);
  }
  const CODE = /("[^"]*")|\b(export|default|function|return|const|import|from)\b|(<\/?[A-Z]\w*|<\/?[a-z]\w*|\/?>)/g;
  function sourceCode(code, r) {
    code.textContent = '';
    (r.code || []).forEach((s) => {
      const m = /^[+-]/.test(s) ? s[0] : '', n = el('span', m === '+' ? 'add' : m ? 'del' : ''); let at = 0; const t = m ? ' ' + s.slice(1) : s;
      t.replace(CODE, (x, str, kw, tag, i) => { n.append(t.slice(at, i), el('i', str ? 'cs' : kw ? 'ck' : 'cg', x)); at = i + x.length; }); n.append(t.slice(at) || ' '); code.append(n);
    });
  }
  function paint(r) { frame.dataset.k = r.look; $('winIc').dataset.s = r.service; frame.toggleAttribute('data-web', r.look === 'chrome' || r.look === 'safari'); $('winApp').textContent = r.app; $('winTitle').textContent = heading(r); sourceCode($('winCode'), r); talk(V, r); }
  /// 打開正在跑的對話：讓它把剩下的跑完，停在結果上
  async function watch(v, r) {
    const me = ++v.run, lines = r.tail || []; r.tail = null; note(r, lines);
    await wait(lines.length ? 600 : 2200); if (me !== v.run || !await play(v, r, lines, me)) return;
    await wait(300); if (me === v.run && v.up()) { finish(r); v.repaint(r); }
  }
  // 在看板那一段，整個畫面就是 Mac 的桌面：視窗從 Dock 彈出來、放在看板左邊的空位，看板不會被蓋住或變暗。
  // 其他段落（或窄螢幕）沒有桌面可放，才用蓋在頁面上的方式開
  const dock = $('dock'), dockIcon = (look) => dock.querySelector(`[data-look=${look}]`);
  const onDesk = () => innerWidth > 820 && innerHeight > 600 && p > 0.9 && hero.getBoundingClientRect().bottom > innerHeight * 0.85;
  const seat = () => {
    const L = app.offsetLeft, pad = clamp(innerWidth * 0.017, 14, 40), roof = 38 + pad, floor = innerHeight - dock.offsetHeight - 10 - pad, w = clamp(L - pad * 2, 480, 860), h = Math.min(floor - roof, 640);
    Object.assign(win.style, { left: Math.max(pad, (L - w) / 2) + 'px', top: roof + (floor - roof - h) / 2 + 'px', width: w + 'px', height: h + 'px' });
  };
  const unseat = () => { win.classList.remove('desk'); root.classList.remove('hasdesk'); win.removeAttribute('style'); };
  // 像 macOS 那樣從圖示拉出來：先細細一條往上，再展開
  const pull = (n, look, out, o) => {
    const i = dockIcon(look).getBoundingClientRect(), b = n.getBoundingClientRect(), dx = i.left + i.width / 2 - b.left - b.width / 2, dy = i.top + i.height / 2 - b.top - b.height / 2;
    const f = [{ transform: `translate(${dx}px,${dy}px) scale(${i.width / b.width},.04)`, opacity: 0.3 }, { transform: `translate(${dx * 0.62}px,${dy * 0.34}px) scale(.34,.62)`, opacity: 1, offset: out ? 0.5 : 0.36 }, { transform: 'none', opacity: 1 }];
    return n.animate(out ? f.reverse().map(({ offset, ...k }, j) => (j === 1 ? { ...k, offset: 0.5 } : k)) : f, { duration: 560, easing: 'cubic-bezier(.3,.1,.2,1)', fill: 'both', ...o });
  };
  const bounce = (look) => { if (!reduced) dockIcon(look).animate([{ transform: 'none', easing: 'cubic-bezier(.2,.7,.4,1)' }, { transform: 'translateY(-26px)', easing: 'cubic-bezier(.6,0,.8,.3)', offset: 0.3 }, { transform: 'none', easing: 'cubic-bezier(.2,.7,.4,1)', offset: 0.6 }, { transform: 'translateY(-9px)', easing: 'cubic-bezier(.6,0,.8,.3)', offset: 0.8 }, { transform: 'none' }], { duration: 620 }); };
  // 已經開著一個時，舊視窗縮回自己的 Dock 圖示，新的再彈出來
  function stash() {
    if (reduced) return; const b = frame.getBoundingClientRect(), g = frame.cloneNode(true); g.querySelectorAll('[id]').forEach((n) => n.removeAttribute('id')); g.removeAttribute('id'); g.inert = true;
    const box = el('div', 'ghost desk'); box.dataset.p = win.dataset.p; Object.assign(box.style, { left: b.left + 'px', top: b.top + 'px', width: b.width + 'px', height: b.height + 'px' }); box.append(g); document.body.append(box); g.querySelector('.wbody').scrollTop = body.scrollTop;
    pull(g, frame.dataset.k, true, { duration: 380 }).finished.then(() => box.remove(), () => box.remove()); setTimeout(() => box.remove(), 700);
  }
  function openDesk(r, btn) {
    if (win.open && opened === r && !shutting) { body.focus({ preventScroll: true }); return; }   // 已經在最前面
    frame.getAnimations().forEach((a) => a.cancel()); if (win.open && !shutting) stash(); V.run++; opened = r; lookAt(r); from = btn; shutting = false; win.classList.remove('closing'); win.classList.add('desk'); root.classList.add('hasdesk'); seat(); if (!win.open) win.show(); paint(r); body.focus({ preventScroll: true }); space?.kick(0.3);
    if (!reduced) { bounce(r.look); pull(frame, r.look, false, { delay: 170 }).finished.then((a) => a.cancel(), () => {}); }
    if (r.phase === 'work') watch(V, r);
  }
  dock.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => { const r = rows.filter((x) => x.look === b.dataset.look).sort((x, y) => PH.concat('idle').indexOf(x.phase) - PH.concat('idle').indexOf(y.phase))[0]; if (r) open(r, b); }));
  // 點桌面空白處就收起視窗，和 macOS 一樣
  $('board').addEventListener('click', (e) => { if (win.classList.contains('desk') && !e.target.closest('.app,.dock,a')) shut(); });
  addEventListener('resize', () => { if (win.classList.contains('desk')) seat(); });
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && win.open && win.classList.contains('desk') && !e.defaultPrevented && !peek && !rmAsk.open) { e.preventDefault(); shut(); } });
  // 語言選單：記住選過的語言，點別處就收起來
  document.querySelectorAll('[data-lang]').forEach(a => a.addEventListener('click', () => { try { localStorage.setItem('lang', a.dataset.lang); } catch {} }));
  document.addEventListener('click', e => { const m = document.querySelector('.langs[open]'); if (m && !m.contains(e.target)) m.open = false; });
  setInterval(() => { $('sysTime').textContent = new Date().toLocaleString(root.lang, { month: 'numeric', day: 'numeric', weekday: 'short', hour: '2-digit', minute: '2-digit', hour12: false }); }, 5000);
  $('sysTime').textContent = new Date().toLocaleString(root.lang, { month: 'numeric', day: 'numeric', weekday: 'short', hour: '2-digit', minute: '2-digit', hour12: false });

  const spot = () => {
    let a = from?.isConnected ? from.getBoundingClientRect() : null;
    if (!a || a.height < 10 || a.bottom < 0 || a.top > innerHeight) a = $('notch').getBoundingClientRect();   // 從瀏海開的就縮回瀏海
    const b = frame.getBoundingClientRect();
    return `translate(${a.left + a.width / 2 - b.left - b.width / 2}px,${a.top + a.height / 2 - b.top - b.height / 2}px) scale(${a.width / b.width},${a.height / b.height})`;
  };
  function open(r, btn) {
    const a = btn.getBoundingClientRect(); closeNotch(); retract(r.id); if (onDesk()) { openDesk(r, btn); return; } if (win.open && win.classList.contains('desk')) win.close(); V.run++; opened = r; lookAt(r); from = btn; shutting = false; win.classList.remove('closing'); if (!win.open) win.showModal(); body.focus({ preventScroll: true }); paint(r); space?.kick(1);
    if (!reduced) {
      const b = frame.getBoundingClientRect();
      frame.animate([{ transform: `translate(${a.left + a.width / 2 - b.left - b.width / 2}px,${a.top + a.height / 2 - b.top - b.height / 2}px) scale(${a.width / b.width},${a.height / b.height})`, opacity: 0.2 }, { transform: 'none', opacity: 1 }], { duration: 520, easing: 'cubic-bezier(.16,1.1,.3,1)' });
    }
    if (r.phase === 'work') watch(V, r);
  }
  function shut() {
    if (!win.open || shutting) return; V.run++; clearInterval(V.tick); if (reduced) { win.close(); return; }
    shutting = true; lookAt(null); win.classList.add('closing'); const desk = win.classList.contains('desk'); if (desk) root.classList.remove('hasdesk');
    const an = desk ? pull(frame, frame.dataset.k, true, { duration: 400 }) : frame.animate([{ transform: 'none', opacity: 1 }, { transform: spot(), opacity: 0.1 }], { duration: 380, easing: 'cubic-bezier(.5,0,.7,.4)', fill: 'forwards' });
    const end = () => { if (!shutting) return; shutting = false; win.close(); an.cancel(); }; an.onfinish = end; setTimeout(end, 600);
  }
  // 終端機的選單和真的一樣，可以按數字或上下鍵
  win.addEventListener('keydown', (e) => {
    const q = [...act.querySelectorAll('.tq')]; if (!q.length || e.metaKey || e.ctrlKey || e.altKey) return;
    if (q[+e.key - 1]) { e.preventDefault(); q[+e.key - 1].click(); return; }
    const d = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0, i = q.indexOf(document.activeElement);
    if (d) { e.preventDefault(); q[(Math.max(0, i) + d + q.length) % q.length].focus(); } else if (e.key === 'Enter' && i < 0) { e.preventDefault(); q[0].click(); }
  });
  win.addEventListener('cancel', (e) => { e.preventDefault(); shut(); });
  win.addEventListener('close', () => { V.run++; clearInterval(V.tick); opened = null; lookAt(null); win.classList.remove('closing'); unseat(); from?.focus({ preventScroll: true }); flush(); });
  win.addEventListener('click', (e) => { if (e.target === win) shut(); }); $('winClose').addEventListener('click', shut); $('winBack').addEventListener('click', shut);

  // ---- 通知：規則、文字和 App 相同。變成需要確認、待決策、剛做完時跳出；狀態變了或點開看過就收回 ----
  // 示範頁不洗版：一次只放一則，兩則之間隔一段時間（要你處理的隔短一點，「完成」隔久一點）；離開那一段就全部收回
  const was = Object.fromEntries(rows.map((r) => [r.id, r.phase])), held = new Set(), bans = {}, queue = new Set();
  const GAP = { block: 14000, ask: 14000, done: 30000 }; let lastBan = -1e9, goneAt = 0, lastHost = null;
  // 看得到看板（或瀏海展開）時像 Mac 一樣從右上角滑進來；在手機那段就出現在手機裡；其他段落不打擾
  const stage = () => {
    const ph = $('phone').getBoundingClientRect(); if (peek) return $('banners');
    if (ph.top < innerHeight * 0.6 && ph.bottom > innerHeight * 0.4) return $('phoneBanners');
    return landed.classList.contains('on') && hero.getBoundingClientRect().bottom > innerHeight * 0.4 ? $('banners') : null;
  };
  function retract(id) { const b = bans[id]; if (!b) return; delete bans[id]; goneAt = performance.now(); clearTimeout(b.timer); b.classList.add('bye'); setTimeout(() => b.remove(), reduced ? 0 : 320); }
  const clear = (kind) => !Object.keys(bans).length && performance.now() - goneAt > 450 && performance.now() - lastBan >= GAP[kind];
  function post(r, host) {
    retract(r.id); const mac = host.id === 'banners';
    const b = el('div', 'ban'), main = el('button', 'bm'), txt = el('span', 'bt'), img = el('img'); img.src = document.querySelector('.brand img').src; img.alt = '';
    const src = source(r), gate = r.phase === 'block' && r.gate;
    txt.append(el('b', '', I.note[r.phase].replace('#', r.title))); if (mac && gate) txt.append(el('span', '', 'Bash  ' + ask(r).c)); txt.append(el('span', '', (gate ? I.auth + ' — ' : '') + src));
    main.append(img, txt, el('time', '', I.now)); main.addEventListener('click', () => (mac ? open(r, main) : fromAlert(r))); b.append(main);
    if (mac) {
      const x = button('', 'bx', () => retract(r.id)); x.setAttribute('aria-label', I.close); b.append(x);
      if (gate) {
        const o = el('div', 'bo'), menu = el('div', 'bmenu'), t = button(I.options, 'bob', () => o.classList.toggle('open'));
        menu.append(button(I.allow, '', () => answer(r, true)), button(I.deny, '', () => answer(r, false))); o.append(t, menu); b.append(o);
      }
    }
    const arm = (ms) => { clearTimeout(b.timer); b.timer = setTimeout(() => retract(r.id), ms); };
    b.addEventListener('mouseenter', () => clearTimeout(b.timer)); b.addEventListener('mouseleave', () => arm(2500)); b.addEventListener('focusin', () => clearTimeout(b.timer)); b.addEventListener('focusout', () => arm(2500));
    host.prepend(b); bans[r.id] = b; lastBan = performance.now(); arm(r.phase === 'block' ? 8000 : 5500);
  }
  /// 有事要通知：現在有空位就跳出；沒有的話，要你處理的先排隊，「完成」過了就算了（晚到的完成通知不算新聞）
  function offer(r) {
    const host = stage(); if (!host) return;
    if (clear(r.phase)) post(r, host); else if (r.phase !== 'done') queue.add(r.id);
  }
  /// 每一格畫面檢查一次：離開那一段就收回；輪到排隊的就放出來
  function pump() {
    const host = stage();
    for (const id in bans) if (bans[id].parentNode !== host) retract(id);
    if (host !== lastHost) { lastHost = host; if (host) lastBan = Math.max(lastBan, performance.now() - 8000); }   // 剛到這一段先安靜幾秒
    if (!host) { queue.clear(); return; }
    if (!queue.size || win.open || held_) return;
    const next = [...queue].map((id) => byId[id]).filter((r) => r !== opened && (r.phase === 'block' || r.phase === 'ask')).sort((a, b) => PH.indexOf(a.phase) - PH.indexOf(b.phase))[0];
    if (!next) { queue.clear(); return; }
    if (clear(next.phase)) { queue.delete(next.id); post(next, host); }
  }
  function flush() { [...held].map((id) => byId[id]).filter((r) => r.phase !== 'work').sort((a, b) => PH.indexOf(a.phase) - PH.indexOf(b.phase)).forEach(offer); held.clear(); }
  subs.push(() => rows.forEach((r) => {
    const a = was[r.id]; if (a === r.phase) return; was[r.id] = r.phase; retract(r.id); held.delete(r.id); queue.delete(r.id);
    if (r === opened || !(r.phase === 'block' || r.phase === 'ask' || (r.phase === 'done' && (a === 'work' || a === 'block')))) return;
    if (win.open || held_) held.add(r.id); else offer(r);
  }));

  // ---- 瀏海 ----
  // 展開後是整份清單，和 App 一樣。後面的看板同時收掉、整頁變暗，兩側換成瀏海的說明，同一份清單不會出現兩次
  const notch = $('notch'), nbtn = $('notchBtn'); let nt = 0, pt0 = 0, peek = false;
  function setNotch(o) {
    clearTimeout(nt); if (o === peek) return; peek = o; if (o) live = true;
    notch.classList.toggle('open', o); nbtn.setAttribute('aria-expanded', o); $('notchDrop').inert = !o;
    clearTimeout(pt0); root.classList.add('peeking'); void root.offsetWidth; root.classList.toggle('peek', o); if (!o) pt0 = setTimeout(() => { root.classList.remove('peeking'); closePick(); }, 480);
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

  // ---- 看板頂部：額度、重設時間、「＋」。狀態板和瀏海各一份，展開狀態各記各的，和 App 一樣 ----
  // 「＋」選一家服務、點專案就開新對話：狀態板是跳出來的小面板，瀏海裡是把對話清單換成專案清單（「＋」轉成「×」）
  const HEAD = I.head, HERE = I.here, FAR = 'dev-server', LOOK = { Claude: 'claude', Codex: 'codex', Antigravity: 'agy' };
  const PROJECTS = { Claude: [['shop-web'], ['order-api'], ['docs'], ['mobile-app'], ['infra', FAR]], Codex: [['order-api', FAR], ['shop-web'], ['docs']], Antigravity: [['design-system'], ['mobile-app']] };
  const SITES = { ChatGPT: 'chatgpt.com', Claude: 'claude.ai', Gemini: 'gemini.google.com', Muse: 'muse.ai' };
  let pickSvc = 'Claude', closePick = () => {};
  // 點專案時不往上傳（stopPropagation）：面板這時已經拿掉，桌面會以為點到空白處，把剛開的視窗收起來
  function picker(add) {
    const box = el('div', 'npick'), tabs = el('div', 'ntabs'), list = el('div', 'nlist'), other = el('button', 'nother');
    const draw = () => {
      tabs.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.n === pickSvc)); list.textContent = '';
      PROJECTS[pickSvc].forEach(([project, host]) => {
        const b = el('button', 'nproj'), n = el('span'), path = (host ? '/home/demo/' : '~/Projects/') + project; n.append(el('b', '', project), el('code', '', path)); b.append(n, el('em', '', host || HERE));
        b.addEventListener('click', (e) => { e.stopPropagation(); if (!notch.contains(add)) closePick(); open({ id: 'new', service: pickSvc, project, place: host || HERE, path, look: LOOK[pickSvc], title: HEAD.new, app: project, log: [], phase: 'idle' }, add); }); list.append(b);
      });
    };
    Object.keys(PROJECTS).forEach((s) => { const b = el('button'), ic = el('span', 'ic'); ic.dataset.s = s; b.dataset.n = s; b.append(ic, s); b.addEventListener('click', () => { pickSvc = s; draw(); }); tabs.append(b); });
    other.innerHTML = FOLDER; other.append(el('span', '', HEAD.folder), el('em', '', HEAD.only));
    // 最上面一排：直接在瀏覽器開新對話（和 App 的「＋」面板一樣，不分專案）
    const web = el('div', 'nweb'); web.append(el('span', 'nwcap', HEAD.web));
    Object.entries(SITES).forEach(([s, site]) => {
      const b = el('button', 'nwb'), ic = el('span', 'ic'); ic.dataset.s = s; b.append(ic, el('b', '', s));
      b.addEventListener('click', (e) => { e.stopPropagation(); if (!notch.contains(add)) closePick(); open({ id: 'new', service: s, icon: 'Chrome', project: s, place: 'Google Chrome', app: site, look: 'chrome', chat: true, title: HEAD.new, log: [], phase: 'idle' }, add); }); web.append(b);
    });
    box.append(web, tabs, list, other); draw(); return box;
  }
  document.querySelectorAll('.uhead').forEach((head) => {
    const add = head.querySelector('.uadd'), inNotch = notch.contains(head), name = (b, s) => { b.title = s; b.setAttribute('aria-label', s); }; let box = null;
    const show = (o) => {
      if (o === !!box) return; if (o) { closePick(); box = picker(add); if (inNotch) head.after(box); else head.append(box); closePick = () => show(false); } else { box.remove(); box = null; closePick = () => {}; }
      head.classList.toggle('picking', o); add.setAttribute('aria-expanded', o); if (inNotch) { $('notchRows').hidden = o; name(add, o ? HEAD.close : HEAD.new); }
    };
    add.addEventListener('click', () => show(!box));
    if (inNotch) return;   // 瀏海的跟著整個面板一起收
    document.addEventListener('pointerdown', (e) => { if (box && !head.contains(e.target)) show(false); });
    addEventListener('keydown', (e) => { if (e.key === 'Escape' && box) { e.preventDefault(); e.stopPropagation(); show(false); add.focus({ preventScroll: true }); } }, true);
  });

  // ---- 捲動 ----
  const hero = $('hero'), statesEl = $('states'), finale = $('install'), papers = [$('places'), $('pricing'), $('coders')].filter(Boolean), chaos = $('chaos'), landed = $('board'), app = $('app');
  const vh = () => innerHeight, top = (n) => n.getBoundingClientRect().top + scrollY;
  let anim = 0, gliding = false;
  const cubic = (k) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
  function glide(y, ms, ease = cubic) {
    cancelAnimationFrame(anim); gliding = false; if (reduced) { scrollTo(0, y); return; }
    const a = scrollY, t0 = performance.now();
    gliding = true; const go = (t) => { const k = clamp((t - t0) / ms); scrollTo(0, a + (y - a) * ease(k)); if (k < 1) anim = requestAnimationFrame(go); else gliding = false; };
    anim = requestAnimationFrame(go);
  }
  ['wheel', 'touchstart'].forEach((n) => addEventListener(n, () => { cancelAnimationFrame(anim); gliding = false; drive = null; }, { passive: true }));
  const boardY = () => vh() * 0.7;
  // 收成看板分三拍：吸進去（位置由慢到快）、停一下、彈出來排好（由快到慢）。時間只決定現在播到哪，快慢寫在 space.js 的隊形裡
  const { SUCK, BURST } = window.Space, T_IN = 1750, T_HOLD = 420, T_OUT = 1700;
  let drive = null;
  const CALM = (SUCK + BURST) / 2; let seqP = reduced || scrollY > 100 ? CALM : 0, seqTw = null, seqHit = 0;
  // 第一頁先停住讓人找：視窗到齊後沒動作 READ 秒就自動收；滑鼠一動（手機點一下）就算開始找，停手 IDLE 秒才收；全部找到後停 DONE 秒再收。
  // 用畫面實際播放的秒數累計，分頁在背景時不算。瀏海或語言選單開著時也先停著
  const HOLD = { READ: 5, IDLE: 8, DONE: 2.5 }; let hunting = false, idle = 0;
  const UP_PRE = 200, UP_T = UP_PRE + T_OUT; let upDir = 0, upHold = 0, upMs = seqP === CALM && scrollY > innerHeight * 0.1 ? UP_T : 0;   // CALM→看板這一段播到第幾毫秒
  const seqIn = () => { hunting = false; idle = 0; if (seqP < CALM && !(seqTw && seqTw.to)) seqTw = { t0: performance.now(), from: seqP, to: CALM, dur: Math.max(1, (CALM - seqP) / SUCK * T_IN) }; };
  const seqOut = () => { if (reduced) return; scrollTo(0, 0); resetHunt(); hunting = true; idle = 0; seqTw = { t0: performance.now(), from: seqP, to: 0, dur: 1100 }; };   // 把視窗放回來，讓人重新找一次
  const beat = (ms) => (ms < T_IN ? SUCK * ms / T_IN : ms < T_IN + T_HOLD ? SUCK + (BURST - SUCK) * (ms - T_IN) / T_HOLD : Math.min(1, BURST + (1 - BURST) * (ms - T_IN - T_HOLD) / T_OUT));
  const jump = () => {
    if (gliding) return; if (seqP < CALM) { seqIn(); return; } if (seqP >= CALM) { if (reduced) scrollTo(0, boardY()); else { if (performance.now() < upHold) return; upHold = performance.now() + UP_T + 800; setTimeout(() => { if (upDir > 0 && scrollY < boardY() * 0.5) glide(boardY(), 500); }, UP_T + 80); } return; }
    const t0 = performance.now() - (p < SUCK ? p / SUCK * T_IN : T_IN + T_HOLD); gliding = true;
    const go = (now) => { drive = beat(now - t0); scrollTo(0, vh() * (0.04 + 1.5 * drive)); if (drive < 1) anim = requestAnimationFrame(go); else { drive = null; glide(boardY(), 350); } };
    anim = requestAnimationFrame(go);
  };
  $('jumpBtn').addEventListener('click', jump);
  document.querySelectorAll('a[href^="#"]').forEach((a) => a.addEventListener('click', (e) => {
    const id = a.getAttribute('href').slice(1), n = $(id); if (!n) return; e.preventDefault(); closeNotch();
    glide(id === 'top' ? 0 : id === 'board' ? boardY() : id === 'film' ? filmY() : top(n) + (id === 'states' ? 2 : 0), 1100); history.replaceState(null, '', '#' + id);
  }));
  addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setNotch(!peek); if (peek) nbtn.focus({ preventScroll: true }); return; }
    if (e.key === 'Escape' && peek) closeNotch();
    if (e.code === 'Space' && gliding) { e.preventDefault(); return; }   // 播到一半再按不會打斷
    if (e.code === 'Space' && !e.metaKey && !e.ctrlKey && !win.open && scrollY < vh() * 0.6 && !e.target.closest('a,button,input,summary')) { e.preventDefault(); if (!e.repeat) jump(); }
  });

  // ---- 介紹影片 ----
  // 按了才開始下載（preload=none）。封面和按鈕蓋在影片上，真的開始播才換成影片和瀏覽器自己的控制列（data-film：load 等開始、play 播放中）。
  // 手機直立播直式那一支，其他播橫式；開始播之後轉向不換檔（data-fmt 鎖住比例）。捲出畫面自動暫停，捲回來接著播；全螢幕和子母畫面不受影響。
  const filmBox = $('fbox'), filmScr = $('fscreen'), filmV = $('filmV'), filmTall = matchMedia('(max-width:699px) and (orientation:portrait)');
  // 捲到哪裡看影片：標題、整個畫面和下面那行字放得進一個螢幕就停在這一段的開頭，放不下（手機直式）就把畫面擺在正中間。上面 38px 是選單列
  const filmY = () => { const sec = top($('film')), y = top(filmScr), h = filmScr.offsetHeight; return y + h + 56 - sec <= vh() ? sec : Math.max(0, y - 38 - Math.max(8, (vh() - 38 - h) / 2)); };
  {
    const box = filmBox, v = filmV; let auto = false;   // auto：是捲出畫面時幫忙暫停的，不是使用者自己按的
    const pick = () => { const fmt = filmTall.matches ? 'tall' : 'wide'; if (box.dataset.fmt !== fmt || !v.getAttribute('src')) { box.dataset.fmt = fmt; v.src = v.dataset[fmt]; } };
    const start = () => {
      if (box.dataset.film) return;
      pick(); box.dataset.film = 'load'; v.muted = false;
      const pr = v.play(); if (pr) pr.catch(() => { if (box.dataset.film === 'load') delete box.dataset.film; });
      const b = filmScr.getBoundingClientRect(); if (b.top < 40 || b.bottom > vh() - 4) glide(filmY(), 450);   // 畫面沒有整個在視窗裡：先擺好
    };
    filmScr.addEventListener('click', () => start());
    v.addEventListener('playing', () => { const had = document.activeElement === $('filmPlay'); box.dataset.film = 'play'; v.controls = true; if (had) v.focus({ preventScroll: true }); });
    v.addEventListener('error', () => { delete box.dataset.film; });
    v.addEventListener('ended', () => {
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); else if (v.webkitDisplayingFullscreen) v.webkitExitFullscreen();
      v.controls = false; auto = false; delete box.dataset.film;   // 回到封面，可以再看一次
      if ((filmTall.matches ? 'tall' : 'wide') !== box.dataset.fmt) { v.removeAttribute('src'); v.load(); delete box.dataset.fmt; }
    });
    if ('IntersectionObserver' in window) new IntersectionObserver(([e]) => {
      if (box.dataset.film !== 'play' || document.fullscreenElement || document.pictureInPictureElement === v || v.webkitDisplayingFullscreen) return;
      if (e.intersectionRatio < 0.3) { if (!v.paused) { auto = true; v.pause(); } } else if (auto) { auto = false; v.play().catch(() => {}); }
    }, { threshold: 0.3 }).observe(filmScr);
    // 第一個畫面的「看 75 秒介紹」：點下去的當下先對這支影片呼叫一次 play()，瀏覽器才准它等一下自己開始播、而且有聲音（也順便開始下載）；
    // 頁面滑到定位後從頭播。中途被使用者捲走就不播，留著封面讓他自己按
    [$('filmGo'), $('calmFilm')].forEach((go) => go.addEventListener('click', () => {
      if (box.dataset.film) return;
      pick(); const pr = v.play(); if (pr) pr.catch(() => {}); v.pause();
      const arrive = () => { if (gliding) { requestAnimationFrame(arrive); return; } const b = filmScr.getBoundingClientRect(); if (b.top < vh() * 0.7 && b.bottom > vh() * 0.3) start(); };
      requestAnimationFrame(arrive);
    }));
  }

  // ---- 四種顏色 ----
  // 點一種顏色（或它的卡片）：選它，瀏海播一次那個顏色的光。點一種光效：換成那種，用現在選的顏色播一次；之後卡片變色也用它
  const hues = [...document.querySelectorAll('.hue')], fxBtns = [...$('fxList').children]; let hue = 'block', hueTouched = false;
  const pickHue = (p, play) => { hue = p; statesEl.dataset.p = p; hues.forEach((h) => { const on = h.dataset.p === p; h.classList.toggle('on', on); h.querySelector('.hpick').setAttribute('aria-pressed', on); }); if (play) glow?.play([p], { demo: true }); };
  const pickFx = (k, play) => { if (glow) glow.style = k; fxBtns.forEach((b) => b.setAttribute('aria-pressed', b.dataset.fx === k)); if (play) glow?.play([hue], { demo: true }); };
  hues.forEach((h) => h.addEventListener('click', () => { hueTouched = true; pickHue(h.dataset.p, true); }));
  fxBtns.forEach((b) => { b.addEventListener('click', () => { hueTouched = true; pickFx(b.dataset.fx, true); }); if (glow && !glow.has(b.dataset.fx)) b.hidden = true; });
  pickHue('block', false); pickFx(glow ? glow.style : 'ripple', false); if (!glow) $('fxList').closest('.fxbar').hidden = true; else if (reduced) $('fxStill').hidden = false;
  // 第一次捲到這一段：四種顏色自己輪一遍，瀏海跟著亮；訪客一點就停，捲走也停（回來再接著輪完）
  if (glow && !reduced && 'IntersectionObserver' in window) {
    let seen = false, next = 0, touring = false;
    const tour = async () => {
      if (touring) return; touring = true;
      while (next < PH.length && seen && !hueTouched) { pickHue(PH[next++], true); await wait(Math.max(1500, glow.span(hue) * 1000 + 250)); }
      touring = false;
      if (hueTouched || next >= PH.length) { watch.disconnect(); if (!hueTouched && seen) pickHue('block', false); }
    };
    const watch = new IntersectionObserver(([e]) => { seen = e.isIntersecting; if (seen) tour(); }, { threshold: 0.6 }); watch.observe($('hueGrid'));
  }

  // ---- 開在哪裡 ----
  const places = [...document.querySelectorAll('.place')]; let hoverPlace = null;
  places.forEach((p) => {
    p.addEventListener('click', () => open(byId[p.dataset.row], p));
    if (fine) { p.addEventListener('mouseenter', () => { hoverPlace = p; }); p.addEventListener('mouseleave', () => { hoverPlace = null; }); }
  });

  // ---- 額度：圓環可以拉（裡圈 5 小時、外圈每週），到 90% 那一圈才變紅，和 App 相同。滑鼠停在上面會跳出小卡 ----
  // 滑鼠按著繞圈拉；手指只認點一下（直的滑照樣捲頁面）；鍵盤用藏在圓環裡的滑桿
  document.querySelectorAll('.lring').forEach((box) => {
    const ring = box.querySelector('.lrbox'), ins = [...ring.querySelectorAll('.lin')], two = ins.length > 1;
    const draw = (inp) => {
      const k = inp.dataset.k, v = +inp.value; ring.querySelector(`g.${k} .lo`).setAttribute('stroke-dasharray', `${v} 100`);
      box.querySelectorAll(`.${k}`).forEach((n) => n.classList.toggle('hot', v >= 90)); box.querySelectorAll(`.lline.${k} b,.lpop .${k} b`).forEach((n) => { n.textContent = v + '%'; });
    };
    const aim = (e, d) => {
      const b = ring.getBoundingClientRect(), x = e.clientX - b.left - b.width / 2, y = e.clientY - b.top - b.height / 2, far = Math.hypot(x, y) / (b.width / 2);
      if (!d.inp) { if (far < 0.5) return false; d.inp = ins.find((i) => i.dataset.k === (two && far < 0.79 ? 'lf' : 'lw')) || ins[0]; }   // 點在中間的標誌上不改數字
      let v = Math.round(((Math.atan2(x, -y) / (Math.PI * 2) + 1) % 1) * 100); const was = +d.inp.value;
      if (d.moved && was > 75 && v < 25) v = 100; else if (d.moved && was < 25 && v > 75) v = 0;   // 拉過 12 點鐘方向不要從 100 跳回 0
      d.inp.value = v; draw(d.inp); return true;
    };
    let d = null;
    ring.addEventListener('pointerdown', (e) => { if (e.button) return; d = { id: e.pointerId, inp: null, moved: false, touch: e.pointerType === 'touch' }; if (!d.touch) { if (aim(e, d)) { ring.setPointerCapture(e.pointerId); e.preventDefault(); } else d = null; } });
    ring.addEventListener('pointermove', (e) => { if (d && e.pointerId === d.id && !d.touch) { d.moved = true; aim(e, d); } });
    // 手指點一下：點在圓環上就調到那裡，小卡跟著出現；點中間的標誌只開關小卡
    ring.addEventListener('pointerup', (e) => { if (d && e.pointerId === d.id) { if (d.touch) { const set = aim(e, d), on = set || !box.classList.contains('tip'); document.querySelectorAll('.lring.tip').forEach((n) => n.classList.remove('tip')); box.classList.toggle('tip', on); } d = null; } });
    ring.addEventListener('pointercancel', () => { d = null; });
    ins.forEach((inp) => { inp.addEventListener('input', () => draw(inp)); draw(inp); });
  });
  document.addEventListener('pointerdown', (e) => { if (!e.target.closest?.('.lrbox')) document.querySelectorAll('.lring.tip').forEach((n) => n.classList.remove('tip')); });

  // ---- 記憶體：把一台機器畫成 64 格，誰佔了幾格看得到。規則照 App：Claude 的對話各有自己的程序，移除時只結束那一個，還在作業的不動；
  // 同一台機器的 Codex 對話共用一組程序（一整塊斜紋），最後一個也移除才整個退出（App 會先問，這裡直接退出）。看板底列和手機最上面那一列讀同一份數字 ----
  const MEM = I.mem, CELLS = 64, mGrid = $('memGrid'), mRows = $('memRows'), mSay = $('memSay'), mTally = $('memTally'), mAgain = $('memReset');
  const hosts = MEM.hosts.map((h) => ({ ...h, items: h.items.map((x) => ({ ...x })), cell: h.total / CELLS, on: true, freed: 0 }));
  const usedMB = (h) => h.other + (h.on ? h.codex : 0) + h.items.reduce((n, x) => n + (x.gone ? 0 : x.mb), 0);
  const pct = (h) => Math.round(usedMB(h) / h.total * 100), level = (h) => { const f = usedMB(h) / h.total; return f >= 0.9 ? 'hot' : f >= 0.75 ? 'warn' : ''; };   // 75% 變黃、90% 變紅，和 App 相同
  const codexLeft = (h) => h.items.filter((x) => x.s === 'Codex' && !x.gone);
  let mi = 0;
  const mtabs = hosts.map((h, i) => {
    const b = el('button', 'mtab'), s = el('span'), n = el('b'); s.append(document.querySelector('.afoot svg').cloneNode(true), el('s', '', h.name), el('small', '', h.kind)); b.append(s, n);
    b.addEventListener('click', () => { if (mi !== i) { mi = i; mBuild(); } }); $('memTabs').append(b); h.p0 = pct(h); return { b, n, v: -1, raf: 0 };
  });
  const roll = (t, to) => {   // 百分比一格一格跳到新的數字
    cancelAnimationFrame(t.raf); const from = t.v < 0 || reduced ? to : t.v, t0 = performance.now();
    const go = (now) => { const k = from === to ? 1 : clamp((now - t0) / 650); t.v = Math.round(from + (to - from) * (1 - (1 - k) ** 3)); t.n.textContent = t.v + '%'; if (k < 1) t.raf = requestAnimationFrame(go); };
    go(t0);
  };
  function mDraw() {
    hosts.forEach((h, i) => {
      const t = mtabs[i]; t.b.style.setProperty('--u', (usedMB(h) / h.total * 100).toFixed(2) + '%'); t.b.dataset.l = level(h); t.b.setAttribute('aria-pressed', i === mi); roll(t, pct(h));
      document.querySelectorAll(`[data-m="${i}"]`).forEach((n) => { n.dataset.l = level(h); n.querySelector('em').textContent = pct(h) + '%'; });
    });
    const h = hosts[mi]; $('memUsed').textContent = fill(MEM.used, { u: mtext(usedMB(h)), t: mtext(h.total) }) + ' · ' + fill(MEM.cell, { n: mtext(h.cell) });
    mTally.hidden = !h.items.some((x) => x.gone); mTally.children[0].textContent = h.freed ? fill(MEM.freed, { m: mtext(h.freed) }) : ''; mTally.children[1].textContent = h.freed ? `${h.p0}% → ${pct(h)}%` : '';
  }
  /// 黑色那一塊說明剛才發生什麼事；第二段以後是補充
  function mTell(lines) {
    mSay.textContent = ''; [].concat(lines).forEach((s, i) => mSay.append(el('p', i ? 'fine' : '', s)));
    if (!reduced) mSay.animate([{ opacity: 0.35, transform: 'translateY(5px)' }, { opacity: 1, transform: 'none' }], { duration: 260, easing: 'ease-out' });
  }
  // 這些格子還回去：一格接一格彈掉，留下空位
  const pop = (cells) => cells.forEach((c, j) => {
    const end = () => { c.dataset.k = 'free'; delete c.dataset.p; c.textContent = ''; c.classList.remove('hot'); }; delete c.dataset.o;
    if (reduced) { end(); return; }
    c.animate([{ transform: 'none' }, { transform: 'scale(1.28)', offset: 0.3 }, { transform: 'scale(0)', opacity: 0 }], { duration: 380, delay: j * 45, easing: 'ease-in', fill: 'forwards' }).finished.then((a) => { end(); a.cancel(); c.animate([{ opacity: 0 }, { opacity: 1 }], 240); }, () => {});
  });
  const shake = (cells) => { if (!reduced) cells.forEach((c) => c.animate([{ transform: 'none' }, { transform: 'translateX(-4px)' }, { transform: 'translateX(4px)' }, { transform: 'none' }], { duration: 150, iterations: 2 })); };
  // 滑到一列，它佔的格子亮起來（反過來也是）；Codex 的幾列指向同一塊
  function mHot(h, x) {
    const cells = !x ? [] : x.s === 'Codex' ? (h.on ? h.block : []) : x.gone ? [] : x.cells;
    mGrid.classList.toggle('hot', cells.length > 0); [...mGrid.children].forEach((c) => c.classList.toggle('hot', cells.includes(c)));
    h.items.forEach((y) => y.row.classList.toggle('hot', cells.length > 0 && (y === x || (x.s === 'Codex' && y.s === 'Codex' && !y.gone))));
  }
  function mRow(h, x, i) {
    const row = el('div', 'mrow'), n = el('b', 'mn'), t = el('span', 'mt'), name = el('strong'), ic = el('span', 'ic'), meta = el('span'), st = el('em', 'mst'), go = el('button', 'mgo'), codex = x.s === 'Codex';
    n.append(el('span', '', i + 1)); ic.dataset.s = x.s; ic.setAttribute('role', 'img'); ic.setAttribute('aria-label', x.s); name.append(ic, el('span', '', x.t));
    meta.append(el('b', '', x.p), ` · ${h.place} ${codex ? MEM.shared.replace('#', mtext(h.codex)) : mtext(x.mb)}`); t.append(name, meta); row.append(n, t, st, go); row.dataset.s = x.s; row.dataset.p = x.busy ? 'work' : 'done'; st.textContent = I.phase[row.dataset.p];
    go.addEventListener('click', () => mAct(h, x)); row.addEventListener('mouseenter', () => mHot(h, x)); row.addEventListener('mouseleave', () => mHot(h, null));
    go.addEventListener('focus', () => { if (go.matches(':focus-visible')) mHot(h, x); }); go.addEventListener('blur', () => mHot(h, null));
    x.row = row; x.go = go;
    x.draw = () => {
      row.classList.toggle('gone', !!x.gone); go.disabled = !!x.gone; go.classList.toggle('lock', !!x.busy);
      go.textContent = !x.gone ? (x.busy ? MEM.busy : MEM.remove) : codex ? (h.on ? MEM.hidden : MEM.quit_tag) : MEM.gone.replace('#', mtext(x.mb));
      if (x.gone || x.busy) go.removeAttribute('aria-label'); else go.setAttribute('aria-label', MEM.remove_x.replace('#', x.t));
    };
    x.draw(); return row;
  }
  function mBuild() {
    const h = hosts[mi]; mGrid.textContent = ''; mRows.textContent = ''; mGrid.className = 'mgrid';
    const cell = (k, own, stamp) => { const c = el('i', 'mc'); c.dataset.k = k; if (own != null) { c.dataset.o = own; c.dataset.p = h.items[own]?.busy ? 'work' : 'done'; } if (stamp) c.append(el('b', '', stamp)); mGrid.append(c); return c; };
    for (let j = h.other / h.cell; j > 0; j--) cell('other');
    h.items.forEach((x, i) => { x.cells = []; for (let j = 0; j < x.mb / h.cell; j++) x.cells.push(x.gone ? cell('free') : cell('own', i, j ? '' : i + 1)); });
    // Codex 那一整塊：前幾格蓋上還在板上的對話號碼，看得出它們住在同一塊
    const cx = h.items.map((x, i) => [x, i]).filter(([x]) => x.s === 'Codex'); h.block = [];
    for (let j = 0; j < h.codex / h.cell; j++) { const [x, i] = cx[j] || []; h.block.push(h.on ? cell('shared', 'cx', x && !x.gone ? i + 1 : '') : cell('free')); if (x) x.stamp = h.block[j]; }
    while (mGrid.children.length < CELLS) cell('free');
    h.items.forEach((x, i) => mRows.append(mRow(h, x, i)));
    if (!reduced) [...mGrid.children].forEach((c, j) => c.animate([{ opacity: 0, transform: 'scale(.4)' }, { opacity: 1, transform: 'none' }], { duration: 320, delay: j * 7, fill: 'backwards', easing: 'cubic-bezier(.2,1.4,.4,1)' }));
    mDraw(); mTell(fill(MEM.start, { h: h.name, p: pct(h) }));
  }
  function mAct(h, x) {
    if (x.gone) return;
    if (x.busy) { shake(x.cells); mTell(fill(MEM.busy_say, { t: x.t })); return; }
    const keys = document.activeElement === x.go; x.gone = true;
    if (x.s !== 'Codex') { h.freed += x.mb; pop(x.cells); mTell(fill(MEM.free, { t: x.t, m: mtext(x.mb), h: h.name })); }
    else { x.stamp?.firstChild?.remove(); if (codexLeft(h).length) { shake(h.block); mTell(fill(MEM.more, { t: x.t })); } else { h.on = false; h.freed += h.codex; pop(h.block); mTell([fill(MEM.quit, { m: mtext(h.codex), h: h.name }), h.remote ? MEM.quit_remote : MEM.quit_local]); } }
    h.items.forEach((y) => y.draw()); mHot(h, null); mDraw();
    if (keys) (mRows.querySelector('.mgo:not(:disabled):not(.lock)') || mAgain).focus({ preventScroll: true });   // 按鈕停用後焦點接到下一個能按的
  }
  // 格子也能按：等於按那一列的「移除」（Codex 那一塊是還在板上的第一個 Codex 對話）
  const owner = (c) => { const h = hosts[mi], o = c?.dataset.o; return o == null ? null : o === 'cx' ? codexLeft(h)[0] || h.items.find((x) => x.s === 'Codex') : h.items[o]; };
  mGrid.addEventListener('mouseover', (e) => mHot(hosts[mi], owner(e.target.closest('.mc')))); mGrid.addEventListener('mouseleave', () => mHot(hosts[mi], null));
  mGrid.addEventListener('click', (e) => { const h = hosts[mi], x = owner(e.target.closest('.mc')); if (x && !x.gone) mAct(h, x); });
  mAgain.textContent = MEM.reset;
  mAgain.addEventListener('click', () => { const h = hosts[mi]; h.items.forEach((x) => { x.gone = false; }); h.on = true; h.freed = 0; mBuild(); mRows.querySelector('.mgo').focus({ preventScroll: true }); });
  mBuild();
  // iPhone、iPad 裝不了 Mac 版：右上角的「下載」直接帶到 App Store
  if (/iPhone|iPad|iPod/.test(navigator.userAgent)) document.querySelector('.get').href = I.store;
  // iPhone 段落的四張畫面特寫：捲到才播一次，滑鼠移上去或點一下重播。減少動態效果時不動，一直停在最後的畫面
  if (!reduced && 'IntersectionObserver' in window) {
    const play = (li, d) => { li.style.setProperty('--d', d + 's'); li.classList.remove('wait', 'go'); void li.offsetWidth; li.classList.add('go'); };
    const seen = new IntersectionObserver((es) => es.filter((e) => e.isIntersecting).forEach((e, i) => { seen.unobserve(e.target); play(e.target, i * 0.4); }), { threshold: 0.6 });
    document.querySelectorAll('#ishots li').forEach((li) => { li.classList.add('wait'); seen.observe(li); const again = () => { if (!li.classList.contains('wait')) play(li, 0); };
      li.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') again(); }); li.addEventListener('click', again);   // 手指碰到是要左右滑，點一下才重播
    });
  }

  // ---- 手機與 Mac：畫面、文字與規則照 iPhone App。「跳到 Mac」關＝在手機打開，開＝請 Mac 打開 ----
  const duo = $('duo'), hold = $('hold'), phone = $('phone'), screen_ = $('screen'), pBoard = $('pBoard'), pChat = $('pChat'), pDialog = $('pDialog'), pAlert = $('pAlert'), finger = $('finger'), mdesk = $('mdesk');
  const H_ = I.ph, APP = { Claude: 'Claude', Codex: 'ChatGPT', ChatGPT: 'ChatGPT', Gemini: 'Gemini', Muse: 'Muse', Antigravity: 'Antigravity' };
  let toMac = false, noRemind = false, act_ = 0, seen = false, toastT = 0, pk = 1;
  const direct = (r) => r.service !== 'Antigravity';   // 手機能不能直接開到那個對話：聊天與任務都可以，示範裡的 Claude Code 開了 Remote Control；只有 Antigravity 沒有手機 App
  const chipText = (r) => (toMac ? H_.chip_mac : direct(r) ? H_.chip : H_.only.replace('#', APP[r.service]));
  const DESK = '<svg viewBox="0 0 16 14" aria-hidden="true"><path fill-rule="evenodd" d="M2 .8h12A1.200 1.200 0 0 1 15.200 2v7A1.200 1.200 0 0 1 14 10.200H9.500l.3 1.600h1.400V13H4.800v-1.200h1.400l.3-1.600H2A1.200 1.200 0 0 1 .8 9V2A1.200 1.200 0 0 1 2 .8zm.3 1.500v5.400h11.400V2.300z"/></svg>';
  const GO = '<svg viewBox="0 0 10 10" aria-hidden="true"><path d="M2 8 8 2M3.200 2H8v4.800" fill="none" stroke="currentColor" stroke-width="1.700" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const INFO = '<svg viewBox="0 0 12 12" aria-hidden="true"><circle cx="6" cy="6" r="5" fill="none" stroke="currentColor" stroke-width="1.200"/><path d="M6 5.300v3.200M6 3.400v.1" stroke="currentColor" stroke-width="1.400" stroke-linecap="round"/></svg>';

  function phoneRow(r) {
    const box = el('div', 'pitem'), card = el('button', 'rowbox pcard'), t = el('span', 't'), ic = el('span', 'ic'), m = el('span', 'm'), b = el('span', 'ps'), st = el('span', 'st'), sy = el('span', 'sy'), sx = el('span', 'sx'), tm = el('span', 'tm'), chip = el('span', 'chip');
    mark(ic, r); card.toggleAttribute('data-chat', !!r.chat); t.append(el('i', 'dot'), ic, el('span', 'tt', r.title)); m.append(el('b', '', r.project), el('span', '', where(r)));
    if (r.ctx) { const c = el('span', 'ctx', r.ctx + '%'), k = el('span', 'cache' + (r.cache <= 10 ? ' low' : '')); c.style.setProperty('--p', r.ctx); k.innerHTML = svg(BOLT); k.append(H_.min.replace('#', r.cache)); m.append(c, k); }
    st.append(sy, sx); b.append(st, tm, chip); card.append(el('i', 'sheen'), t, m, b); box.append(card);
    // 點膠囊和 Mac 一樣；做完用底下的提示說一聲
    const told = (did) => toast(fill(did === 'idle' ? (r.asked ? H_.idled_ask : H_.idled) : H_.removed, { t: r.title }));
    card.addEventListener('click', (e) => { if (!(onPill(e, st) && tapStatus(r, phoneAsk, told))) tapCard(r, card); }); const sb = statusButton(r, box, phoneAsk, told);
    const ap = el('div', 'pap'), inner = el('div'), q = el('div', 'pq'), cmd = el('code'), say = (ok) => { answer(r, ok); toast(ok ? H_.allowed : H_.denied); };
    q.append(cmd, button(I.deny, 'no', () => say(false)), button(I.allow, 'yes', () => say(true))); inner.append(q); ap.append(inner); box.append(ap);
    let last = '', mode = null;
    const draw = () => {
      if (last !== r.phase) sy.innerHTML = SYM[r.phase];
      tone(card, r); st.classList.toggle('tap', canTap(r)); sb(canTap(r)); sx.textContent = r.phase === 'block' && r.gate ? H_.auth : I.phase[r.phase]; tm.textContent = r.chat ? clock(r.at) : (r.phase === 'work' ? H_.sent : H_.stopped).replace('#', clock(r.at));
      if (mode !== toMac) { mode = toMac; chip.innerHTML = toMac ? DESK : direct(r) ? GO : INFO; chip.append(chipText(r)); chip.className = 'chip' + (toMac ? ' tomac' : direct(r) ? '' : ' weak'); }
      const can = r.phase === 'block' && !!r.gate; box.classList.toggle('can', can); inner.inert = !can; if (can) { cmd.textContent = ''; cmd.append(el('b', '', 'Bash'), '  ' + ask(r).c); }
      if (last && last !== r.phase && !reduced) card.animate([{ filter: 'brightness(1.7)' }, { filter: 'none' }], { duration: 700, easing: 'ease-out' });
      last = r.phase;
    };
    subs.push(draw); draw(); r.item = box; r.card = card; return box;
  }
  // 排序和 App 的預設一樣：需要確認、待決策、作業中、完成，待命最後（還沒回答的在上面）；同一種狀態新的在前
  const RANK = ['block', 'ask', 'work', 'done', 'idle'], sorted = () => rows.filter((r) => !r.off).sort((a, b) => RANK.indexOf(a.phase) - RANK.indexOf(b.phase) || askedFirst(a, b) || b.at - a.at);
  const pRows = $('phoneRows'); pRows.dataset.none = I.none; rows.forEach(phoneRow);   // 聊天與任務的卡片手機上也有，和 App 一樣
  const order = () => reorder(pRows, sorted().map((r) => r.item), $('pList')); order();
  function toast(text) { const n = $('pToast'); n.textContent = text; n.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => n.classList.remove('on'), 2800); }

  // 動態島：App 在前面時是空的；切到別的 App，才顯示有幾個對話在等你
  const island = () => {
    const w = rows.filter((r) => r.phase === 'block' || r.phase === 'ask'), is = $('island'), on = w.length > 0 && pChat.classList.contains('on'); is.classList.toggle('on', on);
    if (on) { const p = w.some((r) => r.phase === 'block') ? 'block' : 'ask'; is.dataset.p = p; is.firstChild.innerHTML = SYM[p]; is.lastChild.textContent = w.length; }
  };
  const layers = () => { const over = pDialog.classList.contains('on') || pAlert.classList.contains('on'), chat = pChat.classList.contains('on'); pBoard.inert = over || chat; pChat.inert = !chat; pDialog.inert = !pDialog.classList.contains('on'); pAlert.inert = !pAlert.classList.contains('on'); $('crumb').classList.toggle('on', chat); $('crumb').inert = !chat; island(); };
  const show = (n, on) => { n.classList.toggle('on', on); layers(); };

  function setMac(on) {
    toMac = on; $('phoneSwitch').setAttribute('aria-checked', on); $('bigSwitch').setAttribute('aria-checked', on); $('bigState').textContent = on ? H_.on : H_.off; duo.classList.toggle('tomac', on);
    $('jumpSay').textContent = on ? H_.say_on : H_.say_off; emit();
  }
  // 和 App 一樣：第一次打開會先說明需要什麼
  const pick_ = () => { if (toMac) setMac(false); else if (noRemind) setMac(true); else show(pDialog, true); };
  $('phoneSwitch').addEventListener('click', pick_); $('bigSwitch').addEventListener('click', () => { if (pChat.classList.contains('on')) goBack(); show(pDialog, false); setMac(!toMac); });
  $('pdNo').addEventListener('click', () => show(pDialog, false)); $('pdYes').addEventListener('click', () => { show(pDialog, false); setMac(true); });
  pDialog.addEventListener('click', (e) => { if (e.target === pDialog) show(pDialog, false); });
  $('pdSkip').addEventListener('click', () => { noRemind = !noRemind; $('pdSkip').setAttribute('aria-checked', noRemind); });

  // 在手機打開＝換到另一個 App，照 iOS 的切換：AgentJump 縮成卡片、露出桌布，對方的 App 從旁邊過來、放大，先看到啟動畫面才進到對話
  const GOING = 1500, COMING = 1050; let flips = [];
  const hop = (to) => {
    flips.forEach((a) => a.cancel()); flips = []; if (reduced) return;
    const E = 'cubic-bezier(.5,0,.15,1)', S = 0.72, at = (x, offset, easing = E) => ({ transform: `translate(${x * 78}%,26px) scale(${S})`, borderRadius: '60px', visibility: 'visible', offset, easing }), full = (offset) => ({ transform: 'none', borderRadius: '49px', visibility: 'visible', offset, easing: E });
    const tag = (x, offset, opacity) => ({ transform: `translate(calc(-50% + ${x * 271}px),0)`, opacity, offset, easing: E }), go = (n, f, duration) => flips.push(n.animate(f, { duration }));
    if (to) {
      go(pBoard, [full(0), at(0, 0.24), at(0, 0.36), at(-1, 0.62), at(-1, 0.74), at(-1.9, 1)], GOING); go(pChat, [at(1.9, 0), at(1, 0.24), at(1, 0.36), at(0, 0.62), at(0, 0.74), full(1)], GOING);
      go($('tagA'), [tag(0, 0, 0), tag(0, 0.24, 1), tag(0, 0.36, 1), tag(-1, 0.62, 1), tag(-1, 0.74, 1), tag(-1.9, 1, 0)], GOING); go($('tagB'), [tag(1.9, 0, 0), tag(1, 0.24, 1), tag(1, 0.36, 1), tag(0, 0.62, 1), tag(0, 0.74, 1), tag(0, 0.86, 0), tag(0, 1, 0)], GOING);
      go($('pSplash'), [{ opacity: 1, visibility: 'visible' }, { opacity: 1, visibility: 'visible', offset: 0.86 }, { opacity: 0, visibility: 'visible' }], GOING + 420);
    } else {
      go(pChat, [full(0), at(0, 0.3), at(0, 0.38), at(1, 0.68), at(1.9, 1)], COMING); go(pBoard, [at(-1.9, 0), at(-1, 0.3), at(-1, 0.38), at(0, 0.68), full(1)], COMING);
      go($('tagB'), [tag(0, 0, 0), tag(0, 0.3, 1), tag(0, 0.38, 1), tag(1, 0.68, 1), tag(1.9, 1, 0)], COMING); go($('tagA'), [tag(-1.9, 0, 0), tag(-1, 0.3, 1), tag(-1, 0.38, 1), tag(0, 0.68, 1), tag(0, 0.85, 0), tag(0, 1, 0)], COMING);
    }
  };
  const brand = (name, s) => { const t = $('tagB'); t.dataset.s = s; t.querySelector('.ic').dataset.s = s; t.lastChild.textContent = name; $('pIc').dataset.s = s; };
  const PV = { el: pChat, body: $('pBody'), act: $('pAct'), run: 0, look: (r) => (r.service === 'Codex' || r.service === 'ChatGPT' ? 'codex' : 'claude'), up: () => pChat.classList.contains('on'), leave: () => goBack(), repaint: (r) => talk(PV, r) };
  function openOnPhone(r) {
    retract(r.id); PV.run++; opened = r; pChat.dataset.k = PV.look(r); brand(APP[r.service], r.service); $('pTitle').textContent = r.title; talk(PV, r); show(pChat, true); hop(true); tail(PV);
    $('jumpSay').textContent = H_.did_phone.replace('#', APP[r.service]); if (r.phase === 'work') watch(PV, r);
  }
  function openApp(r) {   // Antigravity 沒有手機 App，只能開網站
    PV.run++; pChat.dataset.k = 'claude'; brand('Safari', 'Safari'); $('pTitle').textContent = 'antigravity.google'; $('pBody').textContent = ''; $('pAct').textContent = ''; const i = el('span', 'ic site'); i.dataset.s = r.service; $('pBody').append(i); show(pChat, true); hop(true); $('jumpSay').textContent = H_.did_app.replace('#', 'Safari');
  }
  function goBack() { if (!pChat.classList.contains('on')) return; PV.run++; clearInterval(PV.tick); opened = null; show(pChat, false); hop(false); if (!win.open && !held_) flush(); }
  $('crumb').addEventListener('click', goBack);

  // Mac 的桌面：先有幾個開著的視窗；請它打開時，那個對話的視窗會到最前面
  const wins = new Map();
  function macWindow(r) {
    const f = el('div', 'frame mwin'), bar = el('div', 'wbar'), tl = el('span', 'tl'), ic = el('span', 'ic'), main = el('div', 'wmain'), code = el('pre', 'wcode'), chat = el('div', 'wchat'), body = el('div', 'wbody'), act = el('div', 'wact');
    tl.append(el('i'), el('i'), el('i')); ic.dataset.s = r.service; bar.append(tl, ic, el('b', '', heading(r))); f.toggleAttribute('data-web', r.look === 'chrome' || r.look === 'safari'); chat.append(body, act); main.append(code, chat); f.append(bar, main); f.dataset.k = r.look; sourceCode(code, r);
    const v = { el: f, body, act, still: true, run: 0, look: (x) => x.look, up: () => true }; let last = '';
    const draw = () => { const k = r.phase + r.log.length; if (k !== last) { last = k; talk(v, r); } }; draw(); wins.set(r.id, { f, draw, v }); return f;
  }
  ['r4', 'r3', 'r6'].forEach((id) => mdesk.append(macWindow(byId[id]))); mdesk.inert = true;
  const front = (r) => { const w = wins.get(r.id)?.f || macWindow(r); mdesk.querySelector('.top')?.classList.remove('top'); mdesk.append(w); w.classList.add('top'); wins.get(r.id).draw(); tail(wins.get(r.id).v); $('mfront').textContent = { term: 'Terminal', code: 'Code', codex: 'ChatGPT', agy: 'Antigravity', chrome: 'Chrome', safari: 'Safari' }[r.look] || 'Claude'; return w; };
  const mini = ['block', 'ask', 'work', 'done'].map((p) => { const c = el('span', 'cnt'), b = el('b'); c.dataset.c = p; c.append(el('i'), b); $('mnotch').append(c); return [p, b, c]; });
  subs.push(() => { wins.forEach((w) => w.draw()); mini.forEach(([p, b, c]) => { const n = count(p); b.textContent = n; c.hidden = !n; }); order(); island(); });

  let macT = 0; const tuck = () => { clearTimeout(macT); $('mac').classList.remove('show'); };
  $('mac').addEventListener('pointerdown', tuck); hold.addEventListener('pointerdown', tuck);
  async function openOnMac(r, card) {
    retract(r.id); $('mac').classList.add('show'); clearTimeout(macT); macT = setTimeout(tuck, 4600);   // 窄螢幕平常不放 Mac，開的時候才滑下來
    const a = card.getBoundingClientRect();
    if (!reduced) {
      await wait(30); const d = duo.getBoundingClientRect(), s = mdesk.getBoundingClientRect(), c = card.cloneNode(true), w = card.offsetWidth, h = card.offsetHeight, k = a.width / w, x0 = a.left - d.left, y0 = a.top - d.top, W = s.width * 0.62, x1 = s.left - d.left + s.width * 0.08, y1 = s.top - d.top + s.height * 0.2, at = (x, y, sx, sy, rot) => `translate(${x}px,${y}px) rotate(${rot}deg) scale(${sx},${sy})`;
      c.className = 'rowbox pcard fly'; c.style.width = w + 'px'; c.style.height = h + 'px'; c.setAttribute('aria-hidden', 'true'); c.tabIndex = -1; duo.append(c);
      const an = c.animate([{ transform: at(x0, y0, k, k, 0), opacity: 1, easing: 'cubic-bezier(.3,0,.8,.5)' }, { transform: at((x0 + x1) / 2 + 20, Math.min(y0, y1) - 46, k * 1.1, k * 1.1, -7), opacity: 1, offset: 0.46, easing: 'cubic-bezier(.2,.5,.2,1)' }, { transform: at(x1, y1, W / w, W / w * 1.5, 0), opacity: 0.15 }], { duration: 760, fill: 'forwards' });
      await wait(640); const f = front(r); $('mac').dataset.p = r.phase; f.animate([{ transform: 'translateY(18px) scale(.9)', opacity: 0.2, filter: 'brightness(2)' }, { transform: 'none', opacity: 1, filter: 'none' }], { duration: 460, easing: 'cubic-bezier(.2,1.2,.3,1)' }); an.finished.then(() => c.remove());
    } else front(r);
    toast(H_.opened.replace('{m}', H_.mac).replace('{t}', r.title)); $('jumpSay').textContent = H_.did_mac;
  }
  function tapCard(r, card) {
    if (toMac) { openOnMac(r, card); return; }
    if (direct(r)) { openOnPhone(r); return; }
    pAsk(PA.h, H_.no_agy.replace('#', r.title), H_.anyway.replace('#', APP[r.service]), PA.no, () => openApp(r));
  }
  // 手機的對話框：開不了的對話用它說明，移除前的確認也用它（「移除」是紅字，和 iPhone 一樣）
  const PA = { h: $('paT').textContent, no: $('paNo').textContent };
  function pAsk(title, msg, goText, noText, go, red) { $('paT').textContent = title; $('paMsg').textContent = msg; $('paGo').textContent = goText; $('paGo').classList.toggle('red', !!red); $('paNo').textContent = noText; $('paGo').onclick = () => { show(pAlert, false); go(); }; show(pAlert, true); }
  function phoneAsk(r, yes) { const [title, lines] = askText(r); pAsk(title, lines.join('\n\n'), I.ask.yes, I.ask.no, yes, true); }
  $('paNo').addEventListener('click', () => show(pAlert, false));
  // 點手機的通知：那一列可以直接按允許或拒絕時就留在 App，其他照「跳到 Mac」的設定打開
  function fromAlert(r) { const away = pChat.classList.contains('on') && !reduced; retract(r.id); goBack(); show(pAlert, false); show(pDialog, false); if (r.phase === 'block' && r.gate) $('pList').scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' }); else if (away) wait(COMING + 120).then(() => tapCard(r, r.card)); else tapCard(r, r.card); }   // 在別的 App 裡點通知：先回到 AgentJump 再跳

  // ---- 自動演示：一根手指照順序操作這支手機；訪客一碰就停 ----
  const stop = () => { act_++; held_ = false; finger.classList.remove('on', 'down'); document.querySelectorAll('[data-play]').forEach((b) => b.classList.remove('on')); };
  async function demo(kind, auto) {
    stop(); const me = act_, ok = () => me === act_, where = hold.getBoundingClientRect(), aim = innerWidth > 820 ? 56 : 48;
    if (!auto && (where.top < 30 || where.bottom > innerHeight + 8)) { glide(scrollY + where.top - Math.max(aim, (innerHeight + 38 - where.height) / 2), 700); await wait(760); if (act_ !== me) return false; held_ = true; }   // 先把手機捲到看得見的地方
    const btn = document.querySelector(`[data-play=${kind}]`); held_ = true; btn.classList.add('on'); phone.style.transform = '';
    const tap = async (n, ms = 620) => {
      const s = screen_.getBoundingClientRect(), b = n.getBoundingClientRect(), k = s.width / screen_.offsetWidth; finger.style.transform = `translate(${(b.left + b.width * 0.5 - s.left) / k}px,${(b.top + b.height * 0.5 - s.top) / k}px)`; finger.classList.add('on');
      await wait(ms); if (!ok()) return false; finger.classList.add('down'); await wait(190); if (!ok()) return false; n.click(); finger.classList.remove('down'); await wait(260); return ok();
    };
    show(pDialog, false); show(pAlert, false); if (pChat.classList.contains('on')) { goBack(); await wait(reduced ? 100 : COMING + 100); if (!ok()) return false; }
    $('pList').scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' }); finger.style.transform = 'translate(174px,520px)'; await wait(420); if (!ok()) return false;
    const want = kind === 'mac';
    if (toMac !== want) {
      if (!await tap($('phoneSwitch'), 800)) return false;
      if (want && pDialog.classList.contains('on')) { await wait(900); if (!ok() || !await tap($('pdYes'), 700)) return false; }
      await wait(650); if (!ok()) return false;
    }
    if (!sorted().some(direct)) { rows.forEach((x) => { x.off = false; }); emit(); await wait(450); if (!ok()) return false; }   // 訪客把能開的都移除了：先放回來
    const r = sorted().find(direct); if (!await tap(r.card, 800)) return false;
    finger.classList.remove('on'); await wait(want ? 2600 : GOING + 2500); if (!ok()) return false;
    if (!want && !await tap($('crumb'), 700)) return false;
    await wait(want ? 400 : COMING + 200); if (ok()) { stop(); flush(); } return true;
  }
  document.querySelectorAll('[data-play]').forEach((b) => b.addEventListener('click', () => { seen = true; demo(b.dataset.play); }));
  [hold, $('bigSwitch')].forEach((n) => n.addEventListener('pointerdown', (e) => { if (e.isTrusted) { seen = true; stop(); } }, true));
  if (!reduced) new IntersectionObserver(async ([e]) => { if (!e.isIntersecting || seen) return; seen = live = true; let m = act_; await wait(500); if (m !== act_) return; if (await demo('phone', true)) { m = act_; await wait(500); if (m === act_) demo('mac', true); } }, { threshold: 0.7 }).observe(hold);

  // 手機和 Mac 的大小：看得完整、又盡量大
  const fit = () => {
    const W = duo.clientWidth, wide = innerWidth > 820; pk = clamp((innerHeight - (wide ? 110 : 76)) / 772, 0.74, wide ? 1 : 0.94); if (!wide) pk = Math.min(pk, W / 370);
    const ms = wide ? clamp((W - 370 * pk + 96) / 784, 0.5, 0.9) : W / 520; duo.style.setProperty('--pk', pk); duo.style.setProperty('--ms', ms);
  };
  addEventListener('resize', fit); fit(); setMac(false); layers();

  if (fine && !reduced) addEventListener('pointermove', (e) => {
    const r = hold.getBoundingClientRect(); if (r.bottom < 0 || r.top > vh() || finger.classList.contains('on')) return;
    phone.style.transform = `rotateY(${clamp((e.clientX - r.left - r.width / 2) / innerWidth, -0.6, 0.6) * 18}deg) rotateX(${clamp((r.top + r.height / 2 - e.clientY) / innerHeight, -0.6, 0.6) * 9}deg)`;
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

  // ---- 窄螢幕的看板（單欄）：放不下時從最不急的列收起，標題和要你處理的列永遠看得到 ----
  const narrow = matchMedia('(max-width:820px)'), sayEl = landed.querySelector('.say'), rowsEl = $('rows'); let fitKey = '';
  function fitRows() {
    const boxes = [...rowsEl.children]; boxes.forEach((b) => b.classList.remove('gone')); if (!narrow.matches) return;
    // 授權列展開有動畫，量的時候直接算展開後的高度（還沒展開時外框是 0，只能從裡面的按鈕量）
    const tall = (n) => Math.max(...[...n.children].map((c) => { const m = getComputedStyle(c); return c.offsetHeight + parseFloat(m.marginTop) + parseFloat(m.marginBottom); }));
    const hs = boxes.map((b) => b.firstElementChild.offsetHeight + (b.classList.contains('can') ? tall(b.lastElementChild.firstElementChild) : 0));
    const cs = getComputedStyle(landed), gap = parseFloat(getComputedStyle(rowsEl).rowGap) || 0, rowsNow = boxes.reduce((n, b) => n + b.offsetHeight, 0) + gap * (boxes.length - 1);
    const room = landed.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom) - sayEl.offsetHeight - (parseFloat(cs.rowGap) || 0) - (app.offsetHeight - rowsNow);
    const keep = boxes.map((_, i) => i), urgency = (i) => ['idle', 'done', 'work', 'ask', 'block'].indexOf(rowOf.get(boxes[i]).phase);
    let total = hs.reduce((n, h) => n + h, 0) + gap * (boxes.length - 1);
    while (total > room && keep.length > 3) {
      const i = keep.reduce((m, k) => (urgency(k) <= urgency(m) ? k : m)); if (urgency(i) > 2) break;   // 只剩要你處理的就不再收
      keep.splice(keep.indexOf(i), 1); boxes[i].classList.add('gone'); total -= hs[i] + gap;
    }
  }

  // ---- 主迴圈 ----
  const canvas = $('space'); let space = null;
  try { space = window.Space.create(canvas, { titles: I.titles, stale: I.stale, tabs: I.tabs, reduced, hills: [...landed.querySelectorAll('.wallpic path')].slice(2) }); } catch (e) { console.warn('WebGL', e); }
  if (!space) root.classList.add('nogl');
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); space = null; root.classList.add('nogl'); });
  if (space) {
    const P = space.ptr, mv = (x, y) => { P.x = x; P.y = y; P.on = true; };
    addEventListener('pointermove', (e) => mv(e.clientX, e.clientY), { passive: true });
    addEventListener('pointerdown', (e) => mv(e.clientX, e.clientY), { passive: true });   // 手機上點一下也算照到
    addEventListener('touchmove', (e) => mv(e.touches[0].clientX, e.touches[0].clientY), { passive: true });
    document.addEventListener('mouseleave', () => { P.on = false; });
  }
  const reds = space ? space.reds : 5, total = space ? space.count : 72;
  document.querySelectorAll('[data-n]').forEach((n) => { n.textContent = n.dataset.n === 'reds' ? reds : total; });
  let found = 0, huntStart = 0, huntTime = 0, p = 0, build = 0, intro = reduced || scrollY > 100 ? 1 : 0, prev = performance.now(), t = 40, lastY = scrollY, lastW = 0, lastH = 0;
  const score = $('score'), verdict = $('verdict');
  const drawScore = () => { score.textContent = ''; for (let i = 0; i < reds; i++) score.append(el('i', i < found ? 'on' : '')); score.append(el('span', '', found === reds ? fill(I.score_all, { s: Math.round(huntTime) }) : fill(I.score, { a: found, b: reds }))); };
  // 手機直立：標題在上、按鈕在下，中間整塊留給視窗（和 style.css 同一個條件）
  const fieldMq = matchMedia('(max-width:699px) and (orientation:portrait)'), lead = $('lead'); let field = null;
  drawScore();
  const resetHunt = () => { found = huntStart = huntTime = 0; space?.cards.forEach((c) => { c.found = c.hover = 0; }); drawScore(); };
  // 第一頁有沒有人在找。滑鼠要真的移動一小段才算（剛載入時碰到一下不算）；鍵盤移到按鈕上也算
  const langsEl = document.querySelector('.langs'); let mx = null, my = 0, went = 0;
  const poke = () => { if (seqP > 0 || seqTw || intro < 1 || found === reds) return; hunting = true; idle = 0; };
  addEventListener('pointermove', (e) => { if (mx !== null) went += Math.hypot(e.clientX - mx, e.clientY - my); mx = e.clientX; my = e.clientY; if (intro < 1) went = 0; else if (went > 30) poke(); }, { passive: true });
  addEventListener('pointerdown', poke, { passive: true }); chaos.addEventListener('focusin', poke);
  const islot = $('iconslot');

  // 星空的速度跟著隊形走：蓄力時幾乎不動、吸入時一路加速到最快、停一拍時全靜、彈出那一下再衝一次
  const after = (p) => (p - BURST) / (1 - BURST) * T_OUT / 1000;   // 彈出後過了幾秒
  const rush = (p) => (p < 0.02 || p >= 1 ? 0 : p < SUCK ? Math.pow(clamp((p / SUCK - 0.5) * 2), 3) * 1.2 : p < BURST ? 0 : 1.2 * Math.exp(-5.5 * after(p)));
  // 看板淡入只動這幾個元素的透明度（不用 CSS 變數，否則每一格都要重算整個看板的樣式）
  const calmEl = $('calm'); $('calmGo').addEventListener('click', jump); $('calmHunt').addEventListener('click', seqOut);
  // 各語言字數差很多（葡文的說明加四顆膠囊，比中文高出一百多像素），矮的畫面放不下時一級一級收：
  // 先拿掉引言和「自己找找看」，再把大標和間距收緊，最後不放說明。放得下的畫面什麼都不變。
  // 用版面位置算（offsetTop 不受進場動畫的位移、縮放影響）；只在載入、字型到齊、視窗大小改變時算
  let calmBox = null;   // 文字的上緣和半寬，給 space.js 的星空讓位
  const calmFit = () => {
    calmTight(); const kids = [...calmEl.querySelectorAll('.ckick,h2,.clead')].filter((k) => k.offsetHeight);
    calmBox = [Math.min(...kids.map((k) => k.offsetTop)), Math.max(...kids.map((k) => k.offsetWidth)) / 2];
  };
  const calmTight = () => {
    if (og) return;
    const cup = calmEl.querySelector('.cup'), kids = [...calmEl.children].filter((k) => k !== cup);
    calmEl.classList.remove('fit1', 'fit2', 'fit3');
    for (const lv of ['fit1', 'fit2', 'fit3']) {
      const flow = kids.filter((k) => k.offsetHeight); if (!flow.length) return;
      const last = flow[flow.length - 1], roof = Math.max(60, cup.offsetTop + cup.offsetHeight + 10);   // 上面要讓開瀏海下方的提示
      if (flow[0].offsetTop >= roof && last.offsetTop + last.offsetHeight <= calmEl.clientHeight - 16) return;
      calmEl.classList.add(lv);
    }
  };
  { let q = 0; calmFit(); addEventListener('resize', () => { cancelAnimationFrame(q); q = requestAnimationFrame(calmFit); }); if (document.fonts && document.fonts.ready) document.fonts.ready.then(calmFit); }
  const pinned = hero.firstElementChild, fadeIn = [landed.querySelector('.wallpic'), app, sayEl, landed.querySelector('.sample')], dockEl = $('dock'); let lastP = -1, skyA = 0;

  function loop(now) {
    // 載入時卡住一下，第一格的時間會比 prev 還早；時間差不能是負的，否則星空會被推到算不出來的位置，再也不出現
    const dt = clamp((now - prev) / 1000, 0, 0.05); prev = now; t += dt;
    const H = vh(), y = scrollY, vel = Math.abs(y - lastY) / Math.max(dt, 0.008) / H; lastY = y;
    if (space && (canvas.clientWidth !== lastW || canvas.clientHeight !== lastH)) { lastW = canvas.clientWidth; lastH = canvas.clientHeight; space.resize(); }
    if (intro < 1) intro = Math.min(1, intro + dt / 2.1);
    if (seqTw) { const k = Math.min(1, (now - seqTw.t0) / seqTw.dur), was = seqP; seqP = seqTw.from + (seqTw.to - seqTw.from) * k; if (was < SUCK && seqP >= SUCK) { seqHit = now; if (seqTw.to >= SUCK) setTimeout(() => glow?.play([urgent()]), 140); } if (k >= 1) seqTw = null; }
    else if (seqP < CALM && !space) seqIn();   // 畫不出視窗就沒得找，直接收
    else if (seqP < CALM && intro >= 1) {
      if (!peek && !langsEl.open) idle += dt;
      if (idle > (found === reds ? HOLD.DONE : hunting ? HOLD.IDLE : HOLD.READ)) seqIn();
    }
    if (y > H * 0.06 && seqP < CALM && !(seqTw && seqTw.to && seqTw.dur <= 400)) { hunting = false; idle = 0; seqTw = { t0: now, from: seqP, to: CALM, dur: 380 }; }   // 還沒收完就往下捲：快轉收完
    // 收好之後：往下捲過一小段就彈出看板，捲回頂端就收回瀏海。這一段照時間播，不跟著捲動一格一格走
    if (seqP >= CALM && !seqTw) { upDir = now < upHold || y > H * (upDir > 0 ? 0.05 : 0.1) ? 1 : -1; upMs = reduced ? (upDir > 0 ? UP_T : 0) : clamp((upMs + dt * 1000 * (upDir > 0 ? 1 : -2.2)) / UP_T) * UP_T; }
    p = seqP < CALM || seqTw ? seqP : upMs < UP_PRE ? CALM + (BURST - CALM) * upMs / UP_PRE : BURST + (1 - BURST) * (upMs - UP_PRE) / T_OUT;
    const fr = finale.getBoundingClientRect(), hr = hero.getBoundingClientRect();
    pump();
    if (hr.bottom > 0) { const key = [...rowsEl.children].map((n) => rowOf.get(n).phase[0]).join('') + innerWidth + '.' + landed.clientHeight + '.' + sayEl.offsetHeight; if (key !== fitKey) { fitKey = key; fitRows(); } }

    const out = smooth(0.06, 0.3, p), inn = smooth(0.85, 0.97, p);
    // 收進瀏海之前燈是暗的；撞進去那一刻瀏海發亮，接著出現新的第一畫面
    const pre = p < SUCK * 0.985 && !peek; if (root.classList.contains('pre') !== pre) { root.classList.toggle('pre', pre); glow?.hide(pre); }
    notch.style.setProperty('--hot', (reduced ? 0 : p < SUCK ? Math.pow(clamp((p / SUCK - 0.6) / 0.4), 3) : seqHit ? Math.exp(-(now - seqHit) / 260) : 0).toFixed(3));
    const calmK = smooth(SUCK + 0.012, SUCK + 0.04, p) * (1 - smooth(BURST - 0.035, BURST - 0.004, p)); calmEl.style.opacity = calmK; calmEl.style.visibility = calmK > 0.01 ? 'visible' : 'hidden'; calmEl.classList.toggle('on', calmK > 0.25); calmEl.inert = calmK < 0.5; calmOn = calmK > 0.5 && !og; nag(now);
    skyA = p >= SUCK ? 1 : Math.min(skyA, smooth(SUCK * 0.45, SUCK, p));   // 視窗收光才看得到桌面；把視窗放回來時跟著暗下去
    const covered = inn >= 1 && pinned.getBoundingClientRect().bottom >= canvas.clientHeight - 1;   // 桌布已經蓋滿，後面的畫布不必再畫
    const spots = []; if (space && p > SUCK * 0.8 && !covered && hr.bottom > 0) for (const n of rowsEl.children) { const b = n.getBoundingClientRect(); if (b.width && n.offsetParent) spots.push({ x: b.left, y: b.top, w: b.width, h: b.height, r: 12, state: n.dataset.p }); }   // 先量完再改樣式
    // 彈出那一刻：一圈震波、一下閃光、畫面震一下（畫在 space.js 裡）
    const hit = upDir > 0 && !reduced && p >= BURST && p < 1 ? after(p) : seqHit && !reduced && now - seqHit < 1400 ? (now - seqHit) / 1000 : -1;
    if (p !== lastP) {
      lastP = p; chaos.style.opacity = 1 - out; chaos.style.transform = `scale(${1 - out * 0.35})`; chaos.inert = p > 0.2; chaos.style.visibility = out >= 1 ? 'hidden' : '';
      // warm：動畫一開始就把看板以看不見的濃度先畫好，淡入時才不會卡在第一次繪製
      landed.classList.toggle('warm', p > 0.005); landed.classList.toggle('on', inn > 0.02); landed.classList.toggle('set', inn >= 1); landed.inert = inn < 0.5;
      fadeIn.forEach((n) => { n.style.opacity = Math.max(0.002, inn); }); dockEl.style.transform = `translate(-50%,${(1 - inn) * 110}px)`;
    }
    if (p > 0.9) live = true;
    if (win.open && win.classList.contains('desk')) { const up = Math.min(0, hr.bottom - H); win.style.translate = `0 ${up}px`; if (p < 0.85) shut(); else if (up < -H * 0.6) win.close(); }   // 視窗是桌面的一部分：捲走時一起走

    // 選單列的顏色：淺色段落（支援範圍、價格、給寫程式的人）用白底黑字，其他是深色
    const tone = !peek && papers.some((n) => { const b = n.getBoundingClientRect(); return b.top < 30 && b.bottom > 30; }) ? 'paper' : 'light';
    if (root.dataset.tone !== tone) { root.dataset.tone = tone; glow?.dim(tone !== 'light'); }

    if (places[0].getBoundingClientRect().top < H && places.at(-1).getBoundingClientRect().bottom > 0) {
      let act = hoverPlace;
      if (!act) { let best = 1e9; for (const q of places) { const b = q.getBoundingClientRect(), dd = Math.abs(b.top + b.height / 2 - H * 0.5); if (dd < best) { best = dd; act = q; } } }
      places.forEach((q) => q.classList.toggle('on', q === act));
    }

    const finIn = fr.top < H * 0.62; build += ((finIn ? 1 : 0) - build) * (reduced ? 1 : 1 - Math.exp(-dt * (finIn ? 1.5 : 4))); if (finIn && build > 0.995) build = 1;
    islot.classList.toggle('on', build > 0.93);

    if (space && !document.hidden) {
      const W = canvas.clientWidth, CH = canvas.clientHeight;
      if (covered) canvas.style.visibility = 'hidden';
      else if (hr.bottom > 0) {
        canvas.style.visibility = '';
        if (!fieldMq.matches) field = null;
        else if (p < 0.02 || !field) {   // 版面還沒開始縮小時才量
          const a = lead.getBoundingClientRect().bottom, b = score.getBoundingClientRect().top;
          if (!field || field.a !== a || field.b !== b || field.w !== W || field.h !== CH) {
            field = { a, b, w: W, h: CH, cy: CH / 2 - (a + b) / 2, rx: W * 0.46, ry: Math.max(50, (b - a) / 2 - 30) };
            chaos.style.setProperty('--f0', a + 'px'); chaos.style.setProperty('--f1', b + 'px');
          }
        }
        const hunt = p < 0.05 && intro >= 1; if (hunt && hunting && !huntStart) huntStart = t; if (hunt && huntStart && found < reds) huntTime = t - huntStart;
        const nr = notch.getBoundingClientRect(); const got = space.frame(t, dt, { mode: 'hero', p, rows: spots, hit, intro, hunt, field, sink: { x: nr.left + nr.width / 2, y: nr.top + 19 }, snap: p > 0 && p < 1, dir: p > 0.02 && p < BURST ? -1 : 1, warp: Math.max(rush(p), (1 - intro) * 0.9, 0),
          sky: { a: skyA, hit: seqHit ? (now - seqHit) / 1000 : -1, dawn: smooth(BURST, 0.88, p), h: landed.clientHeight, text: calmBox } });
        if (got.length) { found += got.length; idle = 0; drawScore(); verdict.textContent = found === reds ? fill(I.verdict_all, { s: Math.round(huntTime), n: total }) : fill(I.verdict_some, { s: Math.max(1, Math.round(huntTime)), a: found, b: reds }); }
      } else if (fr.top < H) {
        canvas.style.visibility = ''; const s = islot.getBoundingClientRect(); kickFinale *= Math.exp(-dt * 2);
        space.frame(t, dt, { mode: 'finale', slot: { x: s.left, y: s.top, w: s.width }, build, p: 0, intro: 1, warp: (1 - build) * 0.25 * (finIn ? 1 : 0) + kickFinale * 0.4 });
      } else canvas.style.visibility = 'hidden';
    }
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
  if (location.hash === '#board') scrollTo(0, boardY());
})();
