'use strict';
/* AvlodOS — встроенные приложения */
(() => {
const { h, fs } = OS;
const tryDo = (fn, title = 'Ошибка') => { try { return fn(); } catch (e) { OS.alert(title, e.message); return undefined; } };

/* ================= Проводник ================= */
OS.register({
  id: 'explorer', name: 'Проводник', icon: '📁', width: 760, height: 480,
  launch(win, { path = '/' } = {}) {
    let cwd = fs.isDir(path) ? path : '/', history = [cwd], hi = 0, selected = null;
    const addr = h('input', { class: 'input addr', 'aria-label': 'Адрес' });
    const grid = h('div', { class: 'ex-grid', tabindex: '0' });
    const status = h('div', { class: 'statusbar' });
    const side = h('aside', { class: 'ex-side' }, ['/', OS.DESKTOP, '/Документы', '/Изображения', '/Загрузки'].map(p =>
      h('button', { class: 'ex-link', onclick: () => go(p) }, (p === '/' ? '💽 Этот телефон' : OS.fileIcon('', 'dir') + ' ' + fs.basename(p)))));
    const tb = (icon, title, fn) => h('button', { class: 'tool', title, 'aria-label': title, onclick: fn, text: icon });
    const toolbar = h('div', { class: 'toolbar' },
      tb('←', 'Назад', () => { if (hi > 0) { hi--; cwd = history[hi]; render(); } }),
      tb('→', 'Вперёд', () => { if (hi < history.length - 1) { hi++; cwd = history[hi]; render(); } }),
      tb('↑', 'Вверх', () => go(fs.dirname(cwd))),
      addr,
      tb('📁+', 'Новая папка', newFolder),
      tb('📄+', 'Новый файл', newFile),
      tb('⤒', 'Загрузить с устройства', upload));
    win.body.append(h('div', { class: 'app-col' }, toolbar, h('div', { class: 'ex-main' }, side, grid), status));

    function go(p) {
      if (!fs.isDir(p)) return OS.notify('Проводник', 'Папка не найдена: ' + p);
      cwd = fs.norm(p); history = history.slice(0, hi + 1); history.push(cwd); hi = history.length - 1; render();
    }
    function render() {
      if (!fs.isDir(cwd)) cwd = '/';
      addr.value = cwd;
      win.setTitle((cwd === '/' ? 'Этот телефон' : fs.basename(cwd)) + ' — Проводник');
      const items = fs.list(cwd);
      grid.replaceChildren(...items.map(it => {
        const el = h('button', { class: 'ex-item' + (selected === it.path ? ' sel' : ''), title: it.name },
          h('span', { class: 'ex-ico', text: thumb(it) }), h('span', { class: 'ex-name', text: it.name }));
        if (OS.IMAGE_EXT.includes(OS.ext(it.name))) {
          const data = fs.read(it.path);
          if (data.startsWith('data:image')) el.firstChild.replaceChildren(h('img', { src: data, alt: '' }));
        }
        el.addEventListener('click', () => {
          if (OS.isTouch() || selected === it.path && el.dataset.clicked) return OS.openPath(it.path);
          selected = it.path; grid.querySelectorAll('.sel').forEach(x => x.classList.remove('sel')); el.classList.add('sel');
          el.dataset.clicked = '1'; setTimeout(() => delete el.dataset.clicked, 400);
          status.textContent = `${it.name} · ${it.type === 'dir' ? it.size + ' объектов' : OS.fmtSize(it.size)} · ${OS.fmtDate(it.mtime)}`;
        });
        OS.onContext(el, (e, x, y) => itemMenu(it, x, y));
        return el;
      }));
      if (!items.length) grid.append(h('div', { class: 'empty', text: 'Эта папка пуста' }));
      status.textContent = `Объектов: ${items.length}`;
    }
    const thumb = it => OS.fileIcon(it.name, it.type);
    function itemMenu(it, x, y) {
      OS.contextMenu(x, y, [
        { icon: '📂', label: 'Открыть', action: () => OS.openPath(it.path) },
        it.type === 'file' && OS.TEXT_EXT.includes(OS.ext(it.name)) && { icon: '📝', label: 'Изменить в Блокноте', action: () => OS.launch('notepad', { path: it.path }) },
        { icon: '✏️', label: 'Переименовать', action: () => rename(it) },
        { icon: '🖥️', label: 'Ярлык / копия на рабочий стол', disabled: cwd === OS.DESKTOP, action: () => tryDo(() => copyTo(it.path, OS.DESKTOP)) },
        { icon: '📦', label: 'Переместить…', action: () => moveItem(it) },
        it.type === 'file' && { icon: '⤓', label: 'Скачать на устройство', action: () => OS.download(it.name, fs.read(it.path)) },
        '-',
        { icon: '🗑️', label: 'Удалить', danger: true, action: () => del(it) }
      ]);
    }
    async function rename(it) {
      const n = await OS.prompt('Переименовать', it.name);
      if (n) tryDo(() => { const np = fs.rename(it.path, n); if (selected === it.path) selected = np; });
    }
    async function del(it) {
      if (await OS.confirm('Удалить', `Удалить «${it.name}» без возможности восстановления?`, 'Удалить', true)) tryDo(() => fs.remove(it.path));
    }
    async function moveItem(it) {
      const dest = await OS.prompt('Переместить в папку', fs.dirname(it.path), 'Путь к папке назначения, например /Документы');
      if (dest) tryDo(() => fs.move(it.path, fs.norm(dest, cwd)));
    }
    async function newFolder() {
      const n = await OS.prompt('Новая папка', fs.uniqueName(cwd, 'Новая папка'));
      if (n) tryDo(() => fs.mkdir(fs.join(cwd, n)));
    }
    async function newFile() {
      const n = await OS.prompt('Новый файл', fs.uniqueName(cwd, 'Документ', '.txt'));
      if (n) tryDo(() => { if (fs.exists(fs.join(cwd, n))) throw new Error('Уже существует: ' + n); fs.write(fs.join(cwd, n), ''); });
    }
    async function upload() {
      const f = await OS.pickDeviceFile();
      if (f) tryDo(() => { const dot = f.name.lastIndexOf('.'); const name = fs.uniqueName(cwd, dot > 0 ? f.name.slice(0, dot) : f.name, dot > 0 ? f.name.slice(dot) : ''); fs.write(fs.join(cwd, name), f.data); OS.notify('Файл загружен', name, '⤒'); });
    }
    addr.addEventListener('keydown', e => { if (e.key === 'Enter') go(fs.norm(addr.value)); });
    OS.onContext(grid, (e, x, y) => {
      if (e.target.closest('.ex-item')) return;
      OS.contextMenu(x, y, [
        { icon: '📁', label: 'Новая папка', action: newFolder },
        { icon: '📄', label: 'Новый текстовый файл', action: newFile },
        { icon: '⤒', label: 'Загрузить с устройства', action: upload },
        { icon: '⌨️', label: 'Открыть в Терминале', action: () => OS.launch('terminal', { cwd }) }
      ]);
    });
    win.onArgs = a => a.path && go(a.path);
    win.track(OS.on('fs', render));
    render();
  }
});
function copyTo(src, dir) {
  const node = fs.get(src), name = fs.basename(src);
  if (node.type === 'dir') { fs.write(fs.join(dir, fs.uniqueName(dir, name, '.lnk')), src); OS.notify('Ярлык создан', name, '🔗'); return; }
  const dot = name.lastIndexOf('.');
  fs.write(fs.join(dir, fs.uniqueName(dir, dot > 0 ? name.slice(0, dot) : name, dot > 0 ? name.slice(dot) : '')), node.content);
  OS.notify('Скопировано', name + ' → ' + fs.basename(dir), '📋');
}

/* ================= Блокнот ================= */
OS.register({
  id: 'notepad', name: 'Блокнот', icon: '📝', width: 640, height: 460,
  launch(win, { path } = {}) {
    let current = null, saved = '', size = 15, wrap = true;
    const ta = h('textarea', { class: 'np-text', spellcheck: 'false', 'aria-label': 'Текст' });
    const status = h('div', { class: 'statusbar' });
    const tb = (label, fn) => h('button', { class: 'tool text', onclick: fn, text: label });
    win.body.append(h('div', { class: 'app-col' }, h('div', { class: 'toolbar' },
      tb('Новый', async () => { if (await canDiscard()) { current = null; ta.value = saved = ''; update(); } }),
      tb('Открыть', async () => { if (!(await canDiscard())) return; const p = await OS.fileDialog({ mode: 'open', dir: current ? fs.dirname(current) : '/Документы' }); if (p) open(p); }),
      tb('Сохранить', () => save(false)),
      tb('Как…', () => save(true)),
      tb('A−', () => { size = Math.max(10, size - 1); ta.style.fontSize = size + 'px'; }),
      tb('A+', () => { size = Math.min(32, size + 1); ta.style.fontSize = size + 'px'; }),
      tb('Перенос', () => { wrap = !wrap; ta.style.whiteSpace = wrap ? 'pre-wrap' : 'pre'; })
    ), ta, status));
    const dirty = () => ta.value !== saved;
    const update = () => {
      win.setTitle((dirty() ? '● ' : '') + (current ? fs.basename(current) : 'Без имени') + ' — Блокнот');
      const lines = ta.value.split('\n').length;
      status.textContent = `${current || 'Новый файл'} · строк: ${lines} · символов: ${ta.value.length}`;
    };
    const canDiscard = async () => !dirty() || OS.confirm('Блокнот', 'Есть несохранённые изменения. Продолжить без сохранения?', 'Не сохранять', true);
    function open(p) {
      const text = tryDo(() => fs.read(p));
      if (text === undefined) return;
      current = p; ta.value = saved = text; update();
    }
    async function save(as) {
      let p = current;
      if (as || !p) p = await OS.fileDialog({ mode: 'save', dir: current ? fs.dirname(current) : '/Документы', name: current ? fs.basename(current) : 'Документ.txt' });
      if (!p) return false;
      if (p !== current && fs.exists(p) && !(await OS.confirm('Сохранить', `«${fs.basename(p)}» уже существует. Заменить?`, 'Заменить'))) return false;
      const ok = tryDo(() => { fs.write(p, ta.value); return true; }, 'Не удалось сохранить');
      if (ok) { current = p; saved = ta.value; update(); OS.notify('Сохранено', p, '💾'); }
      return !!ok;
    }
    ta.addEventListener('input', update);
    ta.addEventListener('keydown', e => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); save(e.shiftKey); }
      if (e.key === 'Tab') { e.preventDefault(); ta.setRangeText('  ', ta.selectionStart, ta.selectionEnd, 'end'); update(); }
    });
    win.beforeClose = async () => !dirty() || OS.modal('Блокнот', h('p', { text: 'Сохранить изменения перед закрытием?' }), [
      { label: 'Отмена', cancel: true, value: () => false },
      { label: 'Не сохранять', danger: true, value: () => true },
      { label: 'Сохранить', primary: true, value: () => 'save' }
    ]).then(r => r === 'save' ? save(false) : r);
    if (path) open(path); else update();
    setTimeout(() => ta.focus(), 50);
  }
});

