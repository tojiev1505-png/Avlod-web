'use strict';
/* AvlodOS — ядро: события, настройки, файловая система, окна, диалоги. */
const OS = window.OS = { apps: {}, windows: new Map(), z: 20 };

/* ---------- Утилиты ---------- */
OS.$ = (sel, root = document) => root.querySelector(sel);
OS.h = (tag, attrs = {}, ...children) => {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) if (c != null && c !== false) el.append(c.nodeType ? c : document.createTextNode(String(c)));
  return el;
};
OS.isMobile = () => innerWidth < 700;
OS.isTouch = () => matchMedia('(pointer: coarse)').matches;
OS.fmtSize = n => n < 1024 ? n + ' Б' : n < 1048576 ? (n / 1024).toFixed(1) + ' КБ' : (n / 1048576).toFixed(2) + ' МБ';
OS.fmtDate = t => new Date(t).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });

/* Долгое нажатие на сенсорном экране = правый клик */
OS.onContext = (el, handler) => {
  let timer = null, sx = 0, sy = 0, fired = 0;
  el.addEventListener('contextmenu', e => {
    e.preventDefault(); e.stopPropagation();
    if (Date.now() - fired < 800) return;
    handler(e, e.clientX, e.clientY);
  });
  el.addEventListener('pointerdown', e => {
    if (e.pointerType !== 'touch') return;
    sx = e.clientX; sy = e.clientY;
    clearTimeout(timer);
    timer = setTimeout(() => { fired = Date.now(); handler(e, sx, sy); }, 550);
  });
  const cancel = e => { if (!e || e.type !== 'pointermove' || Math.hypot(e.clientX - sx, e.clientY - sy) > 10) clearTimeout(timer); };
  ['pointerup', 'pointercancel', 'pointerleave', 'pointermove'].forEach(t => el.addEventListener(t, cancel));
};

/* ---------- События ---------- */
const bus = new EventTarget();
OS.on = (type, fn) => { const h = e => fn(e.detail); bus.addEventListener(type, h); return () => bus.removeEventListener(type, h); };
OS.emit = (type, detail) => bus.dispatchEvent(new CustomEvent(type, { detail }));

/* ---------- Настройки ---------- */
const SETTINGS_KEY = 'avlodos.settings';
OS.defaultSettings = { wallpaper: 'aurora', customWallpaper: '', accent: '#3b82f6', theme: 'dark', user: 'Пользователь' };
try { OS.settings = Object.assign({}, OS.defaultSettings, JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}')); }
catch { OS.settings = Object.assign({}, OS.defaultSettings); }
OS.saveSettings = () => {
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(OS.settings)); }
  catch { OS.notify('Не хватает памяти', 'Не удалось сохранить настройки. Освободите место в «Параметры → Хранилище».'); }
  OS.emit('settings', OS.settings);
};

