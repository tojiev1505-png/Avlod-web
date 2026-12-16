'use strict';
/* AvlodOS — оболочка: загрузка, блокировка, рабочий стол, панель задач, «Пуск» */
(() => {
const { h, $, fs } = OS;
const PINNED = ['explorer', 'notepad', 'browser', 'terminal'];
const DESKTOP_APPS = ['explorer', 'notepad', 'browser', 'terminal', 'paint', 'calc', 'mines', 'settings'];

/* ---------- Настройки → внешний вид ---------- */
const applySettings = s => {
  document.documentElement.dataset.theme = s.theme;
  document.documentElement.style.setProperty('--accent', s.accent);
  const bg = s.wallpaper === 'custom' && s.customWallpaper ? `center / cover no-repeat url("${s.customWallpaper}"), #000` : (OS.WALLPAPERS[s.wallpaper] || OS.WALLPAPERS.aurora);
  document.documentElement.style.setProperty('--wallpaper', bg);
  $('#startUser').textContent = s.user;
  $('#startAvatar').textContent = (s.user || '?').trim()[0]?.toUpperCase() || '?';
};
OS.on('settings', applySettings);
applySettings(OS.settings);

/* ---------- Часы ---------- */
const tick = () => {
  const d = new Date();
  const time = d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
  $('#clockTime').textContent = time;
  $('#clockDate').textContent = d.toLocaleDateString('ru-RU');
  $('#lockTime').textContent = time;
  $('#lockDate').textContent = d.toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' });
};
tick(); setInterval(tick, 1000);

if (navigator.getBattery) navigator.getBattery().then(b => {
  const upd = () => { const el = $('#trayBattery'); el.classList.remove('hidden'); el.textContent = (b.charging ? '⚡' : '🔋') + Math.round(b.level * 100) + '%'; };
  upd(); b.addEventListener('levelchange', upd); b.addEventListener('chargingchange', upd);
}).catch(() => {});

/* ---------- Загрузка / блокировка / питание ---------- */
const show = (id, on) => $(id).classList.toggle('hidden', !on);
OS.lock = () => { closeFlyouts(); show('#lock', true); $('#lock').classList.remove('up'); $('#lock').focus(); };
const unlock = () => {
  const l = $('#lock');
  if (l.classList.contains('hidden')) return;
  l.classList.add('up');
  setTimeout(() => { show('#lock', false); l.classList.remove('up'); }, 350);
};
const boot = (then) => {
  show('#boot', true);
  setTimeout(() => { show('#boot', false); then(); }, 1400);
};
OS.reboot = () => {
  [...OS.windows.values()].forEach(w => w.close(true));
  closeFlyouts(); show('#off', false);
  boot(() => { renderDesktop(); OS.lock(); });
};
OS.shutdown = () => {
  [...OS.windows.values()].forEach(w => w.close(true));
  closeFlyouts(); show('#off', true);
};
$('#powerOn').addEventListener('click', () => { show('#off', false); OS.reboot(); });
// Разблокировка: касание, клавиша или свайп вверх
let lockY = null;
$('#lock').addEventListener('pointerdown', e => lockY = e.clientY);
$('#lock').addEventListener('pointerup', e => { if (lockY != null && (lockY - e.clientY > 40 || Math.abs(lockY - e.clientY) < 10)) unlock(); lockY = null; });
$('#lock').addEventListener('keydown', unlock);

/* ---------- Рабочий стол ---------- */
const iconsEl = $('#icons');
const renderDesktop = () => {
  if (!fs.isDir(OS.DESKTOP)) tryMk();
  const appIcons = DESKTOP_APPS.map(id => OS.apps[id]).filter(Boolean).map(a => ({ label: a.name, icon: a.icon, open: () => OS.launch(a.id), menu: null }));
  const files = fs.isDir(OS.DESKTOP) ? fs.list(OS.DESKTOP).map(it => ({
    label: it.name, icon: OS.fileIcon(it.name, it.type), open: () => OS.openPath(it.path), item: it
  })) : [];
  iconsEl.replaceChildren(...[...appIcons, ...files].map(d => {
    const el = h('button', { class: 'd-icon', title: d.label },
      h('span', { class: 'd-ico', text: d.icon }), h('span', { class: 'd-label', text: d.label }));
    el.addEventListener('click', e => {
      e.stopPropagation();
      if (OS.isTouch() || el.classList.contains('sel')) return d.open();
      iconsEl.querySelectorAll('.sel').forEach(x => x.classList.remove('sel'));
      el.classList.add('sel');
    });
    el.addEventListener('dblclick', d.open);
    if (d.item) OS.onContext(el, (e, x, y) => OS.contextMenu(x, y, [
      { icon: '📂', label: 'Открыть', action: d.open },
      { icon: '✏️', label: 'Переименовать', action: async () => { const n = await OS.prompt('Переименовать', d.item.name); if (n) try { fs.rename(d.item.path, n); } catch (err) { OS.alert('Ошибка', err.message); } } },
      d.item.type === 'file' && { icon: '⤓', label: 'Скачать на устройство', action: () => OS.download(d.item.name, fs.read(d.item.path)) },
      '-',
      { icon: '🗑️', label: 'Удалить', danger: true, action: async () => { if (await OS.confirm('Удалить', `Удалить «${d.item.name}»?`, 'Удалить', true)) fs.remove(d.item.path); } }
    ]));
    return el;
  }));
};
const tryMk = () => { try { fs.mkdir(OS.DESKTOP); } catch {} };
OS.on('fs', ({ path } = {}) => { if (!path || path === '/' || path.startsWith(OS.DESKTOP)) renderDesktop(); });

$('#desktop').addEventListener('click', e => { if (e.target === $('#desktop') || e.target === iconsEl || e.target.id === 'windows') iconsEl.querySelectorAll('.sel').forEach(x => x.classList.remove('sel')); });
OS.onContext($('#desktop'), (e, x, y) => {
  if (e.target.closest('.window, .d-icon')) return;
  OS.contextMenu(x, y, [
    { icon: '📁', label: 'Создать папку', action: async () => { const n = await OS.prompt('Новая папка', fs.uniqueName(OS.DESKTOP, 'Новая папка')); if (n) try { fs.mkdir(fs.join(OS.DESKTOP, n)); } catch (err) { OS.alert('Ошибка', err.message); } } },
    { icon: '📄', label: 'Создать текстовый файл', action: async () => { const n = await OS.prompt('Новый файл', fs.uniqueName(OS.DESKTOP, 'Документ', '.txt')); if (n) try { if (fs.exists(fs.join(OS.DESKTOP, n))) throw new Error('Уже существует'); fs.write(fs.join(OS.DESKTOP, n), ''); } catch (err) { OS.alert('Ошибка', err.message); } } },
    '-',
    { icon: '🖼️', label: 'Персонализация', action: () => OS.launch('settings', { tab: 'personal' }) },
    { icon: '⌨️', label: 'Терминал', action: () => OS.launch('terminal', { cwd: OS.DESKTOP }) },
    { icon: '📊', label: 'Диспетчер задач', action: () => OS.launch('taskmgr') }
  ]);
});

/* ---------- Панель задач ---------- */
const tbApps = $('#tbApps');
const renderTaskbar = () => {
  const wins = [...OS.windows.values()];
  const ids = [...new Set([...PINNED, ...wins.map(w => w.app)])];
  tbApps.replaceChildren(...ids.map(id => {
    const app = OS.apps[id], mine = wins.filter(w => w.app === id);
    const active = mine.includes(OS.active) && !OS.active.minimized;
    const b = h('button', { class: 'tb-btn' + (mine.length ? ' running' : '') + (active ? ' active' : ''), title: app.name, 'aria-label': app.name },
      h('span', { text: app.icon }), mine.length > 1 ? h('i', { class: 'tb-count', text: mine.length }) : null);
    b.addEventListener('click', () => {
      closeFlyouts();
      if (!mine.length) return OS.launch(id);
      if (mine.length === 1) {
        const w = mine[0];
        if (w === OS.active && !w.minimized) w.minimize(); else { w.restore(); w.focus(); }
        return;
      }
      const r = b.getBoundingClientRect();
      OS.contextMenu(r.left, r.top - 8 - mine.length * 44 - 50, [...mine.map(w => ({ icon: w.icon, label: w.title, action: () => { w.restore(); w.focus(); } })), '-',
        { icon: '➕', label: 'Новое окно', action: () => OS.launch(id) }]);
    });
    OS.onContext(b, (e, x, y) => OS.contextMenu(x, y - 140, [
      { icon: app.icon, label: app.name + ' — новое окно', action: () => OS.launch(id) },
      mine.length && { icon: '✕', label: mine.length > 1 ? 'Закрыть все окна' : 'Закрыть окно', danger: true, action: () => mine.forEach(w => w.close()) }
    ]));
    return b;
  }));
};
OS.on('windows', renderTaskbar);

/* ---------- Меню «Пуск» ---------- */
const start = $('#startMenu'), search = $('#startSearch'), results = $('#startResults'), cal = $('#calendar');
function closeFlyouts() { start.classList.add('hidden'); cal.classList.add('hidden'); $('#startBtn').classList.remove('active'); OS.closeContext(); }
const toggleStart = () => {
  const open = start.classList.contains('hidden');
  closeFlyouts();
  if (open) {
    start.classList.remove('hidden'); $('#startBtn').classList.add('active');
    search.value = ''; renderSearch();
    if (!OS.isTouch()) setTimeout(() => search.focus(), 30);
  }
};
$('#startBtn').addEventListener('click', e => { e.stopPropagation(); toggleStart(); });
const renderStartApps = () => {
  $('#startApps').replaceChildren(...Object.values(OS.apps).map(a => h('button', { class: 'start-app', onclick: () => { closeFlyouts(); OS.launch(a.id); } },
    h('span', { class: 'sa-ico', text: a.icon }), h('span', { text: a.name }))));
};
const renderSearch = () => {
  const q = search.value.trim().toLowerCase();
  $('#startApps').classList.toggle('hidden', !!q); $('.start-title').classList.toggle('hidden', !!q);
  results.classList.toggle('hidden', !q);
  if (!q) return;
  const apps = Object.values(OS.apps).filter(a => a.name.toLowerCase().includes(q) || a.id.includes(q));
  const files = fs.search(q);
  const rows = [
    ...apps.map(a => h('button', { class: 'sr', onclick: () => { closeFlyouts(); OS.launch(a.id); } }, h('span', { text: a.icon }), h('span', { text: a.name }), h('small', { text: 'Приложение' }))),
    ...files.map(f => h('button', { class: 'sr', onclick: () => { closeFlyouts(); OS.openPath(f.path); } }, h('span', { text: OS.fileIcon(f.name, f.type) }), h('span', { text: f.name }), h('small', { text: fs.dirname(f.path) })))
  ];
  results.replaceChildren(...(rows.length ? rows : [h('div', { class: 'muted pad', text: 'Ничего не найдено' })]));
};
search.addEventListener('input', renderSearch);
search.addEventListener('keydown', e => { if (e.key === 'Enter') results.querySelector('.sr')?.click(); });
$('#btnPower').addEventListener('click', e => {
  const r = e.currentTarget.getBoundingClientRect();
  OS.contextMenu(r.left - 150, r.top - 150, [
    { icon: '🔒', label: 'Заблокировать', action: OS.lock },
    { icon: '🔄', label: 'Перезагрузка', action: OS.reboot },
    { icon: '⏻', label: 'Завершение работы', action: OS.shutdown }
  ]);
});
const fullscreen = () => {
  if (document.fullscreenElement) document.exitFullscreen?.();
  else document.documentElement.requestFullscreen?.().catch(() => OS.notify('Полный экран', 'Браузер не разрешил полноэкранный режим. Установите AvlodOS на главный экран.'));
};
$('#btnFullscreen').addEventListener('click', () => { closeFlyouts(); fullscreen(); });

/* ---------- Календарь ---------- */
let calMonth = new Date();
const renderCal = () => {
  const y = calMonth.getFullYear(), m = calMonth.getMonth(), today = new Date();
  const first = (new Date(y, m, 1).getDay() + 6) % 7, days = new Date(y, m + 1, 0).getDate();
  const cells = [];
  ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'].forEach(d => cells.push(h('b', { text: d })));
  for (let i = 0; i < first; i++) cells.push(h('span'));
  for (let d = 1; d <= days; d++) cells.push(h('span', { class: (d === today.getDate() && m === today.getMonth() && y === today.getFullYear()) ? 'today' : '', text: d }));
  cal.replaceChildren(
    h('div', { class: 'cal-big', text: today.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }) }),
    h('div', { class: 'muted', text: today.toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) }),
    h('div', { class: 'cal-head' },
      h('button', { class: 'icon-btn', text: '‹', onclick: e => { e.stopPropagation(); calMonth = new Date(y, m - 1, 1); renderCal(); } }),
      h('span', { text: calMonth.toLocaleDateString('ru-RU', { month: 'long', year: 'numeric' }) }),
      h('button', { class: 'icon-btn', text: '›', onclick: e => { e.stopPropagation(); calMonth = new Date(y, m + 1, 1); renderCal(); } })),
    h('div', { class: 'cal-grid' }, cells));
};
$('#trayClock').addEventListener('click', e => {
  e.stopPropagation();
  const open = cal.classList.contains('hidden');
  closeFlyouts();
  if (open) { calMonth = new Date(); renderCal(); cal.classList.remove('hidden'); }
});