/* ================= Калькулятор ================= */
OS.register({
  id: 'calc', name: 'Калькулятор', icon: '🧮', width: 320, height: 480,
  launch(win) {
    let cur = '0', acc = null, op = null, fresh = true, expr = '';
    const disp = h('div', { class: 'calc-disp' }), sub = h('div', { class: 'calc-sub' });
    const fmt = n => { if (!isFinite(n)) return 'Ошибка'; const s = +n.toPrecision(12); return String(s).replace('.', ','); };
    const calc = (a, b, o) => o === '+' ? a + b : o === '−' ? a - b : o === '×' ? a * b : o === '÷' ? (b === 0 ? NaN : a / b) : b;
    const num = () => parseFloat(cur.replace(',', '.'));
    const render = () => { disp.textContent = cur; sub.textContent = expr; disp.style.fontSize = cur.length > 12 ? '24px' : cur.length > 8 ? '32px' : '42px'; };
    const press = k => {
      if (cur === 'Ошибка' && k !== 'C') { cur = '0'; acc = null; op = null; expr = ''; }
      if (/^\d$/.test(k)) { cur = fresh || cur === '0' ? k : (cur.length < 16 ? cur + k : cur); fresh = false; }
      else if (k === ',') { if (fresh) { cur = '0,'; fresh = false; } else if (!cur.includes(',')) cur += ','; }
      else if (k === 'C') { cur = '0'; acc = null; op = null; fresh = true; expr = ''; }
      else if (k === 'CE') { cur = '0'; fresh = true; }
      else if (k === '⌫') { if (!fresh) cur = cur.length > 1 ? cur.slice(0, -1) : '0'; }
      else if (k === '±') { if (cur !== '0') cur = cur.startsWith('-') ? cur.slice(1) : '-' + cur; }
      else if (k === '%') { cur = fmt(acc != null ? acc * num() / 100 : num() / 100); fresh = true; }
      else if (k === '√') { expr = `√(${cur})`; cur = fmt(Math.sqrt(num())); fresh = true; }
      else if (k === 'x²') { expr = `sqr(${cur})`; cur = fmt(num() ** 2); fresh = true; }
      else if (k === '1/x') { expr = `1/(${cur})`; cur = fmt(1 / num()); fresh = true; }
      else if (['+', '−', '×', '÷'].includes(k)) {
        if (op && !fresh) { acc = calc(acc, num(), op); cur = fmt(acc); } else if (acc == null || !op) acc = num();
        op = k; fresh = true; expr = `${fmt(acc)} ${k}`;
      } else if (k === '=') {
        if (op) { const b = num(); expr = `${fmt(acc)} ${op} ${fmt(b)} =`; cur = fmt(calc(acc, b, op)); acc = null; op = null; fresh = true; }
      }
      render();
    };
    const keys = ['%', 'CE', 'C', '⌫', '1/x', 'x²', '√', '÷', '7', '8', '9', '×', '4', '5', '6', '−', '1', '2', '3', '+', '±', '0', ',', '='];
    const pad = h('div', { class: 'calc-pad' }, keys.map(k => h('button', {
      class: 'calc-key' + (/^\d$/.test(k) || k === ',' || k === '±' ? ' num' : '') + (k === '=' ? ' eq' : ''), onclick: () => press(k), text: k
    })));
    win.body.append(h('div', { class: 'calc' }, sub, disp, pad));
    win.el.tabIndex = -1;
    win.el.addEventListener('keydown', e => {
      const map = { '+': '+', '-': '−', '*': '×', '/': '÷', Enter: '=', '=': '=', Backspace: '⌫', Escape: 'C', '.': ',', ',': ',', '%': '%' };
      const k = /^\d$/.test(e.key) ? e.key : map[e.key];
      if (k) { e.preventDefault(); press(k); }
    });
    render();
  }
});

