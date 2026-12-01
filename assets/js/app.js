/* ==================== APP STATE, UI & PLAYLIST GENERATOR ==================== */
const STORE_KEY = 'tebakNada_portable_stage1';

const state = {
  players: [],
  catConfig: {
    classical: { enabled: true, pop: 'popular' },
    ko: { enabled: true, pop: 'mix' },
    ja: { enabled: true, pop: 'popular' },
    id: { enabled: true, pop: 'popular' },
    en: { enabled: true, pop: 'popular' }
  },
  targetCount: 20,
  duration: 15,
  playlist: [],
  bank: [],
  playlistName: '',
  savedPlaylists: [],
  excludedIds: []
};

let busy = false;

function appDialog(title, text, mode = 'confirm', initial = '') {
  return new Promise(resolve => {
    const d = $('app-dialog');
    const inp = $('dialog-input');
    $('dialog-title').textContent = title;
    $('dialog-text').textContent = text;
    inp.hidden = mode !== 'input';
    inp.value = initial;
    $('dialog-cancel').hidden = mode === 'info';
    d.returnValue = 'cancel';
    d.onclose = () => resolve(d.returnValue === 'ok' ? (mode === 'input' ? inp.value : true) : null);
    d.showModal();
  });
}

function saveState() {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify({
      players: state.players.map(p => p.name),
      catConfig: state.catConfig,
      targetCount: state.targetCount,
      duration: state.duration,
      playlist: state.playlist,
      bank: state.bank,
      playlistName: state.playlistName,
      savedPlaylists: state.savedPlaylists,
      excludedIds: state.excludedIds
    }));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

function loadState() {
  try {
    const d = JSON.parse(localStorage.getItem(STORE_KEY) || '{}');
    if (Array.isArray(d.players)) {
      state.players = d.players.map(n => ({ name: n, score: 0, correct: 0, totalTime: 0 }));
    }
    if (d.catConfig) {
      for (const k of Object.keys(state.catConfig)) {
        if (d.catConfig[k]) state.catConfig[k] = { ...state.catConfig[k], ...d.catConfig[k] };
      }
    }
    if (Number.isInteger(d.targetCount)) state.targetCount = d.targetCount;
    if (Number.isInteger(d.duration)) state.duration = d.duration;
    if (Array.isArray(d.playlist)) state.playlist = d.playlist.filter(t => t && t.title && t.artist && t.preview);
    if (Array.isArray(d.bank)) state.bank = d.bank.filter(t => t && t.title && t.artist);
    if (typeof d.playlistName === 'string') state.playlistName = d.playlistName;
    if (Array.isArray(d.savedPlaylists)) state.savedPlaylists = d.savedPlaylists;
    if (Array.isArray(d.excludedIds)) state.excludedIds = d.excludedIds;
  } catch {
    // Ignore corrupted storage
  }
}

function getExcludedKeySet() {
  const s = new Set();
  for (const sp of state.savedPlaylists) {
    if (state.excludedIds.includes(sp.id)) {
      for (const t of (sp.tracks || [])) {
        s.add(songKey(t));
        if (t.trackId) s.add('id:' + t.trackId);
      }
    }
  }
  return s;
}

function isExcluded(t, exSet) {
  return exSet.has(songKey(t)) || (t.trackId && exSet.has('id:' + t.trackId));
}

function showScreen(id) {
  for (const s of ['screen-setup', 'screen-handoff', 'screen-game', 'screen-finish']) {
    $(s).classList.toggle('hidden', s !== id);
  }
  window.scrollTo(0, 0);
}

function showStatus(msg) {
  const el = $('random-status');
  el.textContent = msg;
  el.classList.toggle('hidden', !msg);
}

function lockSetup() {
  for (const id of ['start-btn', 'custom-count', 'btn-all-cat', 'btn-none-cat', 'duration-select']) {
    $(id).disabled = busy;
  }
  document.querySelectorAll('#category-list button, .count-chip, #secret-capsule button, #saved-playlists-box button')
    .forEach(b => { b.disabled = busy; });
}

