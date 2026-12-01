/* ==================== GAMEPLAY FLOW ==================== */
const game = {
  queue: [],
  idx: 0,
  song: null,
  answered: false,
  startTime: 0,
  timerId: null,
  remainMs: 15000
};
const failedKeys = new Set();

function alternatives(t) {
  const m = new Map();
  const norm = x => String(x.title || '').normalize('NFKC').toLowerCase().trim();
  const targetNorm = norm(t);
  const targetSongKey = songKey(t);

  const addCandidate = item => {
    if (!item || !item.artist) return;
    const title = item.title || item.track;
    if (!title) return;
    const normalized = { title, artist: item.artist, lang: item.lang || t.lang };
    const n = norm(normalized);
    if (songKey(normalized) !== targetSongKey && n !== targetNorm && !m.has(n)) {
      m.set(n, normalized);
    }
  };

  for (const x of [...state.playlist, ...state.bank]) {
    if (x.lang === t.lang) addCandidate(x);
  }

  const cachedCat = dbCache.categories.get(t.lang);
  if (cachedCat) {
    for (const x of cachedCat.popular) addCandidate(x);
    for (const x of cachedCat.niche) addCandidate(x);
  }

  return [...m.values()];
}

function showGameStartError(msg) {
  if ($('screen-setup').classList.contains('hidden')) {
    appDialog('Tidak bisa mulai', msg, 'info');
    return;
  }
  $('setup-error').textContent = msg;
  $('setup-error').classList.remove('hidden');
}

async function startGame() {
  if (busy) return;
  $('setup-error').classList.add('hidden');
  if (!state.players.length) {
    showGameStartError('Tambahkan minimal 1 pemain dulu.');
    return;
  }
  if (state.playlist.length < 4) {
    showGameStartError('Playlist butuh minimal 4 lagu. Siapkan playlist terlebih dahulu.');
    return;
  }

  state.players.forEach(p => {
    p.score = 0;
    p.correct = 0;
    p.totalTime = 0;
  });

  busy = true;
  lockSetup();
  showStatus('Menyiapkan database & audio…');

  try {
    const langsInPlaylist = [...new Set(state.playlist.map(t => t.lang).filter(Boolean))];
    await Promise.all(langsInPlaylist.map(l => loadCategorySeeds(l).catch(() => null)));

    game.queue = shuffle(state.playlist.filter(t => !failedKeys.has(songKey(t)) && alternatives(t).length >= 3));
    if (state.players.length > 1 && game.queue.length > state.players.length) {
      const rem = game.queue.length % state.players.length;
      if (rem !== 0 && game.queue.length - rem >= 4) {
        game.queue = game.queue.slice(0, game.queue.length - rem);
      }
    }
    if (!game.queue.length) {
      showGameStartError('Playlist tidak memiliki cukup pilihan sejenis. Acak ulang.');
      return;
    }

    game.idx = 0;
    clearPool();
    game.song = null;

    const firstSlice = game.queue.slice(0, 5);
    if (state.playlistName || firstSlice.some(t => !t.preview)) {
      await Promise.all(firstSlice.map(t => refreshTrackPreview(t)));
    }
    const first = firstSlice.map(preloadSong);
    await Promise.all(first.map(waitAudio));

    if (typeof recordPlaySession === 'function') {
      recordPlaySession(game.queue);
    }
  } finally {
    busy = false;
    lockSetup();
    showStatus('');
  }

  if (game.queue.length) showHandoff();
}

function showHandoff() {
  stopAudio();
  if (game.idx >= game.queue.length) {
    showFinish();
    return;
  }
  const p = state.players[game.idx % state.players.length];
  const nextSong = game.queue[game.idx];
  game.song = null;
  fillAhead();

  const sorted = [...state.players].sort((a, b) => b.score - a.score);
  const rank = sorted.findIndex(x => x.score === p.score) + 1;
  const catName = CAT_META[nextSong.lang]?.name || 'Musik';

  $('handoff-song-progress').textContent = `Lagu ${game.idx + 1} / ${game.queue.length}`;
  $('handoff-cat-label').textContent = catName;
  $('handoff-eyebrow').textContent = state.players.length === 1 ? 'MODE SOLO' : 'PASS & PLAY';
  $('handoff-title').textContent = state.players.length === 1 ? `Siap, ${p.name}?` : `Oper HP ke ${p.name}!`;
  $('handoff-score-label').textContent = 'Skor ' + p.name;
  $('handoff-score-val').textContent = p.score;
  $('handoff-rank-val').textContent = '#' + rank;

  const st = $('handoff-standings');
  st.replaceChildren();
  sorted.forEach((pl, i) => {
    const active = pl === p;
    const row = document.createElement('div');
    row.className = 'px-gutter-lg py-gutter-sm flex items-center justify-between gap-gutter-md ' + (active ? 'bg-light-surface-container-low' : '');
    row.innerHTML = `<div class="flex items-center gap-gutter-sm"><span class="font-mono text-mono-md tabular-nums ${active ? 'text-light-primary' : 'text-light-on-surface-variant'}">${i + 1}.</span><span class="font-title text-title-md ${active ? 'text-light-primary' : 'text-light-on-surface'}">${esc(pl.name)}${active ? ' (Giliran Ini)' : ''}</span></div><span class="font-mono text-mono-md tabular-nums ${active ? 'text-light-primary' : 'text-light-on-surface'}">${pl.score} pts</span>`;
    st.append(row);
  });
  showScreen('screen-handoff');
}