/* ================= Paint ================= */
OS.register({
  id: 'paint', name: 'Рисовалка', icon: '🎨', width: 760, height: 540,
  launch(win, { path } = {}) {
    const W = 1000, H = 700;
    const canvas = h('canvas', { width: W, height: H, class: 'paint-canvas' });
    const ctx = canvas.getContext('2d');
    let color = '#111827', size = 6, tool = 'brush', current = path || null, undo = [];
    const blank = () => { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H); };
    blank();
    const colors = ['#111827', '#ef4444', '#f97316', '#eab308', '#22c55e', '#06b6d4', '#3b82f6', '#8b5cf6', '#ec4899', '#ffffff'];
    const swatches = colors.map(c => h('button', { class: 'swatch' + (c === color ? ' sel' : ''), style: { background: c }, 'aria-label': 'Цвет ' + c, onclick: e => pickColor(c, e.currentTarget) }));
    const custom = h('input', { type: 'color', value: color, class: 'color-input', 'aria-label': 'Свой цвет', oninput: e => pickColor(e.target.value) });
    const sizeIn = h('input', { type: 'range', min: 1, max: 60, value: size, class: 'range', 'aria-label': 'Толщина', oninput: e => size = +e.target.value });
    const toolBtn = (t, label) => h('button', { class: 'tool' + (t === tool ? ' on' : ''), 'data-tool': t, title: label, onclick: e => { tool = t; win.body.querySelectorAll('[data-tool]').forEach(b => b.classList.toggle('on', b.dataset.tool === t)); }, text: label });
    const tb = (label, fn) => h('button', { class: 'tool text', onclick: fn, text: label });
    function pickColor(c, btn) { color = c; swatches.forEach(s => s.classList.remove('sel')); btn?.classList.add('sel'); }
    win.body.append(h('div', { class: 'app-col' },
      h('div', { class: 'toolbar wrap' }, toolBtn('brush', '🖌️'), toolBtn('eraser', '🧽'), toolBtn('line', '📏'), toolBtn('rect', '▭'), toolBtn('fill', '🪣'),
        sizeIn, ...swatches, custom,
        tb('↶', () => { const img = undo.pop(); if (img) ctx.putImageData(img, 0, 0); }),
        tb('Очистить', () => { pushUndo(); blank(); }), tb('Открыть', openImg), tb('Сохранить', () => save(false)), tb('⤓', () => OS.download((current ? fs.basename(current) : 'рисунок.png'), canvas.toDataURL('image/png')))),
      h('div', { class: 'paint-wrap' }, canvas)));
    const pushUndo = () => { undo.push(ctx.getImageData(0, 0, W, H)); if (undo.length > 15) undo.shift(); };
    const pos = e => { const r = canvas.getBoundingClientRect(); return [(e.clientX - r.left) * W / r.width, (e.clientY - r.top) * H / r.height]; };
    let drawing = false, start = null, snap = null, last = null;
    canvas.addEventListener('pointerdown', e => {
      e.preventDefault(); canvas.setPointerCapture(e.pointerId);
      pushUndo();
      const p = pos(e);
      if (tool === 'fill') return floodFill(p.map(Math.round), color);
      drawing = true; start = last = p; snap = ctx.getImageData(0, 0, W, H);
      ctx.lineCap = ctx.lineJoin = 'round';
      if (tool === 'brush' || tool === 'eraser') stroke(p, p);
    });
    canvas.addEventListener('pointermove', e => {
      if (!drawing) return;
      const p = pos(e);
      if (tool === 'brush' || tool === 'eraser') { stroke(last, p); last = p; }
      else {
        ctx.putImageData(snap, 0, 0);
        ctx.strokeStyle = color; ctx.lineWidth = size; ctx.beginPath();
        if (tool === 'line') { ctx.moveTo(...start); ctx.lineTo(...p); } else ctx.rect(start[0], start[1], p[0] - start[0], p[1] - start[1]);
        ctx.stroke();
      }
    });
    const end = () => { drawing = false; };
    canvas.addEventListener('pointerup', end); canvas.addEventListener('pointercancel', end);
    function stroke(a, b) {
      ctx.strokeStyle = tool === 'eraser' ? '#ffffff' : color; ctx.lineWidth = tool === 'eraser' ? size * 2 : size;
      ctx.beginPath(); ctx.moveTo(...a); ctx.lineTo(...b); ctx.stroke();
    }
    function floodFill([x, y], hex) {
      const img = ctx.getImageData(0, 0, W, H), d = img.data;
      const i0 = (y * W + x) * 4, target = [d[i0], d[i0 + 1], d[i0 + 2]];
      const fill = [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];
      const same = i => Math.abs(d[i] - target[0]) + Math.abs(d[i + 1] - target[1]) + Math.abs(d[i + 2] - target[2]) < 40;
      if (Math.abs(target[0] - fill[0]) + Math.abs(target[1] - fill[1]) + Math.abs(target[2] - fill[2]) < 3) return;
      const stack = [[x, y]];
      while (stack.length) {
        const [cx, cy] = stack.pop();
        if (cx < 0 || cy < 0 || cx >= W || cy >= H) continue;
        const i = (cy * W + cx) * 4;
        if (!same(i)) continue;
        d[i] = fill[0]; d[i + 1] = fill[1]; d[i + 2] = fill[2]; d[i + 3] = 255;
        stack.push([cx + 1, cy], [cx - 1, cy], [cx, cy + 1], [cx, cy - 1]);
      }
      ctx.putImageData(img, 0, 0);
    }
    function load(p) {
      const data = tryDo(() => fs.read(p));
      if (!data) return;
      const img = new Image();
      img.onload = () => { blank(); const k = Math.min(W / img.width, H / img.height, 1); ctx.drawImage(img, 0, 0, img.width * k, img.height * k); current = p; win.setTitle(fs.basename(p) + ' — Рисовалка'); };
      img.onerror = () => OS.alert('Рисовалка', 'Не удалось открыть изображение');
      img.src = data;
    }
    async function openImg() { const p = await OS.fileDialog({ mode: 'open', dir: '/Изображения', filter: OS.IMAGE_EXT }); if (p) load(p); }
    async function save(as) {
      let p = current;
      if (as || !p || OS.ext(p) !== 'png') p = await OS.fileDialog({ mode: 'save', dir: '/Изображения', name: fs.uniqueName('/Изображения', 'Рисунок', '.png') });
      if (!p) return;
      if (!/\.png$/i.test(p)) p += '.png';
      if (tryDo(() => { fs.write(p, canvas.toDataURL('image/png')); return true; }, 'Не удалось сохранить')) {
        current = p; win.setTitle(fs.basename(p) + ' — Рисовалка'); OS.notify('Рисунок сохранён', p, '🎨');
      }
    }
    if (path) load(path);
  }
});