function invalidatePlaylist() {
  state.playlist = [];
  state.bank = [];
  state.playlistName = '';
  renderSecretCapsule();
  showStatus('');
}

function renderPlayers() {
  $('player-count').textContent = state.players.length + (state.players.length === 1 ? ' Pemain (Solo)' : ' Pemain');
  const box = $('player-chips');
  box.replaceChildren();
  if (!state.players.length) return;

  state.players.forEach((p, i) => {
    const chip = document.createElement('span');
    chip.className = 'inline-flex items-center gap-gutter-sm pl-gutter-md pr-gutter-sm py-gutter-xs rounded-full bg-light-surface-container border border-light-outline-variant text-light-on-surface';
    const lbl = document.createElement('span');
    lbl.className = 'font-label text-label-md';
    lbl.textContent = p.name;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.setAttribute('aria-label', 'Hapus ' + p.name);
    btn.className = 'inline-flex items-center justify-center w-5 h-5 rounded-full text-light-on-surface-variant hover:bg-light-surface-container-highest transition-colors';
    btn.innerHTML = '<span class="material-symbols-outlined text-body-md" aria-hidden="true">close</span>';
    btn.onclick = () => {
      state.players.splice(i, 1);
      renderPlayers();
      saveState();
    };
    chip.append(lbl, btn);
    box.append(chip);
  });
}

function renderCategories() {
  const box = $('category-list');
  box.replaceChildren();
  for (const key of ['classical', 'ko', 'ja', 'id', 'en']) {
    const meta = CAT_META[key];
    const cfg = state.catConfig[key];
    const card = document.createElement('div');
    card.className = 'rounded-lg border p-gutter-md transition-colors ' + (cfg.enabled
      ? 'bg-light-surface-container-lowest border-light-primary'
      : 'bg-light-surface-container-low border-light-outline-variant opacity-75');

    const top = document.createElement('div');
    top.className = 'flex items-start justify-between gap-gutter-sm cursor-pointer';
    top.onclick = () => {
      if (busy) return;
      cfg.enabled = !cfg.enabled;
      invalidatePlaylist();
      renderCategories();
      saveState();
    };

    const left = document.createElement('div');
    left.className = 'flex items-start gap-gutter-sm min-w-0';
    left.innerHTML = `<div class="w-9 h-9 rounded-md flex items-center justify-center shrink-0 ${cfg.enabled ? 'bg-light-primary text-light-on-primary' : 'bg-light-surface-container text-light-on-surface-variant'}"><span class="material-symbols-outlined text-title-lg" aria-hidden="true">${meta.icon}</span></div><div class="min-w-0"><p class="font-title text-title-md text-light-on-surface">${meta.name}</p><p class="font-body text-label-sm text-light-on-surface-variant mt-0.5">${meta.desc}</p></div>`;

    const chk = document.createElement('span');
    chk.className = 'material-symbols-outlined text-title-lg shrink-0 ' + (cfg.enabled ? 'text-light-primary' : 'text-light-outline');
    chk.textContent = cfg.enabled ? 'check_circle' : 'radio_button_unchecked';

    top.append(left, chk);
    card.append(top);

    if (cfg.enabled) {
      const meter = document.createElement('div');
      meter.className = 'mt-gutter-md pt-gutter-sm border-t border-light-outline-variant/60 flex items-center justify-between gap-gutter-sm';
      const lbl = document.createElement('span');
      lbl.className = 'font-label text-label-sm text-light-on-surface-variant';
      lbl.textContent = 'Variasi';
      const seg = document.createElement('div');
      seg.className = 'inline-flex rounded-full bg-light-surface-container p-0.5 border border-light-outline-variant';
      [['popular', 'Populer'], ['mix', 'Campur'], ['niche', 'Niche']].forEach(([val, text]) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'px-gutter-md py-1 rounded-full font-label text-label-sm transition-colors ' + (cfg.pop === val
          ? 'bg-light-primary text-light-on-primary'
          : 'text-light-on-surface-variant hover:text-light-on-surface');
        b.textContent = text;
        b.onclick = e => {
          e.stopPropagation();
          if (busy) return;
          cfg.pop = val;
          invalidatePlaylist();
          renderCategories();
          saveState();
        };
        seg.append(b);
      });
      meter.append(lbl, seg);
      card.append(meter);
    }
    box.append(card);
  }
}

