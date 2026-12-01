/* ==================== APP STATE, UI & PLAYLIST GENERATOR ==================== */
const STORE_KEY = 'tebakNada_portable_stage1';

const PRESETS = {
  kpop: {
    cats: { classical: { enabled: false, pop: 'popular' }, ko: { enabled: true, pop: 'popular' }, ja: { enabled: false, pop: 'popular' }, id: { enabled: false, pop: 'popular' }, en: { enabled: false, pop: 'popular' } },
    count: 20
  },
  indo: {
    cats: { classical: { enabled: false, pop: 'popular' }, ko: { enabled: false, pop: 'popular' }, ja: { enabled: false, pop: 'popular' }, id: { enabled: true, pop: 'popular' }, en: { enabled: false, pop: 'popular' } },
    count: 20
  },
  anime: {
    cats: { classical: { enabled: false, pop: 'popular' }, ko: { enabled: false, pop: 'popular' }, ja: { enabled: true, pop: 'popular' }, id: { enabled: false, pop: 'popular' }, en: { enabled: false, pop: 'popular' } },
    count: 20
  },
  english: {
    cats: { classical: { enabled: false, pop: 'popular' }, ko: { enabled: false, pop: 'popular' }, ja: { enabled: false, pop: 'popular' }, id: { enabled: false, pop: 'popular' }, en: { enabled: true, pop: 'popular' } },
    count: 20
  },
  classical: {
    cats: { classical: { enabled: true, pop: 'popular' }, ko: { enabled: false, pop: 'popular' }, ja: { enabled: false, pop: 'popular' }, id: { enabled: false, pop: 'popular' }, en: { enabled: false, pop: 'popular' } },
    count: 15
  },
  campur: {
    cats: { classical: { enabled: true, pop: 'popular' }, ko: { enabled: true, pop: 'popular' }, ja: { enabled: true, pop: 'popular' }, id: { enabled: true, pop: 'popular' }, en: { enabled: true, pop: 'popular' } },
    count: 20
  },
  chaotic: {
    cats: { classical: { enabled: true, pop: 'mix' }, ko: { enabled: true, pop: 'mix' }, ja: { enabled: true, pop: 'mix' }, id: { enabled: true, pop: 'mix' }, en: { enabled: true, pop: 'mix' } },
    count: 25
  }
};

