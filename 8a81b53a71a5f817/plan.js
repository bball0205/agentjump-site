// 訂閱（AgentJump Pro）相關的程式：首頁價格區塊的進場、升級頁的結帳、付款完成頁叫回 App。
// 只有 PLAN_LIVE=1 產生的頁面會載入（見 claude_page.py）。升級頁的設定寫在頁面裡的 #planCfg。
(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const reduced = matchMedia('(prefers-reduced-motion:reduce)').matches;

  // 升級頁、條款等頁面的語言選單：記住選的語言（和首頁同一個設定），換語言時把網址 # 後面的代碼一起帶過去
  if (document.body.classList.contains('plan-page')) {
    document.querySelectorAll('[data-lang]').forEach((a) => {
      a.hash = location.hash;
      a.addEventListener('click', () => { try { localStorage.setItem('lang', a.dataset.lang); } catch {} });
    });
    document.addEventListener('click', (e) => { const m = document.querySelector('.langs[open]'); if (m && !m.contains(e.target)) m.open = false; });
  }

  // 首頁頂列的「價格」：放得下才顯示（頂列左半邊只到瀏海為止，字多的語言或視窗窄時會被蓋到）
  const nav = document.querySelector('.nav'), link = nav && nav.querySelector('.plan-nav');
  if (link) {
    // 瀏海在正中間，收合時寬 300px，左邊還有 10px 的圓角；最後一個連結要離它至少 14px
    const fit = () => {
      nav.classList.add('fits');
      const end = nav.lastElementChild.getBoundingClientRect();
      if (end.width && end.right > document.documentElement.clientWidth / 2 - 174) nav.classList.remove('fits');
    };
    fit();
    addEventListener('resize', fit);
  }

  // 首頁的價格區塊：Pro 那張小看板捲進畫面時，下面兩列的鎖一個接一個打開
  const late = [...document.querySelectorAll('#pricing .plan-row.late')];
  if (late.length && !reduced && 'IntersectionObserver' in window) {
    late.forEach((r) => r.classList.add('shut'));
    new IntersectionObserver(([e], io) => {
      if (!e.isIntersecting) return;
      io.disconnect();
      late.forEach((r, i) => setTimeout(() => r.classList.remove('shut'), 350 + i * 320));
    }, { threshold: 0.6 }).observe(late[0].parentNode);
  }

  // 升級頁
  const up = $('planUp');
  if (up) {
    const cfg = JSON.parse($('planCfg').textContent), I = cfg.i;
    // 代碼由 Mac 版放在 # 後面帶過來（# 後面的東西不會送到網站主機）；一定是 64 個小寫十六進位字元
    const uid = (/^#(?:[^#]*&)?u=([0-9a-f]{64})(?:&|$)/.exec(location.hash) || [])[1] || '';
    // Paddle 寄出的連結（更新付款方式、補繳）會帶 ?_ptxn= 回到這一頁，Paddle.js 初始化後自己開啟結帳，這裡不擋
    const txn = /[?&]_ptxn=/.test(location.search);
    const msg = $('planMsg'), buys = [...up.querySelectorAll('.plan-buy')];
    const fail = () => { if (uid || txn) { msg.textContent = I.error; msg.classList.add('bad'); } };
    up.dataset.uid = uid ? 'yes' : txn ? 'txn' : 'no';
    if (uid) { const c = $('planCode'); c.textContent = I.code.replace('{id}', uid.slice(0, 8) + '…' + uid.slice(-4)); c.hidden = false; }
    if (!cfg.token) return;   // 還沒開放：按鈕維持停用，上面寫「即將開放」
    if (!window.Paddle) { fail(); return; }
    try {
      if (cfg.env === 'sandbox') Paddle.Environment.set('sandbox');
      Paddle.Initialize({
        token: cfg.token,
        checkout: { settings: { displayMode: 'overlay', theme: 'dark', locale: cfg.locale } },
        eventCallback: (e) => {
          if (!e || e.name !== 'checkout.closed') return;
          buys.forEach((b) => b.classList.remove('busy'));
          if (up.dataset.uid === 'txn') up.dataset.uid = 'no';
        },
      });
    } catch { fail(); return; }

    // 換成訪客當地幣別的價格（Paddle 依 IP 判斷地區）。失敗就留著美元定價
    Paddle.PricePreview({ items: [{ priceId: cfg.monthly, quantity: 1 }, { priceId: cfg.yearly, quantity: 1 }] }).then((r) => {
      const by = {};
      r.data.details.lineItems.forEach((it) => { by[it.price.id] = it; });
      const m = by[cfg.monthly], y = by[cfg.yearly];
      [['monthly', m], ['yearly', y]].forEach(([k, it]) => {
        const text = it && it.formattedTotals && (it.formattedTotals.total || it.formattedTotals.subtotal);
        if (text) up.querySelectorAll(`[data-price=${k}]`).forEach((n) => { n.textContent = text; });
      });
      const a = m && Number(m.totals.total), b = y && Number(y.totals.total), save = $('planSave');
      if (a > 0 && b > 0) { const n = Math.round((1 - b / (a * 12)) * 100); save.hidden = n < 1; if (n >= 1) save.textContent = I.save.replace('{n}', n); }
    }).catch(() => {});

    if (!uid) return;
    const done = new URL('done/', location.origin + location.pathname).href;
    buys.forEach((b) => {
      b.disabled = false;
      b.addEventListener('click', () => {
        b.classList.add('busy');
        Paddle.Checkout.open({ items: [{ priceId: cfg[b.dataset.buy], quantity: 1 }], customData: { uid }, settings: { locale: cfg.locale, successUrl: done } });
      });
    });
  }

  // 付款完成頁：自動叫回 App 一次（只在 Mac 上，重新整理不會再叫一次），按鈕隨時可以再按
  const back = $('planBack');
  if (back) {
    const mac = /^Mac/.test(navigator.platform) && navigator.maxTouchPoints < 2;
    let tried = false;
    try { tried = !!sessionStorage.getItem('planBack'); sessionStorage.setItem('planBack', '1'); } catch {}
    if (mac && !tried) setTimeout(() => { location.href = back.href; }, 600);
  }
})();