/* ================= Фотографии ================= */
OS.register({
  id: 'photos', name: 'Фотографии', icon: '🖼️', width: 700, height: 500,
  launch(win, { path } = {}) {
    const img = h('img', { class: 'photo', alt: '' });
    const caption = h('div', { class: 'statusbar' });
    let list = [], idx = 0;
    const show = () => {
      if (!list.length) { caption.textContent = 'Нет изображений'; img.removeAttribute('src'); return; }
      const p = list[idx];
      img.src = fs.read(p);
      win.setTitle(fs.basename(p) + ' — Фотографии');
      caption.textContent = `${idx + 1} из ${list.length} · ${p}`;
    };
    const nav = d => { if (list.length) { idx = (idx + d + list.length) % list.length; show(); } };
    win.body.append(h('div', { class: 'app-col dark' },
      h('div', { class: 'toolbar' },
        h('button', { class: 'tool', text: '◀', 'aria-label': 'Предыдущее', onclick: () => nav(-1) }),
        h('button', { class: 'tool', text: '▶', 'aria-label': 'Следующее', onclick: () => nav(1) }),
        h('button', { class: 'tool text', text: 'Изменить', onclick: () => list[idx] && OS.launch('paint', { path: list[idx] }) }),
        h('button', { class: 'tool text', text: 'Сделать фоном', onclick: () => { if (!img.src) return; OS.settings.customWallpaper = img.src; OS.settings.wallpaper = 'custom'; OS.saveSettings(); OS.notify('Фон изменён', '', '🖼️'); } })),
      h('div', { class: 'photo-wrap' }, img), caption));
    let sx = null;
    img.addEventListener('pointerdown', e => sx = e.clientX);
    img.addEventListener('pointerup', e => { if (sx != null && Math.abs(e.clientX - sx) > 50) nav(e.clientX < sx ? 1 : -1); sx = null; });
    const dir = path ? fs.dirname(path) : '/Изображения';
    list = fs.list(dir).filter(i => i.type === 'file' && OS.IMAGE_EXT.includes(OS.ext(i.name))).map(i => i.path);
    idx = Math.max(0, list.indexOf(path));
    show();
  }
});

