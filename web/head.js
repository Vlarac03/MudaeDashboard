
// Estat persistent al PC (dades/estat.json): en carregar mana el servidor; qualsevol canvi s'hi desa sol
const SERVER_STATE = /*STATE_START*/__STATE__/*STATE_END*/;
const SERVER_REV = /*REV_START*/__REV__/*REV_END*/;
const _ls = typeof localStorage !== 'undefined' ? localStorage : null;
let _hydrating = false, _syncTimer = null, _dirty = false, _syncChain = Promise.resolve();
let _stateRev = Number(SERVER_REV) || 0, _stateStale = false;
function _snapState() {
  const out = {};
  if (!_ls) return out;
  for (let i = 0; i < _ls.length; i++) {
    const k = _ls.key(i);
    if (k && k.startsWith('mudae-')) out[k] = _ls.getItem(k);
  }
  return out;
}
window._snapState = _snapState;
window._snapStateWithRev = () => ({ data: _snapState(), rev: _stateRev });
function _showStateBanner(msg, reloadOnly) {
  if (typeof document === 'undefined' || !document.body) return;
  let el = document.getElementById('stateWarn');
  if (!el) {
    el = document.createElement('div');
    el.id = 'stateWarn';
    el.className = 'stale';
    el.setAttribute('role', 'status');
    document.body.appendChild(el);
  }
  const _t = typeof T === 'function' ? T : s => s;
  const _e = typeof esc === 'function' ? esc : s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  el.innerHTML = '<span class="tag bad">' + _e(msg) + '</span>'
    + (reloadOnly ? ' <button type="button" class="primary" onclick="location.reload()">' + _e(_t('Recarregar')) + '</button>' : '');
}
function _clearStateBanner() {
  if (typeof document === 'undefined') return;
  const el = document.getElementById('stateWarn');
  if (el && !_stateStale) el.remove();
}
async function _flushOnce() {
  if (!_ls || !location.protocol.startsWith('http') || _stateStale) { _dirty = false; return; }
  const snap = _snapState();
  const baseRev = _stateRev;
  _dirty = false;
  let j = null;
  try {
    const r = await fetch('/estat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ data: snap, base_rev: baseRev }),
      keepalive: true,
    });
    if (r.ok) j = await r.json();
  } catch (e) {}
  if ((!j || (!j.ok && !j.stale)) && typeof window !== 'undefined' && window.pywebview?.api?.save_state) {
    try { j = await window.pywebview.api.save_state(snap, baseRev); } catch (e) {}
  }
  const _t = typeof T === 'function' ? T : s => s;
  if (j && j.ok) {
    if (j.rev != null) _stateRev = Number(j.rev) || _stateRev;
    _clearStateBanner();
  } else if (j && j.stale) {
    _stateStale = true;
    _dirty = false;
    _showStateBanner(_t("S'han desat canvis des d'una altra finestra. Recarrega per no perdre dades."), true);
    return;
  } else {
    _dirty = true;
    _showStateBanner(_t("No s'ha pogut desar l'estat al PC."), false);
    return;
  }
  if (_dirty && !_stateStale) return _flushOnce();
}
window.syncStateNow = (force = false) => {
  if (!_ls || !location.protocol.startsWith('http') || _stateStale) return Promise.resolve();
  const hadTimer = !!_syncTimer;
  clearTimeout(_syncTimer); _syncTimer = null;
  if (force || hadTimer || _dirty) {
    _dirty = true;
    _syncChain = _syncChain.then(() => (_dirty && !_stateStale ? _flushOnce() : undefined));
  }
  return _syncChain;
};
function _scheduleSync() {
  if (_hydrating || !_ls || !location.protocol.startsWith('http') || _stateStale) return;
  _dirty = true;
  clearTimeout(_syncTimer);
  _syncTimer = setTimeout(() => { window.syncStateNow(); }, 150);
}
if (typeof addEventListener === 'function') {
  const _flushBeacon = () => {
    if (!_ls || !location.protocol.startsWith('http') || _stateStale || (!_dirty && !_syncTimer)) return;
    clearTimeout(_syncTimer); _syncTimer = null;
    if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
      _dirty = false;
      const ok = navigator.sendBeacon('/estat', new Blob([JSON.stringify({ data: _snapState(), base_rev: _stateRev })], { type: 'application/json' }));
      if (ok) return;
      _dirty = true;
    }
    window.syncStateNow();
  };
  addEventListener('pagehide', _flushBeacon);
  addEventListener('beforeunload', _flushBeacon);
  if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => { if (document.hidden) _flushBeacon(); });
}
try {
  if (_ls) {
    const local = _snapState();
    const srvKeys = SERVER_STATE && typeof SERVER_STATE === 'object' ? Object.keys(SERVER_STATE) : [];
    if (srvKeys.length) {
      _hydrating = true;
      try {
        for (const k of Object.keys(local)) {
          if (!(k in SERVER_STATE)) _ls.removeItem(k);
        }
        for (const k of srvKeys) {
          if (k.startsWith('mudae-') && typeof SERVER_STATE[k] === 'string') _ls.setItem(k, SERVER_STATE[k]);
        }
      } finally { _hydrating = false; }
    } else if (Object.keys(local).length && location.protocol.startsWith('http')) {
      window.syncStateNow(true);
    }
    const _set = Storage.prototype.setItem, _rem = Storage.prototype.removeItem, _clr = Storage.prototype.clear;
    const _isMain = s => s === _ls || (typeof localStorage !== 'undefined' && s === localStorage);
    Storage.prototype.setItem = function (k, v) {
      _set.call(this, k, v);
      if (_isMain(this) && String(k).startsWith('mudae-')) _scheduleSync();
    };
    Storage.prototype.removeItem = function (k) {
      _rem.call(this, k);
      if (_isMain(this) && String(k).startsWith('mudae-')) _scheduleSync();
    };
    Storage.prototype.clear = function () {
      _clr.call(this);
      if (_isMain(this)) _scheduleSync();
    };
  }
} catch (e) {}