function renderCountChips() {
  document.querySelectorAll('.count-chip').forEach(btn => {
    const active = Number(btn.dataset.count) === state.targetCount;
    btn.className = 'count-chip inline-flex items-center px-gutter-md py-gutter-xs rounded-full font-label text-label-md tabular-nums transition-colors ' + (active
      ? 'bg-light-primary text-light-on-primary'
      : 'bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface hover:bg-light-surface-container');
  });
  $('custom-count').value = state.targetCount;
  $('duration-select').value = String(state.duration);
  const playCount = state.playlist.length || state.targetCount;
  $('start-cta-label').textContent = `Mulai bermain · ${playCount} lagu`;
}

function renderSecretCapsule() {
  const box = $('secret-capsule');
  box.replaceChildren();
  box.parentElement.hidden = !state.playlist.length;
  if (!state.playlist.length) {
    renderCountChips();
    return;
  }

  const byCat = {};
  for (const t of state.playlist) byCat[t.lang] = (byCat[t.lang] || 0) + 1;
  const pills = Object.entries(byCat).map(([k, v]) => {
    const m = CAT_META[k] || { name: k, icon: 'music_note' };
    return `<span class="inline-flex items-center gap-1 px-gutter-sm py-1 rounded-full bg-light-surface-container text-light-on-surface font-label text-label-sm"><span class="material-symbols-outlined text-body-md text-light-tertiary" aria-hidden="true">${m.icon}</span>${esc(m.name)} · ${v}</span>`;
  }).join('');

  box.innerHTML = `
    <div class="flex items-center gap-gutter-md">
      <div class="w-12 h-12 rounded-full bg-light-inverse-surface text-light-inverse-on-surface flex items-center justify-center shrink-0">
        <span class="material-symbols-outlined text-headline-md" aria-hidden="true">lock</span>
      </div>
      <div class="min-w-0 flex-1">
        <div class="flex items-center gap-gutter-xs">
          <span class="font-label text-label-sm px-2 py-0.5 rounded-full bg-success-container text-on-success-container">RAHASIA</span>
          ${state.playlistName ? `<span class="font-label text-label-sm text-light-tertiary truncate">${esc(state.playlistName)}</span>` : ''}
        </div>
        <p class="font-headline text-title-lg text-light-on-surface mt-0.5 tabular-nums">${state.playlist.length} lagu siap dimainkan</p>
      </div>
    </div>
    <div class="flex flex-wrap gap-1.5">${pills}</div>
    <div class="flex items-center gap-gutter-sm pt-gutter-xs border-t border-light-outline-variant/60">
      <button id="save-pl-btn" type="button" class="flex-1 inline-flex items-center justify-center gap-1.5 px-gutter-md py-gutter-sm rounded-md bg-light-surface-container-low text-light-tertiary border border-light-outline-variant hover:bg-light-surface-container font-label text-label-md">
        <span class="material-symbols-outlined text-title-md" aria-hidden="true">bookmark_add</span>
        <span>Simpan Playlist</span>
      </button>
      <button id="clear-pl-btn" type="button" class="inline-flex items-center justify-center gap-1 px-gutter-md py-gutter-sm rounded-md bg-light-surface-container-lowest text-light-error border border-light-outline-variant hover:bg-light-error-container/40 font-label text-label-md">
        <span class="material-symbols-outlined text-title-md" aria-hidden="true">delete_outline</span>
        <span>Hapus</span>
      </button>
    </div>`;

  $('save-pl-btn').onclick = async () => {
    const defName = state.playlistName || ('Sesi ' + new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'short' }));
    const name = await appDialog('Simpan playlist', 'Beri nama playlist.', 'input', defName);
    if (!name || !name.trim()) return;
    const perCatCount = {};
    const compactBank = [];
    for (const t of state.bank) {
      const c = perCatCount[t.lang] || 0;
      if (c < 25) {
        compactBank.push({ title: t.title, artist: t.artist, lang: t.lang, trackId: t.trackId });
        perCatCount[t.lang] = c + 1;
      }
    }
    const item = {
      id: 'pl_' + Date.now(),
      name: name.trim(),
      createdAt: new Date().toLocaleDateString('id-ID'),
      tracks: state.playlist,
      bank: compactBank
    };
    state.savedPlaylists.unshift(item);
    state.playlistName = item.name;
    saveState();
    renderSecretCapsule();
    renderSavedPlaylists();
  };

  $('clear-pl-btn').onclick = () => {
    state.playlist = [];
    state.bank = [];
    state.playlistName = '';
    saveState();
    renderSecretCapsule();
  };

  renderCountChips();
}

