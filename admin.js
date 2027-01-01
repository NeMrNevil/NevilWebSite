// Админ-панель. Паролей и токенов в этом файле нет и быть не должно.
(function(){
const API = 'https://api.github.com/repos/NeMrNevil/NevilWebSite';
const STORE = 'nevil_admin';
let token = '', box, body, msg, cfg, html;

const enc = new TextEncoder();
const b64 = buf => { let s = ''; new Uint8Array(buf).forEach(c => s += String.fromCharCode(c)); return btoa(s); };
const unb64 = s => Uint8Array.from(atob(s.replace(/\s/g, '')), c => c.charCodeAt(0));

// токен хранится в этом браузере зашифрованным логином и паролем
async function key(login, pass, salt){
  const base = await crypto.subtle.importKey('raw', enc.encode(login + '\n' + pass), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name:'PBKDF2', salt, iterations:600000, hash:'SHA-256' }, base,
    { name:'AES-GCM', length:256 }, false, ['encrypt','decrypt']);
}
async function api(path, opt = {}){
  const r = await fetch(API + path, { ...opt, cache:'no-store',
    headers:{ Authorization:'Bearer ' + token, Accept:'application/vnd.github+json' } });
  if (!r.ok) throw new Error('GitHub ответил ' + r.status);
  return r.json();
}
function el(tag, props = {}, ...kids){
  const e = Object.assign(document.createElement(tag), props);
  e.append(...kids);
  return e;
}
function field(label, value, type = 'text'){
  const input = type === 'area' ? el('textarea', { rows:3 }) : el('input', { type });
  if (type !== 'file') input.value = value || '';
  body.append(el('label', {}, label, input));
  return input;
}
const title = t => body.append(el('h3', { textContent:t }));
const button = (t, fn) => el('button', { type:'button', textContent:t, onclick:fn });

function open(){
  if (box || document.body.classList.contains('editing')) return;
  const style = el('style', { textContent:`
#adm{position:fixed;inset:0;z-index:20000;background:rgba(0,0,0,.8);overflow:auto;padding:24px 12px;color:#fff;font:14px sans-serif}
#adm .w{max-width:520px;margin:auto;background:#141418;border:1px solid #333;border-radius:16px;padding:20px}
#adm label{display:block;margin:10px 0;color:#aaa}
#adm input,#adm textarea,#adm select{display:block;width:100%;box-sizing:border-box;margin-top:4px;padding:9px;border-radius:8px;border:1px solid #333;background:#0b0b0e;color:#fff;font:inherit}
#adm button{padding:9px 14px;margin:6px 8px 0 0;border:0;border-radius:8px;background:#e8e8ec;color:#111;cursor:pointer}
#adm .ph{display:flex;justify-content:space-between;align-items:center;gap:8px;margin:4px 0}` });
  body = el('div'); msg = el('p');
  box = el('div', { id:'adm' }, style, el('div', { className:'w' }, button('✕ Закрыть', close), body, msg));
  // чтобы сайт под панелью не листался
  ['keydown','wheel','touchstart','touchend'].forEach(t => box.addEventListener(t, e => e.stopPropagation()));
  document.body.append(box);
  login();
}
function close(){ box.remove(); box = null; token = ''; }

function login(){
  body.replaceChildren(); msg.textContent = '';
  const saved = JSON.parse(localStorage.getItem(STORE) || 'null');
  title(saved ? 'Вход' : 'Первый вход на этом устройстве');
  const user = field('Логин', ''), pass = field('Пароль (не короче 8 символов)', '', 'password');
  const tok = saved ? null : field('Токен GitHub', '', 'password');
  body.append(button('Войти', async () => {
    msg.textContent = 'проверяю...';
    try {
      if (saved) {
        const k = await key(user.value, pass.value, unb64(saved.salt));
        const plain = await crypto.subtle.decrypt({ name:'AES-GCM', iv:unb64(saved.iv) }, k, unb64(saved.data))
          .catch(() => { throw new Error('неверный логин или пароль'); });
        token = new TextDecoder().decode(plain);
      } else {
        if (!user.value || pass.value.length < 8 || !tok.value) throw new Error('заполни все поля');
        token = tok.value.trim();
      }
      await load();
      if (!saved) {
        const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
        const data = await crypto.subtle.encrypt({ name:'AES-GCM', iv }, await key(user.value, pass.value, salt), enc.encode(token));
        localStorage.setItem(STORE, JSON.stringify({ salt:b64(salt), iv:b64(iv), data:b64(data) }));
      }
      editor();
    } catch (e) { msg.textContent = 'Ошибка: ' + e.message; }
  }));
  if (saved) body.append(button('Забыть токен', () => { localStorage.removeItem(STORE); login(); }));
}

async function text(path){
  const f = await api(`/contents/${path}?ref=main`);
  return new TextDecoder().decode(unb64(f.content));
}
async function load(){
  const src = await text('config.js');
  cfg = new Function(src + `;return {MY_NAME,MY_HINT,MY_AVATAR,MY_LINKS,
    MY_PHOTOS: typeof MY_PHOTOS!=='undefined'?MY_PHOTOS:[],
    MY_TAGS: typeof MY_TAGS!=='undefined'?MY_TAGS:{},
    MY_DISCORD_ID: typeof MY_DISCORD_ID!=='undefined'?MY_DISCORD_ID:'',
    MY_FALLBACK: typeof MY_FALLBACK!=='undefined'?MY_FALLBACK:{}}`)();
  html = await text('index.html');
}
// режим редактирования: всё меняется прямо на сайте
function editor(){
  box.remove(); box = null;
  document.body.classList.add('editing');
  const G = window.galleryApi, $ = id => document.getElementById(id);
  const uploads = new Map(), before = [...G.list];
  let avatar = null, desc = (html.match(/<meta name="description" content="([^"]*)"/) || [])[1] || '';
  Object.keys(G.tags).forEach(k => delete G.tags[k]);
  Object.assign(G.tags, cfg.MY_TAGS);
  G.draw();

  document.head.append(el('style', { textContent:`
#bar{position:fixed;top:8px;left:50%;transform:translateX(-50%);z-index:19000;display:flex;flex-wrap:wrap;justify-content:center;gap:6px;width:max-content;max-width:96vw;padding:8px;border-radius:14px;background:#141418;border:1px solid #444;color:#fff;font:13px sans-serif}
#bar button,#more button{padding:8px 12px;border:0;border-radius:8px;background:#e8e8ec;color:#111;cursor:pointer}
#bar p{width:100%;margin:0;text-align:center}
#more{position:fixed;inset:70px 0 0;margin:auto;width:min(94vw,440px);height:max-content;max-height:80vh;overflow:auto;z-index:19001;padding:16px;border-radius:14px;background:#141418;border:1px solid #444;color:#ccc;font:13px sans-serif}
#more input,#more textarea{display:block;width:100%;box-sizing:border-box;margin:4px 0 10px;padding:8px;border-radius:8px;border:1px solid #333;background:#0b0b0e;color:#fff;font:inherit}
body.editing #displayName,body.editing #displayHint,body.editing .card img,body.editing .card a{outline:2px dashed #888;outline-offset:3px;cursor:pointer}` }));

  // ник и подпись: щёлкнуть и печатать
  [['displayName','MY_NAME'],['displayHint','MY_HINT']].forEach(([id, k]) => {
    const e = $(id);
    e.textContent = cfg[k]; e.contentEditable = 'true';
    e.addEventListener('keydown', ev => { ev.stopPropagation(); if (ev.key === 'Enter') { ev.preventDefault(); e.blur(); } });
  });
  const pick = (multiple, done) => {
    const i = el('input', { type:'file', accept:'image/*', multiple });
    i.onchange = () => done([...i.files]);
    i.click();
  };
  // аватарка и ссылки
  document.querySelector('.card').addEventListener('click', e => {
    const a = e.target.closest('a');
    if (e.target.tagName === 'IMG') pick(false, ([file]) => { avatar = file; e.target.src = URL.createObjectURL(file); });
    if (a) {
      e.preventDefault();
      const k = Object.keys(cfg.MY_LINKS).find(k => cfg.MY_LINKS[k] === a.getAttribute('href'));
      const url = k && prompt('Ссылка ' + k, cfg.MY_LINKS[k]);
      if (url) { cfg.MY_LINKS[k] = url; a.setAttribute('href', url); }
    }
  }, true);

  // отметки: щелчок по фото ставит, перетаскивание двигает, щелчок по отметке меняет имя
  let drag = null;
  const point = e => {
    const r = G.box.getBoundingClientRect(), a = G.area();
    const clamp = v => Math.round(Math.max(0, Math.min(1, v)) * 1000) / 1000;
    return { x:clamp((e.clientX - r.left - a.left) / a.width), y:clamp((e.clientY - r.top - a.top) / a.height) };
  };
  G.box.addEventListener('pointerdown', e => {
    const tag = e.target.closest('.tag');
    if (e.target !== G.img && !tag) return;
    e.stopPropagation(); e.preventDefault();
    drag = { tag, i:tag && +tag.dataset.i, x:e.clientX, y:e.clientY, moved:false };
  }, true);
  window.addEventListener('pointermove', e => {
    if (!drag || !drag.tag) return;
    if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 5) drag.moved = true;
    if (drag.moved) { Object.assign(G.tags[G.current()][drag.i], point(e)); G.draw(); }
  });
  window.addEventListener('pointerup', e => {
    if (!drag) return;
    const d = drag, key = G.current(); drag = null;
    const arr = G.tags[key] || [];
    if (!d.tag) {
      const name = prompt('Кто это?');
      if (name) G.tags[key] = [...arr, { ...point(e), name }];
    } else if (!d.moved) tagMenu(key, arr[d.i]);
    G.draw();
  });

  // колесо над кругом меняет его размер
  G.box.addEventListener('wheel', e => {
    const tag = e.target.closest('.tag');
    if (!tag) return;
    e.preventDefault(); e.stopPropagation();
    const t = G.tags[G.current()][+tag.dataset.i], k = e.deltaY < 0 ? 1.1 : 1 / 1.1;
    const size = v => Math.round(Math.max(0.02, Math.min(0.6, v * k)) * 1000) / 1000;
    t.w = size(t.w || t.s || 0.045); t.h = size(t.h || t.s || 0.045); delete t.s;
    G.draw();
  }, { passive:false, capture:true });

  const note = el('p', { textContent:'Щёлкай по нику, аватарке, значкам и фото. Щелчок по кругу открывает его настройки' });
  const addPhoto = () => pick(true, files => {
    files.forEach(file => { const url = URL.createObjectURL(file); uploads.set(url, file); G.list.push(url); });
    if (files.length) G.show(G.list.length - 1);
  });
  const delPhoto = () => {
    const cur = G.current();
    if (!cur || !confirm('Удалить это фото?')) return;
    G.list.splice(G.list.indexOf(cur), 1); delete G.tags[cur]; uploads.delete(cur);
    if (G.list.length) G.show(0); else { G.img.hidden = true; G.draw(); }
  };

  // настройки одной отметки
  function tagMenu(key, t){
    if ($('more')) $('more').remove();
    const p = el('div', { id:'more' });
    ['keydown','wheel','touchstart','touchend'].forEach(n => p.addEventListener(n, e => e.stopPropagation()));
    p.style.cssText = 'inset:auto 12px 12px auto;margin:0;width:260px';
    const add = (label, props, set) => {
      const i = el('input', props);
      i.oninput = () => { set(i); G.draw(); };
      p.append(el('label', {}, label, i));
    };
    const pct = v => Math.round((v || t.s || 0.045) * 1000) / 10;
    add('Имя', { value:t.name }, i => t.name = i.value);
    add('Ширина', { type:'range', min:2, max:60, step:0.5, value:pct(t.w) }, i => { t.h = t.h || t.s || 0.045; t.w = i.value / 100; });
    add('Высота', { type:'range', min:2, max:60, step:0.5, value:pct(t.h) }, i => { t.w = t.w || t.s || 0.045; t.h = i.value / 100; });
    add('Форма: квадрат ↔ круг', { type:'range', min:0, max:50, value:t.r ?? 50 }, i => t.r = +i.value);
    const clear = el('input', { type:'checkbox', checked:!!t.clear });
    clear.style.cssText = 'display:inline;width:auto;margin-right:8px';
    clear.onchange = () => { t.clear = clear.checked; G.draw(); };
    p.append(el('label', {}, clear, 'Полностью прозрачный (видно только имя)'));
    p.append(button('Готово', () => p.remove()), button('Убрать отметку', () => {
      const arr = G.tags[key]; arr.splice(arr.indexOf(t), 1); p.remove(); G.draw();
    }));
    document.body.append(p);
  }

  // то, чего на странице не видно
  function more(){
    if ($('more')) return $('more').remove();
    const p = el('div', { id:'more' });
    ['keydown','wheel','touchstart','touchend'].forEach(t => p.addEventListener(t, e => e.stopPropagation()));
    const f = cfg.MY_FALLBACK;
    const add = (label, value, set, area) => {
      const i = el(area ? 'textarea' : 'input', { value:value || '' });
      i.oninput = () => set(i.value);
      p.append(el('label', {}, label, i));
    };
    Object.keys(cfg.MY_LINKS).forEach(k => add(k, cfg.MY_LINKS[k], v => cfg.MY_LINKS[k] = v));
    add('Discord ID', cfg.MY_DISCORD_ID, v => cfg.MY_DISCORD_ID = v.trim());
    add('Запасная карточка: ник', f.name, v => f.name = v);
    add('Юзернейм', f.username, v => f.username = v);
    add('Строка под ником', f.text, v => f.text = v);
    add('Подпись у точки', f.statusText, v => f.statusText = v);
    add('Блоки: каждый с новой строки, «Заголовок | строка»', (f.blocks || []).map(b => [b.title, ...(b.lines || [])].join(' | ')).join('\n'),
      v => f.blocks = v.split('\n').filter(s => s.trim()).map(s => { const [t, ...lines] = s.split('|').map(x => x.trim()); return { title:t, lines, image:'' }; }), true);
    add('Описание превью ссылки', desc, v => desc = v);
    p.append(el('button', { textContent:'Готово', onclick:() => p.remove() }));
    document.body.append(p);
  }

  const save = el('button', { textContent:'💾 Сохранить', onclick:async () => {
    save.disabled = true; note.textContent = 'сохраняю...';
    try {
      const ref = await api('/git/ref/heads/main');
      const parent = await api('/git/commits/' + ref.object.sha);
      const tree = [];
      const put = async (path, buf) => {
        const blob = await api('/git/blobs', { method:'POST', body:JSON.stringify({ content:b64(buf), encoding:'base64' }) });
        tree.push({ path, mode:'100644', type:'blob', sha:blob.sha });
      };
      const paths = new Map();
      let i = 0;
      for (const [url, file] of uploads) {
        const path = `photos/${Date.now()}_${i++}.${file.name.split('.').pop().toLowerCase()}`;
        await put(path, await file.arrayBuffer()); paths.set(url, path);
      }
      before.filter(p => !G.list.includes(p)).forEach(path => tree.push({ path, mode:'100644', type:'blob', sha:null }));
      let av = cfg.MY_AVATAR;
      if (avatar) { av = 'avatar.' + avatar.name.split('.').pop().toLowerCase(); await put(av, await avatar.arrayBuffer()); }
      const real = p => paths.get(p) || p;
      const out = { ...cfg,
        MY_NAME:$('displayName').textContent.trim(), MY_HINT:$('displayHint').textContent.trim(), MY_AVATAR:av,
        MY_PHOTOS:G.list.map(real).sort((a, b) => a.localeCompare(b, undefined, { numeric:true })),
        MY_TAGS:Object.fromEntries(Object.entries(G.tags).filter(([, v]) => v.length).map(([k, v]) => [real(k), v])),
        MY_FALLBACK:{ ...cfg.MY_FALLBACK, avatar:av } };
      const js = '// Файл сохранён из админ-панели\n' +
        Object.entries(out).map(([k, v]) => `const ${k} = ${JSON.stringify(v, null, 2)};`).join('\n\n') + '\n';
      await put('config.js', enc.encode(js));
      const safe = desc.replace(/&(?!\w+;)/g, '&amp;').replace(/"/g, '&quot;');
      const page = html.replace(/(<meta (?:name="description"|property="og:description") content=")[^"]*"/g, (m, a) => a + safe + '"');
      if (page !== html) await put('index.html', enc.encode(page));
      const made = await api('/git/trees', { method:'POST', body:JSON.stringify({ base_tree:parent.tree.sha, tree }) });
      const commit = await api('/git/commits', { method:'POST', body:JSON.stringify({ message:'Изменения из админ-панели', tree:made.sha, parents:[ref.object.sha] }) });
      await api('/git/refs/heads/main', { method:'PATCH', body:JSON.stringify({ sha:commit.sha }) });
      note.textContent = 'Сохранено. Через пару минут нажми «Выйти».';
    } catch (e) { note.textContent = 'Не сохранилось: ' + e.message; save.disabled = false; }
  } });
  document.body.append(el('div', { id:'bar' }, save, button('＋ Фото', addPhoto), button('🗑 Фото', delPhoto),
    button('⚙ Ещё', more), button('✕ Выйти', () => location.reload()), note));
}
window.openAdmin = open;
})();