/* ---------- Файловая система (хранится в localStorage) ---------- */
const FS_KEY = 'avlodos.fs';
OS.DESKTOP = '/Рабочий стол';
OS.fs = (() => {
  let root;
  const now = () => Date.now();
  const dir = (children = {}) => ({ type: 'dir', children, mtime: now() });
  const file = (content = '') => ({ type: 'file', content, mtime: now() });
  const WELCOME = `Добро пожаловать в AvlodOS!

Это веб-система в стиле настольного компьютера, которая работает прямо в браузере телефона.

• Кнопка с логотипом внизу — меню «Пуск».
• Долгое нажатие (или правый клик) — контекстное меню.
• Окна можно перетаскивать за заголовок и разворачивать двойным касанием.
• Все файлы хранятся в памяти браузера на этом устройстве.
  Сделать резервную копию: Параметры → Хранилище → Скачать копию.

Попробуйте «Терминал» и введите help.`;
  const defaults = () => dir({
    'Рабочий стол': dir({ 'Добро пожаловать.txt': file(WELCOME) }),
    'Документы': dir({
      'Заметки.txt': file('Мои заметки\n\n- \n'),
      'Моя страница.html': file('<!doctype html>\n<html>\n<body style="font-family:sans-serif;padding:20px">\n  <h1>Привет из AvlodOS!</h1>\n  <p>Отредактируйте этот файл в «Блокноте» и откройте его в «Браузере».</p>\n  <button onclick="this.textContent=\'Работает!\'">Нажми меня</button>\n</body>\n</html>\n')
    }),
    'Изображения': dir(),
    'Загрузки': dir()
  });
  const load = () => {
    try { root = JSON.parse(localStorage.getItem(FS_KEY)); } catch { root = null; }
    if (!root || root.type !== 'dir') { root = defaults(); persist(); }
  };
  const persist = () => {
    try { localStorage.setItem(FS_KEY, JSON.stringify(root)); }
    catch { throw new Error('Недостаточно памяти браузера. Удалите ненужные файлы или изображения.'); }
  };
  const save = (path) => { persist(); OS.emit('fs', { path }); };
  const norm = (path, cwd = '/') => {
    const full = String(path).startsWith('/') ? String(path) : cwd + '/' + path;
    const out = [];
    for (const p of full.split('/')) { if (!p || p === '.') continue; if (p === '..') out.pop(); else out.push(p); }
    return '/' + out.join('/');
  };
  const parts = path => norm(path).split('/').filter(Boolean);
  const join = (a, b) => norm(a + '/' + b);
  const dirname = path => { const p = parts(path); p.pop(); return '/' + p.join('/'); };
  const basename = path => parts(path).pop() || '/';
  const get = path => {
    let node = root;
    for (const part of parts(path)) {
      if (node.type !== 'dir' || !Object.prototype.hasOwnProperty.call(node.children, part)) return null;
      node = node.children[part];
    }
    return node;
  };
  const validName = name => name && name !== '.' && name !== '..' && !/[\/\\]/.test(name) && name.length <= 120;
  const parentOf = path => {
    const p = parts(path), name = p.pop();
    const parent = get('/' + p.join('/'));
    if (!parent || parent.type !== 'dir') throw new Error('Папка не существует: /' + p.join('/'));
    if (!validName(name)) throw new Error('Недопустимое имя: ' + (name || '(пусто)'));
    return { parent, name };
  };
  const api = {
    norm, join, dirname, basename, get, validName,
    exists: p => !!get(p),
    isDir: p => get(p)?.type === 'dir',
    list(path) {
      const n = get(path);
      if (!n || n.type !== 'dir') throw new Error('Не папка: ' + path);
      return Object.entries(n.children).map(([name, node]) => ({
        name, path: join(path, name), type: node.type, mtime: node.mtime,
        size: node.type === 'file' ? node.content.length : Object.keys(node.children).length
      })).sort((a, b) => a.type === b.type ? a.name.localeCompare(b.name, 'ru', { numeric: true }) : a.type === 'dir' ? -1 : 1);
    },
    read(path) {
      const n = get(path);
      if (!n || n.type !== 'file') throw new Error('Файл не найден: ' + path);
      return n.content;
    },
    write(path, content) {
      const { parent, name } = parentOf(path);
      const ex = parent.children[name];
      if (ex && ex.type === 'dir') throw new Error('Это папка: ' + name);
      const backup = ex ? { ...ex } : null;
      parent.children[name] = ex ? Object.assign(ex, { content: String(content), mtime: now() }) : file(String(content));
      parent.mtime = now();
      try { save(path); } catch (e) { if (backup) parent.children[name] = backup; else delete parent.children[name]; throw e; }
    },
    mkdir(path) {
      const { parent, name } = parentOf(path);
      if (parent.children[name]) throw new Error('Уже существует: ' + name);
      parent.children[name] = dir();
      save(path);
    },
    remove(path) {
      if (norm(path) === '/') throw new Error('Нельзя удалить корень');
      const { parent, name } = parentOf(path);
      if (!parent.children[name]) throw new Error('Не найдено: ' + path);
      delete parent.children[name];
      save(path);
    },
    rename(path, newName) {
      if (!validName(newName)) throw new Error('Недопустимое имя');
      const { parent, name } = parentOf(path);
      if (!parent.children[name]) throw new Error('Не найдено: ' + path);
      if (name === newName) return path;
      if (parent.children[newName]) throw new Error('Уже существует: ' + newName);
      parent.children[newName] = parent.children[name];
      delete parent.children[name];
      save(path);
      return join(dirname(path), newName);
    },
    move(from, toDir) {
      const node = get(from);
      if (!node) throw new Error('Не найдено: ' + from);
      const dest = get(toDir);
      if (!dest || dest.type !== 'dir') throw new Error('Не папка: ' + toDir);
      const nf = norm(from), nt = norm(toDir);
      if (nt === nf || nt.startsWith(nf + '/')) throw new Error('Нельзя переместить папку внутрь себя');
      const name = basename(from);
      if (dest.children[name]) throw new Error('В папке назначения уже есть «' + name + '»');
      dest.children[name] = node;
      delete get(dirname(from)).children[name];
      save(from);
    },
    uniqueName(dirPath, base, ext = '') {
      let name = base + ext, i = 2;
      while (get(join(dirPath, name))) name = `${base} (${i++})${ext}`;
      return name;
    },
    search(query) {
      const q = query.toLowerCase(), found = [];
      const walk = (node, path) => {
        for (const [name, child] of Object.entries(node.children)) {
          const p = join(path, name);
          if (name.toLowerCase().includes(q)) found.push({ name, path: p, type: child.type });
          if (child.type === 'dir') walk(child, p);
        }
      };
      walk(root, '/');
      return found.slice(0, 30);
    },
    usage: () => (localStorage.getItem(FS_KEY) || '').length * 2,
    exportJSON: () => JSON.stringify({ format: 'avlodos-backup', version: 1, fs: root, settings: OS.settings }),
    importJSON(text) {
      const data = JSON.parse(text);
      if (data.format !== 'avlodos-backup' || data.fs?.type !== 'dir') throw new Error('Это не резервная копия AvlodOS');
      const old = root;
      root = data.fs;
      try { save('/'); } catch (e) { root = old; throw e; }
      if (data.settings) { Object.assign(OS.settings, data.settings); OS.saveSettings(); }
    },
    reset() { root = defaults(); save('/'); }
  };
  load();
  return api;
})();