function renderSavedPlaylists() {
  const box = $('saved-playlists-box');
  box.replaceChildren();
  const exCount = state.excludedIds.filter(id => state.savedPlaylists.some(p => p.id === id)).length;
  $('exclude-badge').classList.toggle('hidden', exCount === 0);
  $('exclude-badge').textContent = exCount + ' dikecualikan';

  if (!state.savedPlaylists.length) {
    box.innerHTML = '<p class="px-gutter-lg py-gutter-md font-body text-label-md text-light-on-surface-variant">Belum ada playlist tersimpan.</p>';
    return;
  }

  state.savedPlaylists.forEach((sp, idx) => {
    const isEx = state.excludedIds.includes(sp.id);
    const row = document.createElement('div');
    row.className = 'px-gutter-lg py-gutter-md flex flex-col gap-gutter-sm';
    row.innerHTML = `
      <div class="flex items-start justify-between gap-gutter-sm">
        <div class="min-w-0">
          <p class="font-title text-title-md text-light-on-surface truncate">${esc(sp.name)}</p>
          <p class="font-mono text-label-sm text-light-on-surface-variant tabular-nums">${(sp.tracks || []).length} lagu • ${esc(sp.createdAt || '')}</p>
        </div>
        <button type="button" class="del-saved inline-flex items-center justify-center w-8 h-8 rounded-full text-light-outline hover:text-light-error hover:bg-light-error-container/40" aria-label="Hapus playlist">
          <span class="material-symbols-outlined text-title-md" aria-hidden="true">delete</span>
        </button>
      </div>
      <div class="flex items-center gap-gutter-sm">
        <button type="button" class="load-saved flex-1 inline-flex items-center justify-center gap-1 px-gutter-md py-1.5 rounded-md bg-light-surface-container text-light-on-surface hover:bg-light-surface-container-high font-label text-label-sm">
          <span class="material-symbols-outlined text-body-lg" aria-hidden="true">play_circle</span>
          <span>Pakai Main</span>
        </button>
        <button type="button" class="toggle-ex flex-1 inline-flex items-center justify-center gap-1 px-gutter-md py-1.5 rounded-md border font-label text-label-sm ${isEx ? 'bg-warning-container border-warning text-on-warning-container' : 'bg-light-surface-container-lowest border-light-outline-variant text-light-on-surface-variant'}">
          <span class="material-symbols-outlined text-body-lg" aria-hidden="true">${isEx ? 'block' : 'check_box_outline_blank'}</span>
          <span>${isEx ? 'Dikecualikan' : 'Kecualikan'}</span>
        </button>
      </div>`;

    row.querySelector('.load-saved').onclick = () => {
      state.playlist = [...(sp.tracks || [])];
      state.bank = [...(sp.bank || sp.tracks || [])];
      state.playlistName = sp.name;
      saveState();
      renderSecretCapsule();
      showStatus('Playlist "' + sp.name + '" dimuat! Link audio akan otomatis disegarkan saat main.');
    };
    row.querySelector('.toggle-ex').onclick = () => {
      if (isEx) state.excludedIds = state.excludedIds.filter(x => x !== sp.id);
      else state.excludedIds.push(sp.id);
      saveState();
      renderSavedPlaylists();
    };
    row.querySelector('.del-saved').onclick = async () => {
      if (!await appDialog('Hapus playlist?', sp.name)) return;
      state.savedPlaylists.splice(idx, 1);
      state.excludedIds = state.excludedIds.filter(x => x !== sp.id);
      saveState();
      renderSavedPlaylists();
    };
    box.append(row);
  });
}

