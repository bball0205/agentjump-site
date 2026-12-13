'use strict';

const $ = selector => document.querySelector(selector);
const motion = matchMedia('(prefers-reduced-motion: reduce)');
const finePointer = matchMedia('(pointer: fine)');
const dialog = $('#viewer');
const content = $('.dialog-content');
const phone = $('.phone video');
const language = $('#language');
const menu = $('#menu-toggle');
let english = new URLSearchParams(location.search).get('lang') === 'en';
const t = (zh, en) => english ? en : zh;
const media = name => '../media/' + name + '-' + t('zh-Hant', 'en');
const icon = (id, cls = '') => '<svg aria-hidden="true" class="' + cls + '"><use href="#' + id + '"/></svg>';

// A short, user-enabled chime. All tones are synthesized locally.
const sound = $('#sound');
let audio;
function chime(notes) {
  if (!audio || sound.getAttribute('aria-pressed') !== 'true') return;
  notes.forEach((note, i) => {
    const start = audio.currentTime + i * 0.078;
    const wave = audio.createOscillator();
    const gain = audio.createGain();
    wave.type = 'triangle';
    wave.frequency.value = note;
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(0.09, start + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.27);
    wave.connect(gain).connect(audio.destination);
    wave.start(start);
    wave.stop(start + 0.28);
  });
}
if (!window.AudioContext) sound.hidden = true;
sound.onclick = () => {
  const enabled = sound.getAttribute('aria-pressed') === 'false';
  sound.setAttribute('aria-pressed', String(enabled));
  if (enabled) {
    audio ??= new AudioContext();
    audio.resume();
    chime([523, 659, 784, 1046]);
  }
};
document.addEventListener('click', event => {
  if (event.target.closest('a, summary, #menu-toggle, #language, #watch, .dialog-top button')) chime([660]);
});

function showMenu(open) {
  menu.setAttribute('aria-expanded', String(open));
  $('#nav').classList.toggle('visible', open);
}
menu.onclick = event => {
  const open = menu.getAttribute('aria-expanded') === 'false';
  showMenu(open);
  if (open && event.detail === 0) $('#nav a').focus();
};
document.addEventListener('click', event => {
  if (!menu.contains(event.target)) showMenu(false);
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && menu.getAttribute('aria-expanded') === 'true') {
    showMenu(false);
    menu.focus();
  }
});