/* Типы файлов */
OS.ext = name => (name.match(/\.([^.]+)$/)?.[1] || '').toLowerCase();
OS.TEXT_EXT = ['txt', 'md', 'js', 'css', 'json', 'html', 'htm', 'csv', 'log', 'xml', 'svg'];
OS.IMAGE_EXT = ['png', 'jpg', 'jpeg', 'gif', 'webp'];
OS.fileIcon = (name, type) => {
  if (type === 'dir') return '📁';
  const e = OS.ext(name);
  if (OS.IMAGE_EXT.includes(e)) return '🖼️';
  if (e === 'html' || e === 'htm') return '🌐';
  if (['js', 'css', 'json', 'xml'].includes(e)) return '📜';
  if (e === 'lnk') return '🔗';
  return '📄';
};
OS.openPath = path => {
  const node = OS.fs.get(path);
  if (!node) return OS.notify('Не найдено', path);
  if (node.type === 'dir') return OS.launch('explorer', { path });
  const e = OS.ext(path);
  if (e === 'lnk') { const t = OS.fs.read(path).trim(); return t.startsWith('/') ? OS.openPath(t) : OS.launch(t); }
  if (OS.IMAGE_EXT.includes(e)) return OS.launch('photos', { path });
  if (e === 'html' || e === 'htm') return OS.launch('browser', { path });
  OS.launch('notepad', { path });
};

/* ---------- Приложения ---------- */
OS.register = app => { OS.apps[app.id] = app; };
OS.launch = (id, args = {}) => {
  const app = OS.apps[id];
  if (!app) return OS.notify('Ошибка', 'Неизвестное приложение: ' + id);
  if (app.single) {
    const existing = [...OS.windows.values()].find(w => w.app === id);
    if (existing) { existing.restore(); existing.focus(); existing.onArgs?.(args); return existing; }
  }
  const win = OS.openWindow({ app: id, title: app.name, icon: app.icon, width: app.width, height: app.height });
  try { app.launch(win, args); }
  catch (e) { console.error(e); win.close(true); OS.notify(app.name, 'Не удалось запустить: ' + e.message); }
  return win;
};

