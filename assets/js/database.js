/* ==================== DATABASE & DEEZER API MODULE ==================== */
const $ = id => document.getElementById(id);

const esc = x => String(x ?? '').replace(/[&<>"']/g, c => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[c]));

const shuffle = a => {
  const arr = [...a];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
};

const artistKey = a => String(a || '')
  .toLowerCase()
  .normalize('NFKC')
  .replace(/[^\p{L}\p{N}]/gu, '')
  .replace(/^gidle$/, 'idle');

const songKey = t => String(t.title || '')
  .normalize('NFKC')
  .toLowerCase()
  .replace(/\s*\((?:remaster(?:ed)?[^)]*|radio edit|album version|single version)\)\s*$/i, '')
  .replace(/[^\p{L}\p{N}]/gu, '') + '|' + artistKey(t.artist);

const CAT_META = {
  classical: {
    name: 'Klasik Piano',
    icon: 'piano',
    dbKey: 'classical',
    desc: 'Early–Late Romantic & Impresionis (Chopin, Liszt, Schubert, Debussy, Ravel, Satie)'
  },
  ko: {
    name: 'K-Pop',
    icon: 'stars',
    dbKey: 'kpop',
    desc: 'Hits K-Pop populer & rilisan terbaru'
  },
  ja: {
    name: 'Jepang Populer',
    icon: 'sports_esports',
    dbKey: 'japanese',
    desc: 'Opening anime ikonik & OST game populer Jepang'
  },
  id: {
    name: 'Indonesia Populer',
    icon: 'queue_music',
    dbKey: 'indonesia',
    desc: 'Lagu Indonesia hits zaman sekarang'
  },
  en: {
    name: 'Pop Barat',
    icon: 'public',
    dbKey: 'english',
    desc: 'Lagu pop Barat terkenal & hits global'
  },
  theme: {
    name: 'Tema Kustom',
    icon: 'auto_awesome',
    desc: 'Dari pencarian kata kunci Deezer'
  }
};

const dbCache = {
  manifest: null,
  categories: new Map()
};

/**
 * Load database/manifest.json dynamically.
 * @returns {Promise<object|null>}
 */
async function loadManifest() {
  if (dbCache.manifest) return dbCache.manifest;
  try {
    const res = await fetch('./database/manifest.json', { cache: 'no-cache' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    dbCache.manifest = await res.json();
    return dbCache.manifest;
  } catch (err) {
    console.warn('Gagal memuat manifest.json:', err);
    return null;
  }
}

/**
 * Load and split a category JSON into popular/niche/recent buckets.
 * @param {string} lang - 'ko' | 'id' | 'ja' | 'en' | 'classical'
 * @returns {Promise<{popular: Array, niche: Array, recent: Array}>}
 */
async function loadCategorySeeds(lang) {
  if (dbCache.categories.has(lang)) return dbCache.categories.get(lang);

  const meta = CAT_META[lang];
  if (!meta || !meta.dbKey) return { popular: [], niche: [], recent: [] };

  const manifest = await loadManifest();
  const relPath = manifest?.categories?.[meta.dbKey]?.file || `database/${meta.dbKey}.json`;
  const res = await fetch('./' + relPath.replace(/^\.?\//, ''), { cache: 'no-cache' });
  if (!res.ok) throw new Error(`Gagal memuat database ${meta.dbKey} (HTTP ${res.status})`);
  const data = await res.json();
  const tracks = Array.isArray(data.tracks) ? data.tracks : [];

  const currentYear = new Date().getFullYear();
  const popular = [];
  const niche = [];
  const recent = [];

  for (const t of tracks) {
    if (!t || !t.artist || !t.title) continue;
    const entry = {
      artist: t.artist,
      track: t.title,
      query: t.query || `${t.artist} ${t.title}`,
      year: t.year ?? null,
      mode: t.popularity === 'niche' ? 'niche' : 'popular',
      source: t.source || '',
      audioProvider: t.audioProvider || null,
      audioId: t.audioId || null,
      iconic: t.iconic ?? null,
      titleTrack: t.titleTrack ?? null
    };
    if (entry.mode === 'niche') niche.push(entry);
    else popular.push(entry);

    if (entry.year && entry.year >= currentYear - 1) {
      recent.push(entry);
    }
  }

  // Fallback for categories where popular or niche bucket is empty
  const allMapped = [...popular, ...niche];
  const result = {
    popular: popular.length ? popular : allMapped,
    niche: niche.length ? niche : allMapped,
    recent
  };
  dbCache.categories.set(lang, result);
  return result;
}

/* ==================== DEEZER JSONP API ==================== */
const jsonpInFlight = new Map();

function deezerJsonp(path) {
  if (jsonpInFlight.has(path)) return jsonpInFlight.get(path);

  const promise = new Promise((resolve, reject) => {
    const cb = 'dz_' + Math.random().toString(36).slice(2) + '_' + Date.now().toString(36);
    const script = document.createElement('script');
    let settled = false;
    let timer = null;

    function clean(isTimeout) {
      clearTimeout(timer);
      script.remove();
      if (isTimeout) {
        // Swallow late JSONP callback without throwing ReferenceError
        window[cb] = () => { delete window[cb]; };
        setTimeout(() => { delete window[cb]; }, 15000);
      } else {
        delete window[cb];
      }
    }

    window[cb] = d => {
      if (settled) return;
      settled = true;
      clean(false);
      if (d && d.error) reject(Error(d.error.message || ('Deezer error ' + d.error.code)));
      else resolve(d);
    };

    script.onerror = () => {
      if (settled) return;
      settled = true;
      clean(false);
      reject(Error('Koneksi Deezer gagal'));
    };

    timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      clean(true);
      reject(Error('Deezer timeout'));
    }, 9000);

    const sep = path.includes('?') ? '&' : '?';
    script.src = 'https://api.deezer.com/' + path + sep + 'output=jsonp&callback=' + cb;
    document.head.append(script);
  }).finally(() => {
    jsonpInFlight.delete(path);
  });

  jsonpInFlight.set(path, promise);
  return promise;
}

async function searchDeezer(q, limit = 40) {
  const d = await deezerJsonp('search?q=' + encodeURIComponent(q) + '&limit=' + Math.min(limit, 60));
  return (d.data || [])
    .filter(t => t.preview && t.title && t.artist?.name)
    .map(t => ({
      title: t.title,
      artist: t.artist.name,
      preview: t.preview,
      cover: t.album?.cover_medium || '',
      rank: Number(t.rank || 0),
      trackId: t.id,
      albumId: t.album?.id || null,
      year: ''
    }));
}

async function refreshTrackPreview(t) {
  if (!t || !t.trackId) return null;
  try {
    const d = await deezerJsonp('track/' + t.trackId);
    if (d && d.preview) {
      t.preview = d.preview;
      if (d.album?.cover_medium) t.cover = d.album.cover_medium;
      return d.preview;
    }
  } catch {
    // Ignore refresh failure; caller handles fallback
  }
  return null;
}

const isBadVariant = (title, lang) =>
  /\((?:[^)]*\b(?:live|karaoke|acoustic|remix|rem\/x|sped up|slowed|demo|commentary|8-bit|lullaby|tribute|japanese ver\.?|japanese version|jp ver\.?|english ver\.?|english version|chinese ver\.?|chinese version)\b[^)]*)\)/i.test(title) ||
  (lang !== 'classical' && lang !== 'ja' && /\((?:inst\.?|instrumental)\)/i.test(title));

function matchArtist(found, target) {
  const a = artistKey(found);
  const b = artistKey(target);
  if (a === b) return true;
  if (b.length >= 5 && a.includes(b) && !/karaoke|tribute|cover|players|quartet|8bit/.test(a)) return true;
  return false;
}

async function fetchSeedTracks(entry, lang, popMode) {
  const normalize = x => x.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  const isObj = typeof entry === 'object' && entry !== null;

  // Fast path if track already has verified Deezer audioId
  if (isObj && entry.audioProvider === 'deezer' && entry.audioId) {
    try {
      const d = await deezerJsonp('track/' + entry.audioId);
      if (d && d.preview && d.title && d.artist?.name) {
        return [{
          title: entry.track || d.title,
          artist: entry.artist || d.artist.name,
          preview: d.preview,
          cover: d.album?.cover_medium || '',
          rank: Number(d.rank || 0),
          trackId: d.id,
          albumId: d.album?.id || null,
          year: entry.year || null,
          lang,
          recent: !!entry.recent
        }];
      }
    } catch {
      // Fall through to search
    }
  }

  const isSingle = isObj && entry.track;
  const isMulti = isObj && Array.isArray(entry.tracks);
  const targetArtist = isObj ? entry.artist : entry;
  const q = isObj && entry.query ? entry.query : (isSingle ? (entry.artist + ' ' + entry.track) : targetArtist);

  const raw = (await searchDeezer(q, isSingle ? 12 : 45))
    .filter(t => !isBadVariant(t.title, lang))
    .map(t => ({ ...t, lang }));
  if (!raw.length) return [];

  if (isSingle) {
    const wanted = normalize(entry.track);
    if (lang === 'classical' || entry.game) {
      const words = entry.track.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, '').split(/\s+/).filter(w => w.length >= 3);
      const hit = raw.find(t => {
        const nt = normalize(t.title);
        return nt.includes(wanted) || words.filter(w => nt.includes(w)).length >= Math.max(1, Math.ceil(words.length * 0.6));
      });
      return hit ? [{ ...hit, title: entry.track, artist: entry.artist }] : [];
    }
    const am = raw.filter(t => matchArtist(t.artist, targetArtist));
    const exact = am.filter(t =>
      normalize(t.title) === wanted ||
      normalize(t.title.replace(/\s*\((?:feat\.?|with|ft\.?).*?\)\s*$/i, '')) === wanted
    );
    return exact.slice(0, 1).map(t => ({ ...t, recent: !!entry.recent, year: entry.year || null }));
  }

  const am = raw.filter(t => matchArtist(t.artist, targetArtist));
  if (isMulti) {
    const wantedList = entry.tracks.map(normalize);
    const matched = [];
    for (const w of wantedList) {
      const hit = am.find(t => normalize(t.title).includes(w) || w.includes(normalize(t.title.replace(/\s*\(.*?\)\s*/g, ''))));
      if (hit && !matched.some(x => songKey(x) === songKey(hit))) matched.push(hit);
    }
    return matched;
  }

  const sorted = [...am].sort((a, b) => (b.rank || 0) - (a.rank || 0));
  if (popMode === 'popular') return sorted.slice(0, 5);
  if (popMode === 'niche') return sorted.length > 6 ? shuffle(sorted.slice(4, 18)).slice(0, 5) : shuffle(sorted).slice(0, 5);
  return shuffle(sorted.slice(0, 12)).slice(0, 5);
}