// Only sample sessions live here. No calls to a local app, shell or provider.
const sessions = [
  { service:'Claude Code', logo:'claude', project:'shop-web', initial:'lock',
    title:['修正結帳頁的登入錯誤','Fix checkout login'],
    run:['正在執行結帳流程測試…','Running checkout tests…'],
    result:['結帳測試全部通過。','All checkout tests passed.'], log:'npm test -- checkout\n✓ 12 tests passed' },
  { service:'Codex', logo:'codex', project:'order-api', host:'SSH', initial:'working',
    title:['訂單匯出改用串流 CSV','Stream orders to CSV'],
    run:['正在測試大量匯出時的記憶體用量。','Measuring memory use during a large export.'],
    result:['已完成串流匯出，測試通過。','Streaming export is ready. All tests passed.'], log:'✓ export.test.ts\n✓ 100,000 rows' },
  { service:'Claude Code', logo:'claude', project:'design-system', initial:'question',
    title:['更新深色模式配色','Update the dark theme'],
    run:['正在套用你選的配色…','Applying your selection…'],
    result:['深色模式已更新。','Dark theme updated.'], log:'✓ theme.css\n✓ dark-mode.test.ts' },
  { service:'Antigravity', logo:'antigravity', project:'landing-page', initial:'done',
    title:['優化首頁載入速度','Speed up the home page'],
    result:['首屏圖片已壓縮，其他圖片會在需要時載入。','The hero is compressed. Below-the-fold images now load on demand.'], log:'✓ Lighthouse  83 → 98' }
];
function phaseLabel(phase) {
  return {lock:t('需要授權','Approval'),working:t('作業中','Working'),question:t('待決策','Decision'),done:t('已完成','Done')}[phase];
}
function serviceIcon(task) {
  return task.logo === 'codex' ? '<img src="codex.png" class="agent" alt="">' : icon(task.logo, 'agent');
}
function badge(phase) {
  return '<span class="status">' + icon(phase) + phaseLabel(phase) + '</span>';
}
function row(task) {
  task.button.dataset.phase = task.phase;
  task.button.innerHTML = '<span class="status-light"></span>' + serviceIcon(task) +
    '<span class="task"><b>' + t(...task.title) + '</b><small>' + task.service + ' · ' + task.project +
    '<span> · ' + (task.host || t('本機', 'Local')) + '</span></small></span>' +
    badge(task.phase) + icon('jump', 'jump');
}
function reset() {
  $('.bubble').textContent = '';
  sessions.forEach(task => {
    clearTimeout(task.timer);
    task.phase = task.initial;
    task.timer = null;
    task.denied = false;
    task.choice = '';
    row(task);
  });
}
for (const task of sessions) {
  task.button = document.createElement('button');
  task.button.className = 'session';
  task.button.setAttribute('aria-haspopup','dialog');
  task.button.onclick = () => {
    chime([440, 659]);
    openSession(task);
    if (task.phase === 'working' && !task.timer) finishLater(task);
  };
  $('.sessions').append(task.button);
}
$('#reset').onclick = () => {
  reset();
  chime([784, 587, 523]);
};
let active;
function finishLater(task) {
  task.timer = setTimeout(() => {
    task.timer = null;
    task.phase = 'done';
    row(task);
    if (active === task && dialog.open) openSession(task);
    if (!document.hidden && !dialog.classList.contains('movie')) chime([784, 1047]);
    if (sessions.every(item => item.phase === 'done')) celebrate();
  }, 3700);
}
function answer(task, choice) {
  task.denied = task.phase === 'lock' && choice === 0;
  if (task.phase === 'question') task.choice = choice ? '#141c33' : '#101010';
  task.phase = task.denied ? 'question' : 'working';
  row(task);
  if (!task.denied) finishLater(task);
  dialog.close();
  chime(task.denied ? [440,330] : [523,659,784]);
}
function openSession(task) {
  active = task;
  dialog.classList.remove('movie');
  $('#viewer-title').innerHTML = serviceIcon(task) + task.service + ' · ' + task.project;
  let copy, log, options;
  if (task.phase === 'lock') {
    copy = t('可以執行結帳流程測試嗎？', 'May I run the checkout tests?');
    log = 'npm test -- checkout';
    options = [t('拒絕','Deny'), t('允許一次','Allow once')];
  } else if (task.denied) {
    copy = t('已拒絕執行測試。Claude 正等你提供下一步指示。', 'Request denied. Claude is waiting for further instructions.');
    options = [t('重新查看請求','Review request again')];
  } else if (task.phase === 'question') {
    copy = t('深色模式的背景要用哪種顏色？', 'Which background should I use for dark mode?');
    options = [t('石墨黑','Graphite'),t('午夜藍','Midnight blue')];
  } else if (task.phase === 'working') {
    copy = t(...task.run);
    log = task.choice ? '--background: ' + task.choice : t('執行中…','Running…');
  } else {
    copy = t(...task.result);
    log = task.log + (task.choice ? '\n--background: ' + task.choice : '');
  }
  const note = task.phase === 'lock'
    ? t('模擬本機 Claude 授權。可在 AgentJump「設定 › 進階」開啟。此示範不會執行指令。','Enable local Claude approvals in AgentJump → Settings → Advanced. This demo runs no commands.')
    : t('原對話的互動示範，僅使用範例資料。','A simulated conversation using sample data.');
  content.innerHTML = '<div class="conversation" data-phase="' + task.phase + '">' + badge(task.phase) +
    '<h3>' + t(...task.title) + '</h3><p role="status">' + copy + '</p>' +
    (log ? '<code>' + log + '</code>' : '') +
    '<div class="replies"></div><small>' + note + '</small></div>';
  options?.forEach((text, i) => {
    const button = document.createElement('button');
    button.textContent = text;
    button.onclick = () => {
      if (!task.denied) return answer(task, i);
      task.denied = false;
      task.phase = 'lock';
      row(task);
      openSession(task);
      $('.replies button').focus();
    };
    $('.replies').append(button);
  });
  if (!dialog.open) dialog.showModal();
}