async function generateFromCategories() {
  if (busy) return;
  const enabledCats = Object.entries(state.catConfig).filter(([, v]) => v.enabled).map(([k]) => k);
  if (!enabledCats.length) {
    showStatus('Pilih minimal satu kategori musik terlebih dahulu.');
    return;
  }

  const n = Math.max(4, Math.min(150, Number($('custom-count').value) || 20));
  state.targetCount = n;
  busy = true;
  lockSetup();
  $('start-btn').disabled = true;
  showStatus('Memuat database & mengambil ' + n + ' lagu rahasia dari Deezer…');

  try {
    const exSet = getExcludedKeySet();
    const pool = new Map();
    const order = shuffle(enabledCats);
    const targets = Object.fromEntries(order.map((l, i) => [l, Math.floor(n / order.length) + (i < n % order.length ? 1 : 0)]));

    const loadedSeeds = await Promise.all(enabledCats.map(async lang => [lang, await loadCategorySeeds(lang)]));
    const seedMap = Object.fromEntries(loadedSeeds);

    const groups = enabledCats.map(lang => {
      const pop = state.catConfig[lang].pop;
      const src = seedMap[lang];
      let list = pop === 'popular'
        ? shuffle(src.popular)
        : (pop === 'niche' ? shuffle(src.niche) : shuffle([...src.popular, ...src.niche]));

      const seenSeed = new Set();
      list = list.filter(e => {
        const k = artistKey(e.artist) + '|' + String(e.track || '').toLowerCase();
        if (seenSeed.has(k)) return false;
        seenSeed.add(k);
        return true;
      });

      const buckets = new Map();
      for (const e of list) {
        const k = artistKey(e.artist);
        if (!buckets.has(k)) buckets.set(k, []);
        buckets.get(k).push(e);
      }
      list = [];
      const artists = shuffle([...buckets.keys()]);
      while (artists.some(k => buckets.get(k).length)) {
        for (const k of artists) {
          const e = buckets.get(k).shift();
          if (e) list.push(e);
        }
      }

      const freshRaw = shuffle((src.recent || []).filter(e => pop === 'mix' || (pop === 'niche' ? e.mode === 'niche' : e.mode !== 'niche')));
      const fresh = [];
      const freshArtists = new Set();
      for (const e of freshRaw) {
        const a = artistKey(e.artist);
        if (!freshArtists.has(a)) {
          freshArtists.add(a);
          fresh.push(e);
        }
      }
      for (const e of freshRaw) if (!fresh.includes(e)) fresh.push(e);

      if (fresh.length) {
        const first = fresh.slice(0, Math.min(fresh.length, Math.max(4, Math.ceil(targets[lang] * (lang === 'ko' ? 1.5 : 0.65)))));
        const keys = new Set(first.map(x => artistKey(x.artist) + '|' + x.track.toLowerCase()));
        list = [...first.map(x => ({ ...x, recent: true })), ...list.filter(x => !keys.has(artistKey(x.artist) + '|' + x.track.toLowerCase()))];
      }
      return { lang, pop, list };
    });

    const countLang = l => [...pool.values()].filter(t => t.lang === l).length;
    let failures = 0;

    for (let round = 0; round < Math.min(240, Math.max(60, n * 3)); round++) {
      const qs = groups.flatMap(({ lang, pop, list }) => {
        const wanted = Math.max(14, targets[lang] * 2 + 5);
        if (countLang(lang) >= wanted && round >= 5) return [];
        return list.slice(round, round + 1).map(entry => ({ entry, lang, pop }));
      });
      if (!qs.length) break;

      for (let i = 0; i < qs.length; i += 3) {
        const batch = qs.slice(i, i + 3);
        const res = await Promise.allSettled(batch.map(({ entry, lang, pop }) => fetchSeedTracks(entry, lang, pop)));
        for (const r of res) {
          if (r.status === 'fulfilled') {
            for (const t of r.value) {
              if (!isExcluded(t, exSet) && !pool.has(songKey(t))) pool.set(songKey(t), t);
            }
          } else {
            failures++;
          }
        }
        showStatus('Mengumpulkan lagu rahasia: ' + Math.min(pool.size, n) + ' / ' + n + ' lagu…');
        if (failures >= 12 && pool.size === 0) throw Error('network');
        await new Promise(r => setTimeout(r, 280));
      }
    }

    const all = [...pool.values()];
    const candidates = shuffle(all.filter(t =>
      new Set(all.filter(x => x.lang === t.lang && x.title.toLowerCase() !== t.title.toLowerCase()).map(x => x.title.toLowerCase())).size >= 3
    ));

    const chosen = [];
    const counts = new Map();
    const used = new Set();
    const langCounts = {};

    function pick(cap, quota) {
      for (const t of candidates) {
        const a = artistKey(t.artist);
        const k = songKey(t);
        if (used.has(k) || (counts.get(a) || 0) >= cap || (quota && (langCounts[t.lang] || 0) >= targets[t.lang])) continue;
        chosen.push(t);
        used.add(k);
        counts.set(a, (counts.get(a) || 0) + 1);
        langCounts[t.lang] = (langCounts[t.lang] || 0) + 1;
        if (chosen.length >= n) return;
      }
    }

    for (const lang of enabledCats) {
      const recentQuota = Math.min(targets[lang] || 0, Math.max(1, Math.round((targets[lang] || 0) * (lang === 'ko' ? 0.50 : 0.25))));
      for (const t of candidates.filter(t => t.lang === lang && t.recent)) {
        if ((langCounts[lang] || 0) >= recentQuota || chosen.length >= n) break;
        const a = artistKey(t.artist);
        const k = songKey(t);
        if (used.has(k) || counts.has(a)) continue;
        chosen.push(t);
        used.add(k);
        counts.set(a, 1);
        langCounts[lang] = (langCounts[lang] || 0) + 1;
      }
    }

    for (const cap of [1, 2, 3, 5, Infinity]) if (chosen.length < n) pick(cap, true);
    for (const cap of [1, 2, 3, 5, Infinity]) if (chosen.length < n) pick(cap, false);

    if (chosen.length < 4) {
      showStatus('Lagu yang memenuhi kriteria belum cukup (' + chosen.length + ' lagu). Coba kurangi pengecualian atau tambah kategori.');
      return;
    }

    state.bank = all;
    state.playlist = shuffle(chosen);
    state.playlistName = '';
    saveState();
    renderSecretCapsule();
    showStatus('Berhasil! ' + state.playlist.length + ' lagu rahasia siap dimainkan.');
  } catch {
    showStatus('Gagal memuat database atau menghubungi Deezer. Periksa koneksi lalu coba lagi.');
  } finally {
    busy = false;
    lockSetup();
    $('start-btn').disabled = false;
  }
}