/* ================= Браузер ================= */
OS.register({
  id: 'browser', name: 'Браузер', icon: '🌐', width: 820, height: 560,
  launch(win, { path, url } = {}) {
    const addr = h('input', { class: 'input addr', placeholder: 'Адрес сайта или путь к .html файлу', 'aria-label': 'Адрес' });
    const frame = h('iframe', { class: 'br-frame', sandbox: 'allow-scripts allow-forms allow-popups allow-modals', referrerpolicy: 'no-referrer' });
    const note = h('div', { class: 'br-note' });
    const home = `<!doctype html><meta name=viewport content="width=device-width"><body style="font-family:system-ui;padding:24px;background:#f8fafc;color:#0f172a">
      <h2>🌐 Браузер AvlodOS</h2><p>Введите адрес сайта, например <b>example.com</b>, или путь к HTML-файлу, например <b>/Документы/Моя страница.html</b>.</p>
      <p style="color:#64748b">Многие крупные сайты запрещают показ внутри чужих окон. Для них есть кнопка ↗ — открыть в настоящем браузере.</p></body>`;
    const go = v => {
      v = (v || '').trim();
      note.textContent = '';
      if (!v || v === 'home') { addr.value = ''; frame.removeAttribute('src'); frame.srcdoc = home; win.setTitle('Браузер'); return; }
      if (v.startsWith('/')) {
        const html = tryDo(() => fs.read(v));
        if (html === undefined) return;
        addr.value = v; frame.removeAttribute('src'); frame.srcdoc = html; win.setTitle(fs.basename(v) + ' — Браузер'); return;
      }
      if (!/^https?:\/\//i.test(v)) v = 'https://' + v;
      addr.value = v; frame.removeAttribute('srcdoc'); frame.src = v; win.setTitle(v.replace(/^https?:\/\//, '') + ' — Браузер');
      note.textContent = 'Если страница пустая — сайт запрещает встраивание. Нажмите ↗.';
    };
    addr.addEventListener('keydown', e => { if (e.key === 'Enter') go(addr.value); });
    win.body.append(h('div', { class: 'app-col' },
      h('div', { class: 'toolbar' },
        h('button', { class: 'tool', text: '⌂', 'aria-label': 'Домой', onclick: () => go('home') }),
        h('button', { class: 'tool', text: '⟳', 'aria-label': 'Обновить', onclick: () => go(addr.value) }),
        addr,
        h('button', { class: 'tool', text: '↗', 'aria-label': 'Открыть в браузере устройства', onclick: () => { if (!/^https?:/.test(addr.value)) return; const B = OS.plugin('Browser'); B ? B.open({ url: addr.value }) : window.open(addr.value, '_blank', 'noopener'); } })),
      note, frame));
    win.onArgs = a => go(a.path || a.url);
    go(path || url || 'home');
  }
});

/* ================= Терминал ================= */
OS.register({
  id: 'terminal', name: 'Терминал', icon: '⌨️', width: 680, height: 420,
  launch(win, { cwd: startDir = '/' } = {}) {
    let cwd = fs.isDir(startDir) ? startDir : '/';
    const hist = [];
    let hpos = 0;
    const out = h('div', { class: 'term-out' });
    const promptEl = h('span', { class: 'term-prompt' });
    const input = h('input', { class: 'term-in', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', 'aria-label': 'Команда' });
    const term = h('div', { class: 'term', onclick: () => getSelection().isCollapsed && input.focus() }, out, h('div', { class: 'term-line' }, promptEl, input));
    win.body.append(term);
    const user = () => (OS.settings.user || 'user').toLowerCase().replace(/\s+/g, '');
    const updPrompt = () => promptEl.textContent = `${user()}@avlodos:${cwd}$ `;
    const print = (text, cls = '') => { out.append(h('div', { class: 'term-row ' + cls, text })); term.scrollTop = term.scrollHeight; };
    const tokenize = s => { const r = []; s.replace(/"([^"]*)"|'([^']*)'|(\S+)/g, (_, a, b, c) => r.push(a ?? b ?? c)); return r; };
    const P = p => fs.norm(p || '.', cwd);
    const cmds = {
      help: () => print(`Команды:
  ls [папка]          список файлов        cd <папка>        перейти
  pwd                 текущая папка        cat <файл>        показать файл
  echo текст [> файл] вывести/записать     touch <файл>      создать файл
  mkdir <папка>       создать папку        rm [-r] <путь>    удалить
  mv <путь> <папка>   переместить          ren <путь> <имя>  переименовать
  open <файл|прил.>   открыть              apps              список приложений
  find <текст>        поиск файлов         df                память
  date  whoami  neofetch  calc <выражение>  history  clear  reboot  lock
  theme dark|light    тема оформления`),
      ls: a => { const items = fs.list(P(a[0])); print(items.length ? items.map(i => (i.type === 'dir' ? '📁 ' : '📄 ') + i.name + (i.type === 'file' ? '  ' + OS.fmtSize(i.size) : '')).join('\n') : '(пусто)'); },
      dir: a => cmds.ls(a),
      cd: a => { const p = P(a[0] || '/'); if (!fs.isDir(p)) throw new Error('нет такой папки: ' + p); cwd = p; },
      pwd: () => print(cwd),
      cat: a => { if (!a[0]) throw new Error('укажите файл'); const t = fs.read(P(a[0])); print(t.startsWith('data:') ? '[двоичные данные, ' + OS.fmtSize(t.length) + ']' : t); },
      echo: a => {
        const i = a.findIndex(x => x === '>' || x === '>>');
        if (i < 0) return print(a.join(' '));
        const text = a.slice(0, i).join(' '), p = P(a[i + 1]);
        fs.write(p, a[i] === '>>' && fs.exists(p) ? fs.read(p) + '\n' + text : text);
      },
      touch: a => { const p = P(a[0]); if (!fs.exists(p)) fs.write(p, ''); },
      mkdir: a => fs.mkdir(P(a[0])),
      rm: a => {
        const r = a[0] === '-r', p = P(r ? a[1] : a[0]);
        if (!fs.exists(p)) throw new Error('не найдено: ' + p);
        if (fs.isDir(p) && !r) throw new Error('это папка, используйте rm -r');
        fs.remove(p);
      },
      mv: a => fs.move(P(a[0]), P(a[1])),
      ren: a => fs.rename(P(a[0]), a[1]),
      open: a => {
        const n = a.join(' ');
        const app = Object.values(OS.apps).find(x => x.id === n || x.name.toLowerCase() === n.toLowerCase());
        if (app) return OS.launch(app.id);
        if (fs.exists(P(n))) return OS.openPath(P(n));
        throw new Error('не найдено: ' + n);
      },
      apps: () => print(Object.values(OS.apps).map(a => `${a.icon} ${a.id.padEnd(10)} ${a.name}`).join('\n')),
      find: a => { const r = fs.search(a.join(' ')); print(r.length ? r.map(x => x.path).join('\n') : 'ничего не найдено'); },
      df: () => print(`Использовано: ${OS.fmtSize(fs.usage())} (лимит браузера обычно ~5 МБ)`),
      date: () => print(new Date().toLocaleString('ru-RU', { dateStyle: 'full', timeStyle: 'medium' })),
      whoami: () => print(user()),
      calc: a => {
        const e = a.join('').replace(/,/g, '.');
        if (!/^[\d+\-*/().%\s^]+$/.test(e)) throw new Error('допустимы только числа и + - * / ( ) ^ %');
        print(String(Function('"use strict";return (' + e.replace(/\^/g, '**') + ')')()));
      },
      neofetch: () => print(`   ▄▀▀▄     ${user()}@avlodos
  █▄▄▄▄█    ОС: AvlodOS 1.0 (веб)
  █    █    Экран: ${screen.width}×${screen.height}
            Окна: ${OS.windows.size}
            Файлы: ${OS.fmtSize(fs.usage())}
            Браузер: ${navigator.userAgent.match(/(Chrome|Firefox|Safari|Edg)\/[\d.]+/)?.[0] || 'неизвестно'}`, 'accent'),
      history: () => print(hist.map((x, i) => `${i + 1}  ${x}`).join('\n')),
      clear: () => out.replaceChildren(),
      cls: () => out.replaceChildren(),
      theme: a => { if (!['dark', 'light'].includes(a[0])) throw new Error('theme dark|light'); OS.settings.theme = a[0]; OS.saveSettings(); },
      reboot: () => OS.reboot(),
      lock: () => OS.lock(),
      exit: () => win.close()
    };
    const run = line => {
      print(promptEl.textContent + line, 'cmd');
      if (!line.trim()) return;
      hist.push(line); hpos = hist.length;
      const [c, ...args] = tokenize(line);
      const fn = cmds[c.toLowerCase()];
      if (!fn) return print(`${c}: команда не найдена. Введите help`, 'err');
      try { fn(args); } catch (e) { print(`${c}: ${e.message}`, 'err'); }
      updPrompt();
    };
    input.addEventListener('keydown', e => {
      if (e.key === 'Enter') { run(input.value); input.value = ''; }
      else if (e.key === 'ArrowUp') { e.preventDefault(); if (hpos > 0) input.value = hist[--hpos]; }
      else if (e.key === 'ArrowDown') { e.preventDefault(); hpos = Math.min(hist.length, hpos + 1); input.value = hist[hpos] || ''; }
      else if (e.key === 'Tab') {
        e.preventDefault();
        const parts = input.value.split(' '), last = parts.pop();
        const base = last.includes('/') ? last.slice(0, last.lastIndexOf('/') + 1) : '';
        const dir = P(base || '.');
        if (!fs.isDir(dir)) return;
        const m = fs.list(dir).filter(i => i.name.startsWith(last.slice(base.length)));
        if (m.length === 1) { const n = m[0].name; parts.push(base + (n.includes(' ') ? `"${n}"` : n) + (m[0].type === 'dir' ? '/' : '')); input.value = parts.join(' '); }
        else if (m.length > 1) print(m.map(i => i.name).join('   '));
      }
    });
    updPrompt();
    print('AvlodOS Терминал 1.0 — введите help для списка команд', 'accent');
    setTimeout(() => input.focus(), 50);
  }
});

/* ================= Сапёр ================= */
OS.register({
  id: 'mines', name: 'Сапёр', icon: '💣', width: 380, height: 520, single: true,
  launch(win) {
    const levels = { 'Новичок': [9, 9, 10], 'Любитель': [12, 12, 24], 'Профи': [14, 14, 40] };
    let N, M, MINES, cells, opened, flags, over, started, timer, t0, flagMode = false;
    const board = h('div', { class: 'ms-board' });
    const counter = h('span', { class: 'ms-num' }), clock = h('span', { class: 'ms-num' });
    const face = h('button', { class: 'ms-face', 'aria-label': 'Новая игра', onclick: () => reset() });
    const flagBtn = h('button', { class: 'tool text', onclick: () => { flagMode = !flagMode; flagBtn.classList.toggle('on', flagMode); flagBtn.textContent = flagMode ? '🚩 Флажки: вкл' : '🚩 Флажки: выкл'; }, text: '🚩 Флажки: выкл' });
    const level = h('select', { class: 'input small', onchange: () => reset() }, Object.keys(levels).map(k => h('option', { text: k })));
    win.body.append(h('div', { class: 'app-col ms' }, h('div', { class: 'toolbar' }, level, flagBtn), h('div', { class: 'ms-head' }, counter, face, clock), h('div', { class: 'ms-wrap' }, board)));
    function reset() {
      [N, M, MINES] = levels[level.value];
      cells = Array.from({ length: N * M }, () => ({ mine: false, n: 0 }));
      opened = 0; flags = 0; over = false; started = false; clearInterval(timer); clock.textContent = '000'; face.textContent = '🙂';
      board.style.gridTemplateColumns = `repeat(${M}, 1fr)`;
      board.replaceChildren(...cells.map((c, i) => {
        const b = h('button', { class: 'ms-cell', 'aria-label': 'Клетка' });
        b.addEventListener('click', () => flagMode ? flag(i) : open(i));
        OS.onContext(b, () => flag(i));
        c.el = b; return b;
      }));
      updCounter();
    }
    const nb = i => { const r = Math.floor(i / M), c = i % M, out = []; for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) { const rr = r + dr, cc = c + dc; if ((dr || dc) && rr >= 0 && cc >= 0 && rr < N && cc < M) out.push(rr * M + cc); } return out; };
    function plant(safe) {
      const forbidden = new Set([safe, ...nb(safe)]);
      let k = 0;
      while (k < MINES) { const i = Math.floor(Math.random() * N * M); if (!cells[i].mine && !forbidden.has(i)) { cells[i].mine = true; k++; } }
      cells.forEach((c, i) => c.n = nb(i).filter(j => cells[j].mine).length);
      started = true; t0 = Date.now();
      timer = setInterval(() => clock.textContent = String(Math.min(999, Math.floor((Date.now() - t0) / 1000))).padStart(3, '0'), 500);
    }
    const updCounter = () => counter.textContent = String(MINES - flags).padStart(3, '0');
    function flag(i) {
      const c = cells[i]; if (over || c.open) return;
      c.flag = !c.flag; flags += c.flag ? 1 : -1; c.el.textContent = c.flag ? '🚩' : ''; updCounter();
    }
    function open(i) {
      if (over) return;
      if (!started) plant(i);
      const c = cells[i];
      if (c.flag) return;
      if (c.open) { // аккорд: открыть соседей, если флажков достаточно
        const ns = nb(i);
        if (c.n && ns.filter(j => cells[j].flag).length === c.n) ns.forEach(j => !cells[j].open && !cells[j].flag && open(j));
        return;
      }
      if (c.mine) return lose(i);
      const stack = [i];
      while (stack.length) {
        const j = stack.pop(), x = cells[j];
        if (x.open || x.flag) continue;
        x.open = true; opened++;
        x.el.classList.add('open'); x.el.textContent = x.n || ''; if (x.n) x.el.dataset.n = x.n;
        if (!x.n) nb(j).forEach(k => !cells[k].open && stack.push(k));
      }
      if (opened === N * M - MINES) { over = true; clearInterval(timer); face.textContent = '😎'; OS.notify('Сапёр', `Победа за ${clock.textContent.replace(/^0+/, '') || 0} с!`, '🏆'); }
    }
    function lose(i) {
      over = true; clearInterval(timer); face.textContent = '😵';
      cells.forEach((c, j) => { if (c.mine) { c.el.textContent = '💣'; c.el.classList.add('open'); } if (j === i) c.el.classList.add('boom'); });
    }
    win.track(() => clearInterval(timer));
    reset();
  }
});

/* ================= Диспетчер задач ================= */
OS.register({
  id: 'taskmgr', name: 'Диспетчер задач', icon: '📊', width: 520, height: 420, single: true,
  launch(win) {
    const list = h('div', { class: 'tm-list' });
    const stats = h('div', { class: 'tm-stats' });
    win.body.append(h('div', { class: 'app-col pad' }, stats, h('h4', { text: 'Открытые окна' }), list));
    const render = () => {
      const mem = performance.memory ? OS.fmtSize(performance.memory.usedJSHeapSize) : 'н/д';
      stats.replaceChildren(
        h('div', { class: 'tm-card' }, h('small', { text: 'Окон' }), h('b', { text: String(OS.windows.size) })),
        h('div', { class: 'tm-card' }, h('small', { text: 'Файлы' }), h('b', { text: OS.fmtSize(fs.usage()) })),
        h('div', { class: 'tm-card' }, h('small', { text: 'Память JS' }), h('b', { text: mem })),
        h('div', { class: 'tm-card' }, h('small', { text: 'Работает' }), h('b', { text: Math.floor(performance.now() / 60000) + ' мин' })));
      list.replaceChildren(...[...OS.windows.values()].map(w => h('div', { class: 'tm-row' },
        h('span', { text: w.icon + ' ' + w.title }),
        w === win ? h('small', { class: 'muted', text: 'это окно' }) :
          h('button', { class: 'btn small danger', text: 'Снять задачу', onclick: () => w.close(true) }))));
    };
    const iv = setInterval(render, 1500);
    win.track(() => clearInterval(iv));
    win.track(OS.on('windows', () => setTimeout(render)));
    render();
  }
});

/* ================= Параметры ================= */
OS.APK_URL = 'https://github.com/tojiev1505-png/Avlod-web/releases/download/avlodos-latest/AvlodOS.apk';
OS.WALLPAPERS = {
  aurora: 'radial-gradient(ellipse at 20% 20%, #1e3a8a 0%, transparent 55%), radial-gradient(ellipse at 80% 30%, #7c3aed 0%, transparent 50%), radial-gradient(ellipse at 50% 90%, #0ea5e9 0%, transparent 55%), #0b1220',
  sunset: 'linear-gradient(160deg, #1e1b4b 0%, #7e22ce 40%, #f97316 80%, #fde68a 100%)',
  ocean: 'linear-gradient(180deg, #0c4a6e 0%, #0369a1 45%, #06b6d4 100%)',
  forest: 'radial-gradient(circle at 70% 20%, #65a30d 0%, transparent 45%), linear-gradient(170deg, #052e16, #14532d 60%, #166534)',
  night: 'radial-gradient(1px 1px at 20% 30%, #fff, transparent), radial-gradient(1px 1px at 70% 60%, #fff, transparent), radial-gradient(1.5px 1.5px at 40% 80%, #fff, transparent), radial-gradient(1px 1px at 85% 15%, #fff, transparent), radial-gradient(1px 1px at 10% 70%, #fff, transparent), linear-gradient(180deg, #020617, #1e293b)',
  mono: 'linear-gradient(135deg, #334155, #0f172a)'
};
OS.register({
  id: 'settings', name: 'Параметры', icon: '⚙️', width: 720, height: 520, single: true,
  launch(win, { tab = 'personal' } = {}) {
    const S = OS.settings;
    const nav = h('nav', { class: 'set-nav' });
    const page = h('div', { class: 'set-page' });
    const tabs = {
      personal: ['🎨 Персонализация', () => [
        h('h3', { text: 'Фон рабочего стола' }),
        h('div', { class: 'wp-grid' }, Object.entries(OS.WALLPAPERS).map(([k, v]) => h('button', {
          class: 'wp' + (S.wallpaper === k ? ' sel' : ''), style: { background: v }, 'aria-label': k, onclick: () => { S.wallpaper = k; OS.saveSettings(); show('personal'); }
        })), h('button', { class: 'wp custom' + (S.wallpaper === 'custom' ? ' sel' : ''), style: S.customWallpaper ? { backgroundImage: `url("${S.customWallpaper}")` } : {}, onclick: customWp, text: S.customWallpaper ? '' : '＋ Своё фото' })),
        h('h3', { text: 'Цвет акцента' }),
        h('div', { class: 'row' }, ['#3b82f6', '#8b5cf6', '#ec4899', '#ef4444', '#f97316', '#eab308', '#22c55e', '#14b8a6'].map(c => h('button', {
          class: 'swatch big' + (S.accent === c ? ' sel' : ''), style: { background: c }, 'aria-label': c, onclick: () => { S.accent = c; OS.saveSettings(); show('personal'); }
        }))),
        h('h3', { text: 'Тема' }),
        h('div', { class: 'row' }, [['dark', '🌙 Тёмная'], ['light', '☀️ Светлая']].map(([k, l]) => h('button', { class: 'btn' + (S.theme === k ? ' accent' : ''), text: l, onclick: () => { S.theme = k; OS.saveSettings(); show('personal'); } })))
      ]],
      account: ['👤 Учётная запись', () => {
        const name = h('input', { class: 'input', value: S.user, maxlength: 30 });
        return [h('h3', { text: 'Имя пользователя' }), name,
          h('div', { class: 'row' }, h('button', { class: 'btn accent', text: 'Сохранить', onclick: () => { S.user = name.value.trim() || 'Пользователь'; OS.saveSettings(); OS.notify('Имя изменено', S.user, '👤'); } }))];
      }],
      storage: ['💾 Хранилище', () => {
        const used = fs.usage(), pct = Math.min(100, used / (5 * 1048576) * 100);
        return [h('h3', { text: 'Память браузера' }),
          h('div', { class: 'bar' }, h('div', { style: { width: pct + '%' } })),
          h('p', { class: 'muted', text: `Занято ${OS.fmtSize(used)} из ~5 МБ. Файлы хранятся только на этом устройстве, в этом браузере.` }),
          h('h3', { text: 'Резервная копия' }),
          h('div', { class: 'row' },
            h('button', { class: 'btn accent', text: '⤓ Скачать копию', onclick: () => OS.download(`avlodos-backup-${new Date().toISOString().slice(0, 10)}.json`, fs.exportJSON(), 'application/json') }),
            h('button', { class: 'btn', text: '⤒ Восстановить из копии', onclick: restore })),
          h('h3', { text: 'Сброс' }),
          h('button', { class: 'btn danger', text: 'Стереть все файлы и настройки', onclick: wipe })];
      }],
      about: ['ℹ️ О системе', () => [
        h('div', { class: 'about' }, h('img', { src: './icon.svg', alt: '', width: 72, height: 72 }), h('div', {}, h('h2', { text: 'AvlodOS 1.0' }), h('p', { class: 'muted', text: 'Веб-система с рабочим столом для телефона и компьютера.' }))),
        OS.native ? h('p', { text: 'Установлено как Android-приложение. Файлы хранятся в памяти приложения; копии и скачанные файлы сохраняются в «Документы/AvlodOS».' }) :
          h('div', {}, h('p', { text: 'Работает в любом современном браузере. Или установите как приложение для Android:' }),
            h('a', { class: 'btn accent', href: OS.APK_URL, target: '_blank', rel: 'noopener', style: { display: 'inline-block', textDecoration: 'none' }, text: '🤖 Скачать AvlodOS.apk' })),
        h('p', { class: 'muted', text: `Экран: ${innerWidth}×${innerHeight} · ${OS.isTouch() ? 'сенсорный' : 'мышь'} · ${navigator.language}` })
      ]]
    };
    function show(k) {
      nav.querySelectorAll('button').forEach(b => b.classList.toggle('sel', b.dataset.k === k));
      page.replaceChildren(...tabs[k][1]());
    }
    nav.append(...Object.entries(tabs).map(([k, [label]]) => h('button', { 'data-k': k, text: label, onclick: () => show(k) })));
    win.body.append(h('div', { class: 'set' }, nav, page));
    async function customWp() {
      const f = await OS.pickDeviceFile('image/*');
      if (!f) return;
      const img = new Image();
      img.onload = () => {
        const k = Math.min(1, 1600 / Math.max(img.width, img.height));
        const c = h('canvas', { width: Math.round(img.width * k), height: Math.round(img.height * k) });
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        S.customWallpaper = c.toDataURL('image/jpeg', 0.82); S.wallpaper = 'custom'; OS.saveSettings(); show('personal');
      };
      img.src = f.data;
    }
    async function restore() {
      const f = await OS.pickDeviceFile('.json,application/json');
      if (!f) return;
      if (!(await OS.confirm('Восстановление', 'Текущие файлы будут заменены файлами из копии. Продолжить?', 'Восстановить', true))) return;
      tryDo(() => { fs.importJSON(f.data); OS.notify('Готово', 'Копия восстановлена', '✅'); show('storage'); });
    }
    async function wipe() {
      if (!(await OS.confirm('Сброс', 'Все ваши файлы и настройки будут удалены. Это нельзя отменить.', 'Стереть', true))) return;
      Object.keys(OS.settings).forEach(k => delete OS.settings[k]);
      Object.assign(OS.settings, OS.defaultSettings);
      OS.saveSettings(); fs.reset(); OS.reboot();
    }
    win.onArgs = a => a.tab && show(a.tab);
    show(tabs[tab] ? tab : 'personal');
  }
});
})();