/* ---------- Оконный менеджер ---------- */
let winSeq = 0, cascade = 0;
const TASKBAR_H = () => OS.$('#taskbar').offsetHeight || 52;
OS.openWindow = ({ app, title, icon, width = 640, height = 440 }) => {
  const id = 'w' + (++winSeq);
  const titleEl = OS.h('span', { class: 'win-title', text: title });
  const body = OS.h('div', { class: 'win-body' });
  const btn = (act, label, txt) => OS.h('button', { class: 'wc wc-' + act, 'data-act': act, 'aria-label': label, title: label, text: txt });
  const bar = OS.h('header', { class: 'titlebar' },
    OS.h('span', { class: 'win-icon', text: icon }), titleEl,
    OS.h('div', { class: 'win-controls' }, btn('min', 'Свернуть', '—'), btn('max', 'Развернуть', '☐'), btn('close', 'Закрыть', '✕')));
  const grip = OS.h('div', { class: 'resize', 'aria-hidden': 'true' });
  const el = OS.h('section', { class: 'window opening', role: 'dialog', 'aria-label': title, 'data-id': id }, bar, body, grip);
  OS.$('#windows').append(el);

  const area = { w: innerWidth, h: innerHeight - TASKBAR_H() };
  const W = Math.min(width, area.w - 16), H = Math.min(height, area.h - 16);
  const off = (cascade++ % 6) * 28;
  Object.assign(el.style, {
    width: W + 'px', height: H + 'px',
    left: Math.max(8, (area.w - W) / 2 - 80 + off) + 'px',
    top: Math.max(8, (area.h - H) / 2 - 60 + off) + 'px'
  });

  const listeners = [];
  const win = {
    id, el, body, app, title, icon, maximized: false, minimized: false,
    setTitle(t) { win.title = t; titleEl.textContent = t; el.setAttribute('aria-label', t); OS.emit('windows'); },
    track(unsub) { listeners.push(unsub); },
    beforeClose: null,
    async close(force = false) {
      if (!force && win.beforeClose && !(await win.beforeClose())) return;
      listeners.forEach(f => { try { f(); } catch {} });
      el.classList.add('closing');
      setTimeout(() => el.remove(), 160);
      OS.windows.delete(id);
      OS.emit('windows');
      OS.focusTop();
    },
    focus() {
      OS.windows.forEach(w => w.el.classList.remove('active'));
      el.style.zIndex = ++OS.z;
      el.classList.add('active');
      OS.active = win;
      OS.emit('windows');
    },
    minimize() { win.minimized = true; el.classList.add('minimized'); el.classList.remove('active'); OS.focusTop(); OS.emit('windows'); },
    restore() { win.minimized = false; el.classList.remove('minimized'); },
    toggleMax(force) {
      win.maximized = force ?? !win.maximized;
      el.classList.toggle('maximized', win.maximized);
      OS.$('.wc-max', el).textContent = win.maximized ? '❐' : '☐';
      win.onResize?.();
    }
  };
  OS.windows.set(id, win);

  bar.addEventListener('click', e => {
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'min') win.minimize();
    else if (act === 'max') win.toggleMax();
    else if (act === 'close') win.close();
  });
  bar.addEventListener('dblclick', e => { if (!e.target.closest('button')) win.toggleMax(); });
  el.addEventListener('pointerdown', () => { if (OS.active !== win) win.focus(); }, true);

  // Перетаскивание окна
  let lastTap = 0;
  bar.addEventListener('pointerdown', e => {
    if (e.target.closest('button')) return;
    if (e.pointerType === 'touch') { // двойное касание по заголовку
      if (Date.now() - lastTap < 300) { win.toggleMax(); lastTap = 0; return; }
      lastTap = Date.now();
    }
    if (win.maximized) return;
    e.preventDefault();
    const sx = e.clientX, sy = e.clientY, ox = el.offsetLeft, oy = el.offsetTop;
    bar.setPointerCapture(e.pointerId);
    const move = ev => {
      const maxY = innerHeight - TASKBAR_H() - 36;
      el.style.left = Math.min(innerWidth - 60, Math.max(60 - el.offsetWidth, ox + ev.clientX - sx)) + 'px';
      el.style.top = Math.min(maxY, Math.max(0, oy + ev.clientY - sy)) + 'px';
    };
    const up = () => { bar.removeEventListener('pointermove', move); bar.removeEventListener('pointerup', up); bar.removeEventListener('pointercancel', up); };
    bar.addEventListener('pointermove', move); bar.addEventListener('pointerup', up); bar.addEventListener('pointercancel', up);
  });
  // Изменение размера
  grip.addEventListener('pointerdown', e => {
    e.preventDefault(); e.stopPropagation();
    const sx = e.clientX, sy = e.clientY, ow = el.offsetWidth, oh = el.offsetHeight;
    grip.setPointerCapture(e.pointerId);
    const move = ev => {
      el.style.width = Math.max(260, ow + ev.clientX - sx) + 'px';
      el.style.height = Math.max(180, oh + ev.clientY - sy) + 'px';
      win.onResize?.();
    };
    const up = () => { grip.removeEventListener('pointermove', move); grip.removeEventListener('pointerup', up); };
    grip.addEventListener('pointermove', move); grip.addEventListener('pointerup', up);
  });

  if (OS.isMobile()) win.toggleMax(true);
  win.focus();
  setTimeout(() => el.classList.remove('opening'), 200);
  return win;
};
OS.focusTop = () => {
  const visible = [...OS.windows.values()].filter(w => !w.minimized).sort((a, b) => (+b.el.style.zIndex) - (+a.el.style.zIndex));
  if (visible[0]) visible[0].focus(); else { OS.active = null; OS.emit('windows'); }
};