$('#watch').onclick = () => {
  active = null;
  dialog.classList.add('movie');
  $('#viewer-title').textContent = t('AgentJump · Mac 版實錄','AgentJump · Mac app recording');
  const video = document.createElement('video');
  video.controls = video.muted = video.playsInline = video.loop = true;
  video.poster = media('mac') + '.jpg';
  video.src = media('mac') + '.mp4';
  content.replaceChildren(video);
  dialog.showModal();
  video.play().catch(() => {}); // Native controls remain available if autoplay is disabled.
};
$('.dialog-top button').onclick = () => dialog.close();
dialog.onclick = event => { if (event.target === dialog) dialog.close(); };
dialog.onclose = () => {
  active = null;
  content.querySelector('video')?.pause();
  content.replaceChildren();
  dialog.classList.remove('movie');
};
document.querySelectorAll('.choices details').forEach((item,i,list) => {
  item.ontoggle = () => {
    if (item.open) {
      list.forEach(other => { if (other !== item) other.open = false; });
      $('.exhibit').dataset.view = i;
    } else if (![...list].some(other => other.open)) {
      $('.exhibit').dataset.view = 0;
    }
  };
});

let phoneVisible = false;
function playPreview() {
  if (phoneVisible && !motion.matches) phone.play().catch(() => {});
  else phone.pause();
}
new IntersectionObserver(entries => {
  phoneVisible = entries[0].isIntersecting;
  playPreview();
}, {threshold:.15}).observe(phone);
motion.addEventListener('change', playPreview);

const chineseTitle = document.title;
function translate() {
  $('.bubble').textContent = '';
  document.documentElement.lang = t('zh-Hant-TW','en');
  document.title = t(chineseTitle, 'AgentJump — Every AI chat, one click away');
  for (const el of document.querySelectorAll('[data-en]')) {
    el.dataset.zh ??= el.innerHTML;
    if (english) el.textContent = el.dataset.en;
    else el.innerHTML = el.dataset.zh;
  }
  for (const el of document.querySelectorAll('[data-label]')) {
    const attr = el.hasAttribute('alt') ? 'alt' : 'aria-label';
    el.dataset.original ??= el.getAttribute(attr);
    el.setAttribute(attr, t(el.dataset.original,el.dataset.label));
    if (el.title) el.title = el.getAttribute(attr);
  }
  document.querySelectorAll('.privacy').forEach(a => a.href = t('../privacy.html','../en/privacy.html'));
  $('.exhibit>img').src = media('mac') + '.jpg';
  phone.poster = media('iphone') + '.jpg';
  phone.src = media('iphone') + '.mp4';
  playPreview();
  sessions.forEach(row);
}
language.onclick = () => {
  english = !english;
  const url = new URL(location.href);
  if (english) url.searchParams.set('lang','en');
  else url.searchParams.delete('lang');
  history.replaceState(null, '', url);
  translate();
};
reset();
translate();

// Scenery stays still for touch and reduced-motion users.
const stars = $('.stars');
for (let i = 0; i < (finePointer.matches ? 68 : 22); i++) {
  const star = document.createElement('i');
  star.style.left = Math.random() * 100 + '%';
  star.style.top = Math.random() * 100 + '%';
  star.style.width = star.style.height = (i % 4 === 0 ? 3 : 2) + 'px';
  star.style.animationDelay = -Math.random() * 10 + 's';
  stars.appendChild(star);
}
const scene = $('.scenery');
$('.hero').onpointermove = event => {
  if (motion.matches || !finePointer.matches || innerWidth <= 800) return;
  scene.style.setProperty('--x', (0.5 - event.clientX / innerWidth) * 16 + 'px');
  scene.style.setProperty('--y', (0.5 - event.clientY / innerHeight) * 10 + 'px');
};
const cat = $('.cat');
let bubbleTimer;
function celebrate() {
  const pending = sessions.filter(item => ['lock','question'].includes(item.phase)).length;
  const busy = sessions.some(item => item.phase === 'working');
  $('.bubble').textContent = pending
    ? t('有 ' + pending + ' 個對話在等你！', pending + ' waiting for you!')
    : busy ? t('還在忙，休息一下吧！','Still running. Take a break!') : t('全部完成了！','All done!');
  clearTimeout(bubbleTimer);
  bubbleTimer = setTimeout(() => { $('.bubble').textContent = ''; }, 2600);
  chime([659, 988, 1319]);
  if (!motion.matches) {
    cat.animate([
      {transform:'scale(1.1,.85)'},{transform:'translateY(-40px) rotate(-8deg)'},
      {transform:'scale(1.1,.9)'},{transform:'none'}
    ], {duration:460, easing:'ease-out'});
  }
  const heart = document.createElement('span');
  heart.className = 'heart';
  heart.textContent = '♥';
  cat.appendChild(heart);
  setTimeout(() => heart.remove(), 850);
}
cat.onclick = celebrate;