function prepareRound() {
  game.song = game.queue[game.idx];
  game.answered = false;
  game.startTime = 0;
  game.remainMs = state.duration * 1000;
  retryCount = 0;
  stopAudio();

  const p = state.players[game.idx % state.players.length];
  const catName = (CAT_META[game.song.lang]?.name || 'Musik').toUpperCase();

  $('game-avatar').textContent = p.name.slice(0, 1).toUpperCase();
  $('game-turn-name').textContent = 'Giliran ' + p.name;
  $('game-song-progress').textContent = `Lagu ${game.idx + 1} / ${game.queue.length}`;
  $('timer-value').textContent = state.duration + ' dtk';
  $('timer-pill').classList.remove('timer-urgent');
  $('audio-elapsed').textContent = '0:00';
  $('audio-total').textContent = '0:' + String(state.duration).padStart(2, '0');
  $('audio-progress-bar').style.width = '0%';
  $('game-cat-badge').textContent = catName;
  $('game-status-title').textContent = 'Tebak judul lagu ini';
  $('disc-box').innerHTML = '<span class="material-symbols-outlined text-headline-lg" aria-hidden="true">album</span>';
  $('replace-song-btn').classList.add('hidden');
  $('feedback-banner').classList.add('hidden');

  const nextBtn = $('next-turn-btn');
  nextBtn.className = 'w-full inline-flex items-center justify-center gap-gutter-sm px-gutter-xl py-gutter-md rounded-md bg-light-surface-container-lowest text-light-on-surface-variant border border-light-outline-variant hover:bg-light-surface-container-low transition-colors';
  $('next-turn-label').textContent = 'Lewati Lagu Ini';

  // Friendly: prefer different artists; Hard: prefer same artist from full database
  const allAlts = alternatives(game.song);
  const targetArtist = artistKey(game.song.artist);
  const sameArtist = shuffle(allAlts.filter(t => artistKey(t.artist) === targetArtist));
  const diffArtist = shuffle(allAlts.filter(t => artistKey(t.artist) !== targetArtist));

  const picked = [];
  if (state.difficulty === 'hard') {
    picked.push(...sameArtist.slice(0, 3));
  }

  if (picked.length < 3) {
    const seenArtists = new Set([targetArtist, ...picked.map(x => artistKey(x.artist))]);
    for (const t of diffArtist) {
      const a = artistKey(t.artist);
      if (!seenArtists.has(a)) {
        picked.push(t);
        seenArtists.add(a);
      }
      if (picked.length === 3) break;
    }
    for (const t of [...diffArtist, ...sameArtist]) {
      if (picked.length === 3) break;
      if (!picked.includes(t)) picked.push(t);
    }
  }

  const opts = shuffle([game.song, ...picked]);
  const list = $('answer-list');
  list.replaceChildren();
  opts.forEach((t, i) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.dataset.correct = String(songKey(t) === songKey(game.song));
    btn.className = 'answer-option w-full text-left rounded-md bg-light-surface-container-lowest border border-light-outline-variant border-b-2 p-gutter-md flex items-center gap-gutter-md hover:bg-light-surface-container-low active:translate-y-0.5 transition-transform';
    btn.innerHTML = `<span class="option-badge inline-flex items-center justify-center w-9 h-9 rounded-sm bg-light-surface-container text-light-primary font-headline text-title-md shrink-0">${'ABCD'[i]}</span><div class="min-w-0 flex-1"><p class="font-title text-title-md text-light-on-surface text-pretty">${esc(t.title)}</p><p class="font-body text-body-md text-light-on-surface-variant">${esc(t.artist)}</p></div>`;
    btn.onclick = () => selectAnswer(btn, false);
    list.append(btn);
  });

  releaseAudio(audio);
  const key = songKey(game.song);
  audio = audioPool.get(key) || preloadSong(game.song) || new Audio();
  audioPool.delete(key);
  bindAudio();
  for (const t of game.queue.slice(game.idx + 1, game.idx + 6)) preloadSong(t);

  showScreen('screen-game');
  startPlayback();
}