/* ---------- Уведомления ---------- */
OS.notify = (title, text = '', icon = '🔔') => {
  const t = OS.h('div', { class: 'toast', role: 'status' },
    OS.h('span', { class: 'toast-icon', text: icon }),
    OS.h('div', {}, OS.h('b', { text: title }), text ? OS.h('div', { class: 'toast-text', text }) : null));
  OS.$('#toasts').append(t);
  t.addEventListener('click', () => t.remove());
  setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 300); }, 4200);
};

/* ---------- Контекстное меню ---------- */
OS.contextMenu = (x, y, items) => {
  const menu = OS.$('#ctxMenu');
  menu.replaceChildren(...items.filter(Boolean).map(it => it === '-' ? OS.h('hr') :
    OS.h('button', { class: 'ctx-item' + (it.danger ? ' danger' : ''), disabled: it.disabled, onclick: () => { OS.closeContext(); it.action(); } },
      OS.h('span', { class: 'ctx-ico', text: it.icon || '' }), it.label)));
  menu.classList.remove('hidden');
  const r = menu.getBoundingClientRect();
  menu.style.left = Math.max(4, Math.min(x, innerWidth - r.width - 4)) + 'px';
  menu.style.top = Math.max(4, Math.min(y, innerHeight - r.height - 4)) + 'px';
};
OS.closeContext = () => OS.$('#ctxMenu').classList.add('hidden');

/* ---------- Модальные диалоги ---------- */
OS.modal = (title, content, buttons) => new Promise(resolve => {
  const layer = OS.$('#modalLayer');
  const box = OS.h('div', { class: 'modal', role: 'alertdialog', 'aria-label': title });
  const done = v => { box.remove(); if (!layer.children.length) layer.classList.add('hidden'); resolve(v); };
  const actions = OS.h('div', { class: 'modal-actions' }, buttons.map(b =>
    OS.h('button', { class: 'btn' + (b.primary ? ' accent' : '') + (b.danger ? ' danger' : ''), onclick: () => done(b.value()) }, b.label)));
  box.append(OS.h('h3', { text: title }), content, actions);
  box.addEventListener('keydown', e => {
    if (e.key === 'Escape') done(buttons.find(b => b.cancel)?.value() ?? null);
    if (e.key === 'Enter' && e.target.tagName === 'INPUT') done(buttons.find(b => b.primary).value());
  });
  layer.append(box);
  layer.classList.remove('hidden');
  setTimeout(() => (OS.$('input', box) || OS.$('.btn.accent', box))?.focus(), 30);
});
OS.alert = (title, text) => OS.modal(title, OS.h('p', { text }), [{ label: 'OK', primary: true, value: () => true }]);
OS.confirm = (title, text, okLabel = 'Да', danger = false) => OS.modal(title, OS.h('p', { text }), [
  { label: 'Отмена', cancel: true, value: () => false },
  { label: okLabel, primary: true, danger, value: () => true }]);
