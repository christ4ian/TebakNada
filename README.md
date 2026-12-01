# TebakNada

Game tebak lagu **Pass & Play** dan **Mode Solo** berbasis web yang menggunakan cuplikan audio dari Deezer.

---

## Fitur Utama

- **Pass & Play & Mode Solo**: Main bareng teman di satu HP atau main sendiri.
- **5 Kategori Musik**: Klasik Piano, K-Pop, Jepang Populer (J-Pop, Anime & Game OST), Indonesia Populer, dan Pop Barat.
- **Popularity Meter**: Pilih variasi lagu **Populer**, **Campur**, atau **Niche** di tiap kategori.
- **Smart Preloading**: Menyiapkan 5 lagu berikutnya agar audio cepat diputar, plus tombol ganti lagu jika audio bermasalah.
- **Playlist Rahasia & Tersimpan**: Simpan playlist favorit atau kecualikan playlist yang sudah pernah dimainkan.
- **Update Database Otomatis**: GitHub Actions memperbarui database lagu setiap hari pukul **02.17 WIB** tanpa perlu menyalakan laptop.

---

## Struktur Folder

```text
TebakNada/
├── index.html                  # Halaman utama game
├── assets/
│   ├── css/style.css           # Tampilan & warna coral light mode
│   └── js/
│       ├── database.js         # Pembaca database JSON & API Deezer
│       ├── audio.js            # Pemutar audio, SFX & Smart Preloading
│       ├── game.js             # Alur permainan & skor
│       └── app.js              # State, tampilan UI & playlist
├── database/
│   ├── kpop.json               # Database lagu K-Pop
│   ├── indonesia.json          # Database lagu Indonesia
│   ├── japanese.json           # Database lagu Jepang
│   ├── english.json            # Database lagu Pop Barat
│   ├── classical.json          # Database karya piano klasik
│   ├── manifest.json           # Ringkasan versi & jumlah lagu
│   └── checkpoints.json        # Penanda posisi scan otomatis
├── scripts/
│   ├── sources.json            # Pengaturan sumber data musik
│   ├── common.py               # Fungsi bantu, rate limit & deduplikasi
│   ├── update_*.py             # Script pembaruan per kategori
│   ├── run_updater.py          # Pengatur Daily, Deep & Manual Scan
│   └── validate_database.py    # Pemeriksa keabsahan JSON & metadata
└── .github/workflows/
    └── update_database.yml     # Otomatisasi update & deploy GitHub Pages
```

---

## Cara Kerja Update Otomatis

Database diperbarui otomatis oleh **GitHub Actions** menggunakan script Python (bukan AI) sehingga tidak memakan kuota AI dan tidak perlu menyalakan komputer:

1. **Daily Update** — berjalan otomatis setiap hari pukul **02.17 WIB** (`19:17 UTC`) untuk mencari rilisan terbaru.
2. **Deep Scan** — berjalan otomatis setiap minggu (Minggu pukul **03.23 WIB**) untuk melengkapi katalog lagu lama menggunakan *checkpoint* agar tidak mengulang dari awal.
3. **Manual Scan** — bisa dijalankan kapan saja lewat tab **Actions** di GitHub (bahkan dari browser HP).

### Cara Menjalankan Manual Scan dari GitHub

1. Buka repository **TebakNada** di GitHub.
2. Klik tab **Actions** → pilih workflow **Update Music Database & Deploy Pages**.
3. Klik tombol **Run workflow**.
4. Pilih parameter yang diinginkan:
   - **Kategori musik**: `all`, `kpop`, `indonesia`, `english`, `japanese`, atau `classical`
   - **Mode pencarian**: `daily` (rilisan baru), `deep` (pencarian menyeluruh), atau `validate` (cek database saja)
   - **Dari tahun / Sampai tahun** (opsional)
   - **Target maksimal lagu baru** (contoh: `50` atau `200`)
5. Klik **Run workflow** dan tunggu selesai. Website akan otomatis ter-deploy ulang.

---

## Menjalankan di Laptop (Lokal)

Karena game membaca file JSON dari folder `database/`, buka menggunakan server lokal (bukan klik dua kali `index.html`):

```bash
python -m http.server 8000
```

Lalu buka `http://localhost:8000` di browser.