/* ==================== EVENT LISTENERS ==================== */
$('add-player-form').onsubmit = e => {
  e.preventDefault();
  const inp = $('player-name-input');
  const name = inp.value.trim();
  if (!name || state.players.some(p => p.name.toLowerCase() === name.toLowerCase())) return;
  state.players.push({ name, score: 0, correct: 0, totalTime: 0 });
  inp.value = '';
  renderPlayers();
  saveState();
};

$('btn-all-cat').onclick = () => {
  if (busy) return;
  invalidatePlaylist();
  for (const k of Object.keys(state.catConfig)) state.catConfig[k].enabled = true;
  renderCategories();
  saveState();
};

$('btn-none-cat').onclick = () => {
  if (busy) return;
  invalidatePlaylist();
  for (const k of Object.keys(state.catConfig)) state.catConfig[k].enabled = false;
  renderCategories();
  saveState();
};

document.querySelectorAll('.count-chip').forEach(btn => {
  btn.onclick = () => {
    if (busy) return;
    state.targetCount = Number(btn.dataset.count);
    invalidatePlaylist();
    renderCountChips();
    saveState();
  };
});

$('custom-count').onchange = () => {
  if (busy) return;
  invalidatePlaylist();
  state.targetCount = Math.max(4, Math.min(150, Number($('custom-count').value) || 20));
  renderCountChips();
  saveState();
};