OS.prompt = (title, value = '', label = '') => {
  const input = OS.h('input', { class: 'input', value });
  setTimeout(() => { const dot = value.lastIndexOf('.'); input.setSelectionRange(0, dot > 0 ? dot : value.length); }, 60);
  return OS.modal(title, OS.h('div', {}, label ? OS.h('p', { text: label }) : null, input), [
    { label: 'Отмена', cancel: true, value: () => null },
    { label: 'OK', primary: true, value: () => input.value.trim() || null }]);
};

/* Диалог выбора файла: mode = 'open' | 'save' */
OS.fileDialog = ({ mode = 'open', dir = '/Документы', name = '', filter = null } = {}) => {
  let cwd = OS.fs.isDir(dir) ? dir : '/';
  const pathEl = OS.h('div', { class: 'fd-path' });
  const listEl = OS.h('div', { class: 'fd-list' });
  const nameInput = OS.h('input', { class: 'input', value: name, placeholder: 'Имя файла' });
  let selected = null;
  const render = () => {
    pathEl.textContent = cwd;
    const items = OS.fs.list(cwd).filter(i => i.type === 'dir' || !filter || filter.includes(OS.ext(i.name)));
    const rows = [];
    if (cwd !== '/') rows.push(OS.h('button', { class: 'fd-item', onclick: () => { cwd = OS.fs.dirname(cwd); render(); } }, '⬆️ ..'));
    for (const it of items) rows.push(OS.h('button', {
      class: 'fd-item', onclick: e => {
        if (it.type === 'dir') { cwd = it.path; render(); return; }
        selected = it.path; nameInput.value = it.name;
        listEl.querySelectorAll('.fd-item').forEach(b => b.classList.remove('sel'));
        e.currentTarget.classList.add('sel');
      }
    }, OS.fileIcon(it.name, it.type) + ' ' + it.name));
    if (!items.length) rows.push(OS.h('div', { class: 'muted', text: 'Папка пуста' }));
    listEl.replaceChildren(...rows);
  };
  render();
  return OS.modal(mode === 'open' ? 'Открыть файл' : 'Сохранить как', OS.h('div', { class: 'fd' }, pathEl, listEl, nameInput), [
    { label: 'Отмена', cancel: true, value: () => null },
    { label: mode === 'open' ? 'Открыть' : 'Сохранить', primary: true, value: () => {
      const n = nameInput.value.trim();
      if (!n) return null;
      return mode === 'open' ? (selected && OS.fs.basename(selected) === n ? selected : OS.fs.join(cwd, n)) : OS.fs.join(cwd, n);
    } }]);
};

/* Скачать на реальное устройство */
/* Запущено ли как Android-приложение (Capacitor) */
OS.native = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
OS.plugin = name => OS.native ? window.Capacitor.Plugins?.[name] : null;
OS.download = async (name, data, mime = 'text/plain') => {
  const Filesystem = OS.plugin('Filesystem');
  if (Filesystem) { // в приложении: сохраняем в «Документы/AvlodOS» на телефоне
    try {
      const isData = data.startsWith('data:');
      await Filesystem.writeFile({
        path: 'AvlodOS/' + name, directory: 'DOCUMENTS', recursive: true,
        data: isData ? data.slice(data.indexOf(',') + 1) : data,
        ...(isData ? {} : { encoding: 'utf8' })
      });
      OS.notify('Сохранено на телефон', 'Документы/AvlodOS/' + name, '📲');
    } catch (e) { OS.alert('Не удалось сохранить', String(e.message || e)); }
    return;
  }
  const href = data.startsWith('data:') ? data : URL.createObjectURL(new Blob([data], { type: mime + ';charset=utf-8' }));
  const a = OS.h('a', { href, download: name });
  document.body.append(a); a.click(); a.remove();
  if (!data.startsWith('data:')) setTimeout(() => URL.revokeObjectURL(href), 2000);
};
/* Загрузить файл с устройства */
OS.pickDeviceFile = (accept = '') => new Promise(resolve => {
  const input = OS.h('input', { type: 'file', accept });
  input.onchange = () => {
    const f = input.files[0];
    if (!f) return resolve(null);
    const r = new FileReader();
    const isText = OS.TEXT_EXT.includes(OS.ext(f.name)) || f.type.startsWith('text/');
    r.onload = () => resolve({ name: f.name, data: r.result, size: f.size, isText });
    r.onerror = () => resolve(null);
    isText ? r.readAsText(f) : r.readAsDataURL(f);
  };
  input.click();
});