function selectAnswer(btn, isTimeout = false) {
  if (game.answered) return;
  game.answered = true;
  stopAudio();

  const p = state.players[game.idx % state.players.length];
  const elapsedSec = Math.max(
    0.3,
    Math.min(
      state.duration,
      game.startTime
        ? Math.max(0.3, state.duration - game.remainMs / 1000)
        : state.duration
    )
  );
  const isCorrect = Boolean(btn && btn.dataset.correct === 'true');

  document.querySelectorAll('.answer-option').forEach(el => {
    el.disabled = true;
    if (el.dataset.correct === 'true') {
      el.className = 'answer-option w-full text-left rounded-md bg-success-container border border-success text-on-success-container p-gutter-md flex items-center gap-gutter-md' + (isCorrect ? ' correct-pop' : '');
    }
  });

  const banner = $('feedback-banner');
  banner.classList.remove('hidden');

  if (isCorrect) {
    const speedBonus = Math.round(Math.max(0, (state.duration - elapsedSec) / state.duration) * 50);
    const pts = 100 + speedBonus;
    p.score += pts;
    p.correct += 1;
    p.totalTime += elapsedSec;
    playSfx('ok');
    banner.className = 'rounded-lg bg-success-container text-on-success-container p-gutter-md flex items-center gap-gutter-sm banner-bounce';
    $('feedback-icon').textContent = 'check_circle';
    $('feedback-text').textContent = `Tepat! +${pts} pts (100 + ${speedBonus} bonus cepat • ${elapsedSec.toFixed(1)} dtk)`;
  } else {
    if (btn) {
      btn.className = 'answer-option w-full text-left rounded-md bg-light-error-container border border-light-error text-light-on-error-container p-gutter-md flex items-center gap-gutter-md';
    }
    playSfx('bad');
    banner.className = 'rounded-lg bg-light-error-container text-light-on-error-container p-gutter-md flex items-center gap-gutter-sm';
    $('feedback-icon').textContent = isTimeout ? 'timer_off' : 'cancel';
    const prefix = isTimeout ? 'Waktu habis!' : (btn ? 'Kurang tepat!' : 'Dilewati!');
    $('feedback-text').textContent = `${prefix} Lagu aslinya: ${game.song.title} — ${game.song.artist}`;
  }

  if (game.song.cover) {
    $('disc-box').innerHTML = `<img src="${esc(game.song.cover)}" alt="Cover" class="w-full h-full object-cover">`;
  }
  $('game-status-title').textContent = game.song.title;

  const nextBtn = $('next-turn-btn');
  nextBtn.className = 'w-full inline-flex items-center justify-center gap-gutter-sm px-gutter-xl py-gutter-md rounded-md bg-light-primary text-light-on-primary border-b-4 border-light-on-primary-container/20 hover:bg-light-primary-container active:translate-y-0.5 transition-transform';
  if (game.idx + 1 >= game.queue.length) {
    $('next-turn-label').textContent = 'Lihat Skor Akhir';
  } else {
    const nextP = state.players[(game.idx + 1) % state.players.length];
    $('next-turn-label').textContent = state.players.length === 1 ? 'Lagu Berikutnya' : 'Oper HP ke ' + nextP.name;
  }
}

function showFinish() {
  stopAudio();
  clearPool();
  playSfx('win');
  const sorted = [...state.players].sort((a, b) => b.score - a.score);
  const topScore = sorted[0]?.score || 0;
  const winners = sorted.filter(p => p.score === topScore);
  const w = sorted[0] || { correct: 0, totalTime: 0 };

  $('finish-meta').textContent = `TEBAKNADA • ${game.queue.length} LAGU`;
  $('winner-badge').textContent = winners.length > 1 ? 'SERI JUARA 1' : 'JUARA 1';
  $('winner-name').textContent = winners.map(x => x.name).join(' & ');
  $('winner-score').textContent = topScore + ' pts';
  $('winner-correct').textContent = `${w.correct} Lagu`;
  $('winner-avg').textContent = w.correct ? (w.totalTime / w.correct).toFixed(1) + ' dtk' : '-';

  const lb = $('final-leaderboard');
  lb.replaceChildren();
  sorted.forEach(p => {
    const avg = p.correct ? (p.totalTime / p.correct).toFixed(1) + ' dtk' : '-';
    const rank = sorted.findIndex(x => x.score === p.score) + 1;
    const row = document.createElement('div');
    row.className = 'px-gutter-lg py-gutter-md flex items-center justify-between gap-gutter-md';
    row.innerHTML = `<div class="flex items-center gap-gutter-md"><span class="w-8 h-8 rounded-full font-mono text-mono-md flex items-center justify-center tabular-nums ${rank === 1 ? 'bg-light-primary text-light-on-primary' : 'bg-light-surface-container text-light-on-surface'}">${rank}</span><div><p class="font-title text-title-md text-light-on-surface">${esc(p.name)}</p><p class="font-body text-body-md text-light-on-surface-variant tabular-nums">${p.correct} benar • ${avg}</p></div></div><span class="font-mono text-mono-md tabular-nums ${rank === 1 ? 'text-light-primary' : 'text-light-on-surface'}">${p.score} pts</span>`;
    lb.append(row);
  });
  // Clear finished playlist so next game gets fresh songs
  state.playlist = [];
  state.playlistName = '';
  if (typeof saveState === 'function') saveState();
  if (typeof renderSecretCapsule === 'function') renderSecretCapsule();
  showScreen('screen-finish');
}