/* ---------- Глобальные события ---------- */
document.addEventListener('pointerdown', e => {
  if (!e.target.closest('#ctxMenu')) OS.closeContext();
  if (!e.target.closest('#startMenu, #startBtn, #calendar, #trayClock, #ctxMenu')) { start.classList.add('hidden'); cal.classList.add('hidden'); $('#startBtn').classList.remove('active'); }
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') closeFlyouts();
  if (e.key === 'Meta' || (e.ctrlKey && e.key === 'Escape')) { e.preventDefault(); toggleStart(); }
  if (e.altKey && e.key === 'F4' && OS.active) { e.preventDefault(); OS.active.close(); }
});
addEventListener('resize', () => OS.windows.forEach(w => w.onResize?.()));

/* ---------- Старт ---------- */
renderStartApps();
renderDesktop();
renderTaskbar();
boot(() => OS.lock());

/* ---------- Android-приложение ---------- */
if (OS.native) {
  document.documentElement.classList.add('native');
  $('#btnFullscreen').classList.add('hidden'); // приложение и так на весь экран
  // Кнопка «Назад»: закрыть меню → диалог → окно; иначе свернуть приложение
  OS.plugin('App')?.addListener('backButton', () => {
    const modal = $('#modalLayer .modal:last-child');
    if (!$('#ctxMenu').classList.contains('hidden') || !start.classList.contains('hidden') || !cal.classList.contains('hidden')) return closeFlyouts();
    if (modal) return modal.querySelector('.modal-actions .btn')?.click();
    if (!$('#lock').classList.contains('hidden') || !$('#boot').classList.contains('hidden')) return OS.plugin('App').minimizeApp();
    if (OS.active && !OS.active.minimized) return OS.active.close();
    OS.plugin('App').minimizeApp();
  });
}
if (!OS.native && 'serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(() => {});
})();
