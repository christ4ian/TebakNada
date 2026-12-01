/* ==================== WEB AUDIO SFX & SMART PRELOADING ENGINE ==================== */
let sfxEnabled = true;
let audioCtx = null;

function playSfx(type) {
  if (!sfxEnabled) return;
  try {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();
    const now = audioCtx.currentTime;
    if (type === 'win') {
      [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
        const o = audioCtx.createOscillator();
        const g = audioCtx.createGain();
        o.type = 'triangle';
        o.connect(g);
        g.connect(audioCtx.destination);
        o.frequency.setValueAtTime(f, now + i * 0.09);
        g.gain.setValueAtTime(0.12, now + i * 0.09);
        g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.09 + 0.4);
        o.start(now + i * 0.09);
        o.stop(now + i * 0.09 + 0.42);
      });
      return;
    }
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    if (type === 'ok') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(523.25, now);
      osc.frequency.setValueAtTime(659.25, now + 0.08);
      osc.frequency.setValueAtTime(783.99, now + 0.16);
      gain.gain.setValueAtTime(0.14, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
      osc.start(now);
      osc.stop(now + 0.36);
    } else if (type === 'bad') {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(220, now);
      osc.frequency.linearRampToValueAtTime(150, now + 0.25);
      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
      osc.start(now);
      osc.stop(now + 0.3);
    }
  } catch {
    // Ignore audio context restriction errors
  }
}

/* ==================== AUDIO PRELOADER, COUNTDOWN & WATCHDOG ==================== */
let audio = new Audio();
const audioPool = new Map();
let audioVersion = 0;
let watchTimer = null;
let cutoffTimer = null;
let retryCount = 0;
let attempting = false;
let lastAudioTime = 0;
let lastAdvance = 0;

function stopAnswerTimer() {
  if (typeof game !== 'undefined' && game.timerId) {
    clearInterval(game.timerId);
    game.timerId = null;
  }
  const pill = $('timer-pill');
  if (pill) pill.classList.remove('timer-urgent');
}

function startAnswerTimer() {
  if (typeof game === 'undefined' || game.answered || game.timerId) return;
  game.remainMs = state.duration * 1000;
  let lastTick = Date.now();
  game.timerId = setInterval(() => {
    if (game.answered) {
      stopAnswerTimer();
      return;
    }
    const now = Date.now();
    game.remainMs = Math.max(0, game.remainMs - (now - lastTick));
    lastTick = now;
    const secLeft = Math.ceil(game.remainMs / 1000);
    $('timer-value').textContent = secLeft + ' dtk';
    $('timer-pill').classList.toggle('timer-urgent', secLeft <= 5 && secLeft > 0);

    if (game.remainMs <= 0) {
      stopAnswerTimer();
      if (typeof selectAnswer === 'function') selectAnswer(null, true);
    }
  }, 100);
}

function stopAudio(keepAnswerTimer = false) {
  attempting = false;
  clearTimeout(watchTimer);
  watchTimer = null;
  clearTimeout(cutoffTimer);
  cutoffTimer = null;
  if (!keepAnswerTimer) stopAnswerTimer();
  audioVersion++;
  audio.pause();
  $('replace-song-btn').classList.add('hidden');
  $('disc-box').classList.remove('disc-spin');
  $('play-icon').textContent = 'play_arrow';
}

function releaseAudio(a) {
  if (!a) return;
  a.pause();
  a.onplaying = a.ontimeupdate = a.onended = a.onerror = null;
  a.removeAttribute('src');
  a.load();
}

function clearPool() {
  for (const a of audioPool.values()) releaseAudio(a);
  audioPool.clear();
  releaseAudio(audio);
  audio = new Audio();
}

function preloadSong(t) {
  if (!t || !t.preview) return null;
  const k = songKey(t);
  if (audioPool.has(k)) return audioPool.get(k);
  const a = new Audio();
  a.preload = 'auto';
  a.src = t.preview;
  audioPool.set(k, a);
  a.load();
  return a;
}

function fillAhead() {
  const slice = game.queue.slice(game.idx, game.idx + 5);
  const wanted = new Set(slice.map(songKey));
  for (const [k, a] of audioPool) {
    if (!wanted.has(k)) {
      releaseAudio(a);
      audioPool.delete(k);
    }
  }
  for (const t of slice) {
    if (!game.song || songKey(t) !== songKey(game.song) || (audio.paused && game.answered)) {
      preloadSong(t);
    }
  }
}