// Textos en l'idioma triat (el català fa de clau) i escapament per posar text a l'HTML
const I18N = __I18N__;
const T = (s, v) => { let r = I18N[s] ?? s; for (const k in v || {}) r = r.split('{' + k + '}').join(v[k]); return r; };
const esc = t => String(t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
window.cleanCharName = s => String(s || '').replace(/\s*\|.*$/, '').replace(/\s*·.*$/, '')
  .replace(/(?:<a?:\w+:\d+>|:[\w~]+:|[\u{1F300}-\u{1FAFF}\u2600-\u27BF\uFE0F])/gu, '')
  .replace(/^\*+|\*+$/g, '').replace(/\s+/g, ' ').trim();
window.normName = s => window.cleanCharName(s).toLowerCase();
const OFF_MSG = () => '<span class="tag bad">' + esc(T('Botó apagat')) + '</span> ' + esc(T("Obre Mudae a l'escriptori."));
const NET_MSG = () => '<span class="tag bad">' + esc(T('Sense connexió')) + '</span> ' + esc(T("Obre Mudae a l'escriptori."));
const ERR_MSG = e => '<span class="tag bad">' + esc(T("No s'ha desat")) + '</span> ' + esc(e);
// abans de cada acció, l'estat pendent al servidor: si no, la pàgina que es recarrega després el trepitjaria amb el d'abans
const postJSON = async (path, body) => (await window.syncStateNow(), fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) }).then(r => r.json()));
// Plegables (details[data-fold]): cada un es queda obert o tancat com el vas deixar, també d'un dia per l'altre (en aquest navegador)
// si no l'has tocat mai, com ve (data-open: obert d'entrada)
const foldOpen = (k, def = false) => { try { const v = localStorage.getItem('mudae-fold-' + k); return v == null ? def : v === '1'; } catch (e) { return def; } };
document.querySelectorAll('details[data-fold]').forEach(d => { d.open = foldOpen(d.dataset.fold, d.hasAttribute('data-open')); });
// pantalles petites: la fila d'ordres i el «Pendent!» de dalt de tot comencen plegats (si no els has tocat tu), perquè no mengin la pantalla
try {
  if (matchMedia('(max-width: 700px)').matches) ['pend'].forEach(k => {
    const d = document.querySelector('details[data-fold="' + k + '"]');
    if (d && localStorage.getItem('mudae-fold-' + k) == null) { d.dataset.auto = '1'; d.open = false; }  // auto: el toggle de sota no ho desa com si ho haguessis fet tu
  });
} catch (e) {}
document.addEventListener('toggle', ev => {  // toggle no puja: l'escoltem en la fase de captura
  const d = ev.target; if (!d.dataset || !d.dataset.fold) return;
  if (d.dataset.auto) { delete d.dataset.auto; return; }
  if (d.closest('#ordres') && document.getElementById('ordQ').value.trim()) return;  // el cercador els obre: no és teu
  try { localStorage.setItem('mudae-fold-' + d.dataset.fold, d.open ? '1' : '0'); } catch (e) {}
}, true);
// Alçada de la capçalera en pantalles estretes (<=780 px) i de .gpaste perquè els salts no quedin tapats
const _sbEl = document.querySelector('.sb'), _gpEl = document.querySelector('.gpaste');
if (_sbEl || _gpEl) {
  const _syncFixedH = () => {
    if (_sbEl) document.documentElement.style.setProperty('--sb-h', Math.ceil(_sbEl.getBoundingClientRect().height) + 'px');
    if (_gpEl) document.documentElement.style.setProperty('--gpaste-h', Math.ceil(_gpEl.getBoundingClientRect().height) + 'px');
  };
  _syncFixedH();
  if (typeof ResizeObserver === 'function') {
    const _ro = new ResizeObserver(_syncFixedH);
    if (_sbEl) _ro.observe(_sbEl);
    if (_gpEl) _ro.observe(_gpEl);
  } else addEventListener('resize', _syncFixedH);
}