$('duration-select').onchange = () => {
  state.duration = Number($('duration-select').value) || 15;
  saveState();
};

$('start-btn').onclick = async () => {
  if (busy) return;
  if (!state.players.length) {
    startGame();
    return;
  }
  if (state.playlist.length < 4) await generateFromCategories();
  if (state.playlist.length >= 4) startGame();
};

$('sfx-toggle').onclick = () => {
  sfxEnabled = !sfxEnabled;
  $('sfx-icon').textContent = sfxEnabled ? 'volume_up' : 'volume_off';
};

$('handoff-back').onclick = () => {
  stopAudio();
  clearPool();
  showScreen('screen-setup');
};

$('handoff-finish').onclick = async () => {
  if (await appDialog('Akhiri permainan?', 'Skor saat ini akan ditampilkan.')) showFinish();
};

$('ready-btn').onclick = prepareRound;
$('play-toggle').onclick = startPlayback;

$('replace-song-btn').onclick = () => {
  if (game.answered || !game.song) return;
  failedKeys.add(songKey(game.song));
  const used = new Set(game.queue.map(songKey));
  const cand = shuffle(state.bank.filter(t => t.lang === game.song.lang && t.preview && !used.has(songKey(t)) && !failedKeys.has(songKey(t))));
  if (cand.length) {
    game.queue[game.idx] = cand[0];
    prepareRound();
  } else {
    stopAudio();
    $('game-status-title').textContent = 'Tidak ada lagu cadangan';
    $('replace-song-btn').classList.remove('hidden');
  }
};

$('next-turn-btn').onclick = () => {
  if (!game.answered) {
    selectAnswer(null);
    return;
  }
  game.idx++;
  releaseAudio(audio);
  audio = new Audio();
  showHandoff();
};

$('play-again-btn').onclick = startGame;
$('back-setup-btn').onclick = () => {
  stopAudio();
  clearPool();
  showScreen('screen-setup');
};

$('share-btn').onclick = async () => {
  const sorted = [...state.players].sort((a, b) => b.score - a.score);
  const lines = ['🎵 Hasil TebakNada (' + game.queue.length + ' Lagu)', ''];
  sorted.forEach((p, i) => lines.push(`${i + 1}. ${p.name} — ${p.score} pts (${p.correct} benar)`));
  try {
    await navigator.clipboard.writeText(lines.join('\n'));
    $('share-label').textContent = 'Tersalin!';
    setTimeout(() => { $('share-label').textContent = 'Salin Skor'; }, 2000);
  } catch {
    await appDialog('Hasil permainan', lines.join('\n'), 'info');
  }
};

/* ==================== INIT ==================== */
async function initApp() {
  loadState();
  renderPlayers();
  renderCategories();
  renderCountChips();
  renderSecretCapsule();
  renderSavedPlaylists();

  const manifest = await loadManifest();
  if (manifest && $('db-version-label')) {
    $('db-version-label').textContent = `${manifest.totalTracks?.toLocaleString('id-ID') || ''} lagu`;
  }
}

initApp();