function waitAudio(a) {
  return new Promise(resolve => {
    if (!a || a.readyState >= 3 || a.error) {
      resolve();
      return;
    }
    let timer = null;
    const done = () => {
      clearTimeout(timer);
      a.removeEventListener('canplay', done);
      a.removeEventListener('error', done);
      resolve();
    };
    a.addEventListener('canplay', done);
    a.addEventListener('error', done);
    timer = setTimeout(done, 8000);
  });
}

function armWatchdog(v) {
  clearTimeout(watchTimer);
  lastAdvance = Date.now();
  lastAudioTime = audio.currentTime || 0;
  function check() {
    if (!attempting || game.answered || v !== audioVersion) return;
    if (audio.currentTime > lastAudioTime + 0.025) {
      lastAudioTime = audio.currentTime;
      lastAdvance = Date.now();
      $('replace-song-btn').classList.add('hidden');
    }
    if (Date.now() - lastAdvance >= 10000) {
      $('replace-song-btn').classList.remove('hidden');
      $('game-status-title').textContent = 'Audio belum berjalan';
    }
    watchTimer = setTimeout(check, 250);
  }
  watchTimer = setTimeout(check, 250);
}

async function startPlayback() {
  if (game.answered) return;
  if (attempting) {
    attempting = false;
    audioVersion++;
    clearTimeout(watchTimer);
    clearTimeout(cutoffTimer);
    audio.pause();
    $('replace-song-btn').classList.add('hidden');
    $('disc-box').classList.remove('disc-spin');
    $('play-icon').textContent = 'play_arrow';
    return;
  }
  if (audio.currentTime >= state.duration || audio.ended) audio.currentTime = 0;
  attempting = true;
  const v = ++audioVersion;
  armWatchdog(v);
  $('play-icon').textContent = 'pause';
  try {
    await audio.play();
  } catch {
    if (v === audioVersion) {
      $('game-status-title').textContent = 'Ketuk tombol putar';
      $('play-icon').textContent = 'play_arrow';
      attempting = false;
    }
  }
}

function bindAudio() {
  const audioDone = () => {
    attempting = false;
    clearTimeout(watchTimer);
    clearTimeout(cutoffTimer);
    $('replace-song-btn').classList.add('hidden');
    audio.pause();
    $('disc-box').classList.remove('disc-spin');
    $('play-icon').textContent = 'replay';
  };

  audio.onplaying = () => {
    if (!attempting || game.answered) return;
    if (!game.startTime) game.startTime = Date.now();
    startAnswerTimer();
    lastAdvance = Date.now();
    $('replace-song-btn').classList.add('hidden');
    $('disc-box').classList.add('disc-spin');
    $('play-icon').textContent = 'pause';
    $('game-status-title').textContent = 'Tebak judul lagu ini';

    clearTimeout(cutoffTimer);
    const remainingSnippetMs = Math.max(0, (state.duration - (audio.currentTime || 0)) * 1000);
    cutoffTimer = setTimeout(() => {
      if (attempting && !game.answered) audioDone();
    }, remainingSnippetMs + 30);
  };

  audio.ontimeupdate = () => {
    if (game.answered) return;
    const cur = Math.min(state.duration, audio.currentTime);
    if (cur > lastAudioTime + 0.025) {
      lastAudioTime = cur;
      lastAdvance = Date.now();
      $('replace-song-btn').classList.add('hidden');
    }
    $('audio-progress-bar').style.width = Math.min(100, cur / state.duration * 100) + '%';
    $('audio-elapsed').textContent = '0:' + String(Math.floor(cur)).padStart(2, '0');
    if (audio.currentTime >= state.duration) audioDone();
  };

  audio.onerror = async () => {
    if (game.answered || !game.song) return;
    const currentSong = game.song;
    if (retryCount < 1 && currentSong.trackId) {
      retryCount++;
      const freshUrl = await refreshTrackPreview(currentSong);
      if (freshUrl && game.song === currentSong && !game.answered) {
        audio.src = freshUrl;
        audio.load();
        try {
          await audio.play();
          return;
        } catch {
          $('play-icon').textContent = 'play_arrow';
        }
      }
    }
    $('replace-song-btn').classList.remove('hidden');
    $('game-status-title').textContent = 'Audio gagal dimuat';
  };

  audio.onended = audioDone;
}