const state = {
  players: [],
  preset: 'campur',
  catConfig: {
    classical: { enabled: true, pop: 'popular' },
    ko: { enabled: true, pop: 'popular' },
    ja: { enabled: true, pop: 'popular' },
    id: { enabled: true, pop: 'popular' },
    en: { enabled: true, pop: 'popular' }
  },
  targetCount: 20,
  duration: 15,
  difficulty: 'friendly',
  playlist: [],
  bank: [],
  playlistName: '',
  savedPlaylists: [], // Auto-recorded play sessions: [{id, name, createdAt, tracks:[...]}]
  excludePlayed: true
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
    const compactPlaylist = state.playlist.map(({ preview, ...rest }) => rest);
    localStorage.setItem(STORE_KEY, JSON.stringify({
      players: state.players.map(p => p.name),
      preset: state.preset,
      catConfig: state.catConfig,
      targetCount: state.targetCount,
      duration: state.duration,
      difficulty: state.difficulty,
      playlist: compactPlaylist,
      bank: state.bank.slice(0, 150).map(({ title, artist, lang, trackId }) => ({ title, artist, lang, trackId })),
      playlistName: state.playlistName,
      savedPlaylists: state.savedPlaylists.slice(0, 30),
      excludePlayed: state.excludePlayed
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
    if (typeof d.preset === 'string') state.preset = d.preset;
    if (d.catConfig) {
      for (const k of Object.keys(state.catConfig)) {
        if (d.catConfig[k]) state.catConfig[k] = { ...state.catConfig[k], ...d.catConfig[k] };
      }
    }
    if (Number.isInteger(d.targetCount)) state.targetCount = d.targetCount;
    if (Number.isInteger(d.duration)) state.duration = d.duration;
    if (d.difficulty === 'friendly' || d.difficulty === 'hard') state.difficulty = d.difficulty;
    if (Array.isArray(d.playlist)) state.playlist = d.playlist.filter(t => t && t.title && t.artist && (t.preview || t.trackId));
    if (Array.isArray(d.bank)) state.bank = d.bank.filter(t => t && t.title && t.artist);
    if (typeof d.playlistName === 'string') state.playlistName = d.playlistName;
    if (Array.isArray(d.savedPlaylists)) state.savedPlaylists = d.savedPlaylists;
    if (typeof d.excludePlayed === 'boolean') state.excludePlayed = d.excludePlayed;
  } catch {
    // Ignore corrupted storage
  }
}

function recordPlaySession(tracks) {
  if (!Array.isArray(tracks) || !tracks.length) return;
  const now = new Date();
  const timeStr = now.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
  const dateStr = now.toLocaleDateString('id-ID', { day: 'numeric', month: 'short' });
  const compactTracks = tracks.map(({ title, artist, lang, trackId, cover }) => ({
    title, artist, lang, trackId, cover: cover || ''
  }));

  const sig = compactTracks.map(t => songKey(t)).sort().join(',');
  const existing = state.savedPlaylists.find(sp =>
    (sp.tracks || []).map(t => songKey(t)).sort().join(',') === sig
  );
  if (existing) return;

  const session = {
    id: 'ses_' + Date.now(),
    name: `Sesi ${dateStr} · ${timeStr}`,
    createdAt: `${dateStr}, ${timeStr}`,
    tracks: compactTracks
  };
  state.savedPlaylists.unshift(session);
  state.savedPlaylists = state.savedPlaylists.slice(0, 30);
  saveState();
  renderSavedPlaylists();
}

function getExcludedKeySet() {
  const s = new Set();
  if (!state.excludePlayed) return s;
  for (const sp of state.savedPlaylists) {
    for (const t of (sp.tracks || [])) {
      s.add(songKey(t));
      if (t.trackId) s.add('id:' + t.trackId);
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
  document.querySelectorAll('#category-list button, .preset-card, .count-chip, .diff-chip, #secret-capsule button, #saved-playlists-box button')
    .forEach(b => { b.disabled = busy; });
}

function invalidatePlaylist() {
  state.playlist = [];
  state.bank = [];
  state.playlistName = '';
  renderSecretCapsule();
  showStatus('');
}

function renderPresets() {
  document.querySelectorAll('.preset-card').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.preset === state.preset);
  });
  $('custom-panel').classList.toggle('hidden', state.preset !== 'custom');
}

function applyPreset(presetKey) {
  state.preset = presetKey;
  if (PRESETS[presetKey]) {
    const p = PRESETS[presetKey];
    for (const k of Object.keys(state.catConfig)) {
      state.catConfig[k] = { ...p.cats[k] };
    }
    state.targetCount = p.count;
  }
  invalidatePlaylist();
  renderPresets();
  renderCategories();
  renderCountChips();
  saveState();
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
      renderCountChips();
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

function getFairTargetCount(rawCount) {
  const pLen = state.players.length;
  if (pLen > 1 && rawCount > pLen && rawCount - (rawCount % pLen) >= 4) {
    return rawCount - (rawCount % pLen);
  }
  return rawCount;
}

function renderCountChips() {
  document.querySelectorAll('.count-chip').forEach(btn => {
    const active = Number(btn.dataset.count) === state.targetCount;
    btn.className = 'count-chip inline-flex items-center px-gutter-md py-gutter-xs rounded-full font-label text-label-md tabular-nums transition-colors ' + (active
      ? 'bg-light-primary text-light-on-primary'
      : 'bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface hover:bg-light-surface-container');
  });
  if (document.activeElement !== $('custom-count')) {
    $('custom-count').value = state.targetCount;
  }
  $('duration-select').value = String(state.duration);
  document.querySelectorAll('.diff-chip').forEach(btn => {
    const active = btn.dataset.diff === state.difficulty;
    btn.className = 'diff-chip px-gutter-sm py-1 rounded-full font-label text-label-sm transition-colors ' + (active
      ? 'bg-light-primary text-light-on-primary'
      : 'text-light-on-surface-variant hover:text-light-on-surface');
  });

  const rawCount = state.playlist.length || state.targetCount;
  const fairCount = getFairTargetCount(rawCount);
  const pLen = state.players.length;
  const perPlayer = pLen > 1 && fairCount >= pLen ? ` (${Math.floor(fairCount / pLen)}/pemain)` : '';
  $('start-cta-label').textContent = `Mulai bermain · ${fairCount} lagu${perPlayer}`;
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
        </div>
        <p class="font-headline text-title-lg text-light-on-surface mt-0.5 tabular-nums">${state.playlist.length} lagu siap dimainkan</p>
      </div>
    </div>
    <div class="flex flex-wrap gap-1.5">${pills}</div>`;

  renderCountChips();
}

function renderSavedPlaylists() {
  const box = $('saved-playlists-box');
  box.replaceChildren();
  const uniquePlayed = new Set();
  for (const sp of state.savedPlaylists) {
    for (const t of (sp.tracks || [])) uniquePlayed.add(songKey(t));
  }
  const exCount = state.excludePlayed ? uniquePlayed.size : 0;
  $('exclude-badge').classList.toggle('hidden', exCount === 0);
  $('exclude-badge').textContent = exCount + ' lagu dikecualikan';

  if (!state.savedPlaylists.length) {
    box.innerHTML = '<p class="px-gutter-lg py-gutter-md font-body text-label-md text-light-on-surface-variant">Belum ada riwayat sesi bermain. Sesi akan tercatat otomatis setiap kali kamu mulai main.</p>';
    return;
  }

  const headerRow = document.createElement('div');
  headerRow.className = 'px-gutter-lg py-gutter-md bg-light-surface-container-low flex flex-wrap items-center justify-between gap-gutter-sm';
  headerRow.innerHTML = `
    <label class="inline-flex items-center gap-gutter-sm cursor-pointer">
      <input id="global-exclude-toggle" type="checkbox" ${state.excludePlayed ? 'checked' : ''} class="w-4 h-4 accent-[#B22300]">
      <span class="font-label text-label-md text-light-on-surface">Kecualikan semua lagu yang sudah dimainkan</span>
    </label>
    <button id="clear-all-sessions" type="button" class="font-label text-label-sm text-light-error hover:underline">Hapus Semua</button>
  `;
  box.append(headerRow);

  headerRow.querySelector('#global-exclude-toggle').onchange = e => {
    state.excludePlayed = e.target.checked;
    saveState();
    renderSavedPlaylists();
  };
  headerRow.querySelector('#clear-all-sessions').onclick = async () => {
    if (!await appDialog('Hapus semua riwayat?', 'Semua catatan lagu yang sudah dimainkan akan dihapus.')) return;
    state.savedPlaylists = [];
    saveState();
    renderSavedPlaylists();
  };

  state.savedPlaylists.forEach((sp, idx) => {
    const row = document.createElement('div');
    row.className = 'px-gutter-lg py-gutter-md flex items-center justify-between gap-gutter-sm';
    row.innerHTML = `
      <div class="min-w-0">
        <p class="font-title text-title-md text-light-on-surface truncate">${esc(sp.name)}</p>
        <p class="font-mono text-label-sm text-light-on-surface-variant tabular-nums">${(sp.tracks || []).length} lagu • ${esc(sp.createdAt || '')}</p>
      </div>
      <button type="button" class="del-saved inline-flex items-center justify-center w-8 h-8 rounded-full text-light-outline hover:text-light-error hover:bg-light-error-container/40 shrink-0" aria-label="Hapus sesi">
        <span class="material-symbols-outlined text-title-md" aria-hidden="true">delete</span>
      </button>
    `;

    row.querySelector('.del-saved').onclick = async () => {
      if (!await appDialog('Hapus riwayat sesi?', sp.name)) return;
      state.savedPlaylists.splice(idx, 1);
      saveState();
      renderSavedPlaylists();
    };
    box.append(row);
  });
}

async function generateAndStartInstant() {
  if (busy) return;
  if (!state.players.length) {
    startGame();
    return;
  }

  const enabledCats = Object.entries(state.catConfig).filter(([, v]) => v.enabled).map(([k]) => k);
  if (!enabledCats.length) {
    showStatus('Pilih minimal satu kategori musik terlebih dahulu.');
    return;
  }

  const rawDesired = state.preset === 'custom'
    ? Math.max(4, Math.min(150, Number($('custom-count').value) || state.targetCount || 20))
    : state.targetCount;
  state.targetCount = rawDesired;
  const fairTarget = getFairTargetCount(rawDesired);
  const isChaotic = state.preset === 'chaotic';

  busy = true;
  lockSetup();
  showStatus('Menyiapkan 5 lagu pertama…');

  try {
    const exSet = getExcludedKeySet();
    const loadedSeeds = await Promise.all(enabledCats.map(async lang => [lang, await loadCategorySeeds(lang)]));
    const seedMap = Object.fromEntries(loadedSeeds);

    let seedQueue = [];
    if (isChaotic) {
      // Chaotic pure random: throw all categories together and shuffle completely
      for (const lang of enabledCats) {
        const src = seedMap[lang];
        for (const e of [...src.popular, ...src.niche]) {
          seedQueue.push({ entry: e, lang, pop: 'mix' });
        }
      }
      seedQueue = shuffle(seedQueue);
    } else {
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
        if (fresh.length) {
          const keys = new Set(fresh.map(x => artistKey(x.artist) + '|' + x.track.toLowerCase()));
          list = [...fresh.map(x => ({ ...x, recent: true })), ...list.filter(x => !keys.has(artistKey(x.artist) + '|' + x.track.toLowerCase()))];
        }
        return { lang, pop, list };
      });

      const maxLen = Math.max(...groups.map(g => g.list.length));
      for (let r = 0; r < maxLen; r++) {
        for (const g of shuffle(groups)) {
          if (r < g.list.length) {
            seedQueue.push({ entry: g.list[r], lang: g.lang, pop: g.pop });
          }
        }
      }
    }

    // Fast-resolve first 5 songs only so game starts in ~1s
    const initialNeeded = Math.min(fairTarget, 5);
    const pool = new Map();
    const artistCounts = new Map();
    let cursor = 0;
    let failures = 0;

    while (pool.size < initialNeeded && cursor < seedQueue.length && cursor < 60) {
      const batch = seedQueue.slice(cursor, cursor + 3);
      cursor += 3;
      const res = await Promise.allSettled(batch.map(({ entry, lang, pop }) => fetchSeedTracks(entry, lang, pop)));
      for (const r of res) {
        if (r.status === 'fulfilled') {
          for (const t of r.value) {
            const k = songKey(t);
            if (isExcluded(t, exSet) || failedKeys.has(k) || pool.has(k)) continue;
            const a = artistKey(t.artist);
            if (!isChaotic && (artistCounts.get(a) || 0) >= 1 && pool.size < initialNeeded) continue;
            pool.set(k, t);
            artistCounts.set(a, (artistCounts.get(a) || 0) + 1);
            if (pool.size >= initialNeeded) break;
          }
        } else {
          failures++;
        }
      }
      if (failures >= 9 && pool.size === 0) throw Error('network');
    }

    const initialTracks = [...pool.values()];
    if (initialTracks.length < 4) {
      showStatus('Lagu yang memenuhi kriteria belum cukup. Coba hapus sebagian riwayat pengecualian atau ganti mode.');
      return;
    }

    state.bank = [...initialTracks];
    state.playlist = initialTracks;
    state.playlistName = '';
    saveState();

    busy = false;
    lockSetup();
    await startGame({ queue: seedQueue, cursor, chaotic: isChaotic }, fairTarget);
  } catch {
    showStatus('Gagal memuat database atau menghubungi Deezer. Periksa koneksi lalu coba lagi.');
  } finally {
    busy = false;
    lockSetup();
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
  renderCountChips();
  saveState();
};

document.querySelectorAll('.preset-card').forEach(btn => {
  btn.onclick = () => {
    if (busy) return;
    applyPreset(btn.dataset.preset);
  };
});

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

$('custom-count').oninput = () => {
  if (busy) return;
  const raw = Number($('custom-count').value);
  if (raw >= 4 && raw <= 150) {
    state.targetCount = Math.floor(raw);
    invalidatePlaylist();
    renderCountChips();
    saveState();
  }
};

$('custom-count').onchange = () => {
  if (busy) return;
  state.targetCount = Math.max(4, Math.min(150, Number($('custom-count').value) || 20));
  invalidatePlaylist();
  renderCountChips();
  saveState();
};

$('duration-select').onchange = () => {
  state.duration = Number($('duration-select').value) || 15;
  saveState();
};

document.querySelectorAll('.diff-chip').forEach(btn => {
  btn.onclick = () => {
    if (busy) return;
    state.difficulty = btn.dataset.diff === 'hard' ? 'hard' : 'friendly';
    renderCountChips();
    saveState();
  };
});

$('start-btn').onclick = generateAndStartInstant;

$('help-btn').onclick = () => {
  appDialog(
    'Cara Bermain TebakNada',
    [
      '1. Atur Pemain: Tambahkan 1 pemain (Mode Solo) atau beberapa pemain (Pass & Play).',
      '2. Pilih Mode Main: Pilih preset cepat (K-Pop Trending, Indo Hits, Anime & Game, Campur Seru, Chaotic Random) atau Kustom untuk atur sendiri.',
      '3. Mode Pilihan (PG): Friendly = pengecoh beda artis; Hard = pengecoh dari artis yang sama.',
      '4. Skor & Combo: 100 pts + bonus kecepatan (hingga +50 pts) + Combo 🔥 (+10 / +20 pts jika benar berturut-turut).',
      '5. Riwayat Otomatis: Lagu yang sudah dimainkan otomatis dikecualikan agar sesi berikutnya tetap segar.'
    ].join('\n\n'),
    'info'
  );
};

$('sfx-toggle').onclick = () => {
  sfxEnabled = !sfxEnabled;
  $('sfx-icon').textContent = sfxEnabled ? 'volume_up' : 'volume_off';
};

$('handoff-back').onclick = () => {
  game.runId += 1;
  game.bgRunning = false;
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
  const badKey = songKey(game.song);
  failedKeys.add(badKey);
  state.playlist = state.playlist.filter(t => songKey(t) !== badKey);
  saveState();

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
    selectAnswer(null, false);
    return;
  }
  game.idx++;
  releaseAudio(audio);
  audio = new Audio();
  showHandoff();
};

$('play-again-btn').onclick = () => {
  game.runId += 1;
  game.bgRunning = false;
  stopAudio();
  clearPool();
  showScreen('screen-setup');
};

$('share-btn').onclick = async () => {
  const sorted = [...state.players].sort((a, b) => b.score - a.score);
  const lines = ['🎵 Hasil TebakNada', ''];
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
  renderPresets();
  renderCategories();
  renderCountChips();
  renderSecretCapsule();
  renderSavedPlaylists();

  const manifest = await loadManifest();
  if (manifest && $('db-version-label')) {
    $('db-version-label').textContent = `${manifest.totalTracks?.toLocaleString('id-ID') || ''} lagu`;
  }

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
}

initApp();
