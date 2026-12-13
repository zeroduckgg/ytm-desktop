# YTM Desktop

Client YouTube Music **tidak resmi** untuk Windows, dibangun dengan Electron + TypeScript + React + Tailwind.
Proyek ini dikerjakan bertahap; dokumen ini menjelaskan kondisi **Tahap 10**.

## Status tahap

| Tahap | Isi | Status |
|---|---|---|
| 1 | Scaffold, window utama, pencarian (+ saran otomatis), pemutaran, media keys, i18n ID/EN | ✅ |
| 2 | Home/Explore, halaman Artis/Album/Playlist, antrian drag-and-drop, SQLite (favorit, playlist lokal) | ✅ |
| 3 | Download manager (yt-dlp + ffmpeg, format/kualitas, metadata, duplikat), halaman Downloads | ✅ |
| 4 | Tray, mini player, SMTC, notifikasi, lirik sinkron, login opsional, auto-update yt-dlp, installer final | ✅ ada di repo ini |

## Fitur Tahap 1

- Pencarian lagu, album, artis, playlist, dengan saran otomatis saat mengetik (`Ctrl+K` / `Ctrl+L` fokus ke kolom cari).
- Pemutaran lagu: play/pause, next/prev, seek, volume/mute, shuffle, repeat (off/all/one).
- Media keys Windows (Play/Pause, Next, Previous, Stop) dan tombol Spasi untuk play/pause.
- Antarmuka gelap bergaya YouTube Music: sidebar, player bar, skeleton loading, responsif terhadap resize.
- Bahasa Indonesia dan Inggris (ganti dari sidebar).
- Pesan error ramah: offline, diblokir wilayah, rate limit, butuh login, konten tidak tersedia.

## Fitur Tahap 2

- **Home** (rekomendasi) dan **Explore**, ditampilkan sebagai rak horizontal; hasil di-cache 5 menit.
- **Halaman Artis, Album, Playlist** (tombol Putar/Acak, daftar lagu, rak album/single/artis serupa).
- **Navigasi** dengan tombol kembali/maju (`Alt+←` / `Alt+→`).
- **Antrian** (ikon daftar di player bar): urutan bisa diubah dengan drag-and-drop, klik untuk memutar, hapus per item.
- **Menu lagu (⋯)**: putar berikutnya, tambah ke antrian, tambah ke playlist, buka artis/album.
- **Favorit** (ikon hati) dan **playlist lokal** (buat, ganti nama, hapus, hapus lagu) disimpan di SQLite
  (`%APPDATA%\ytm-desktop\library.db`).
- Jika modul SQLite gagal dimuat, aplikasi tetap berjalan; hanya fitur Pustaka yang menampilkan pesan error.

## Fitur Tahap 3 (Download)

- Tombol unduh di setiap lagu (⋯ → Unduh), dan **Unduh semua** pada album / playlist / favorit / playlist lokal.
- **Download manager**: antrian, progres (kecepatan + ETA), jeda / lanjutkan / batalkan, **auto-retry** (3x dengan jeda 2/5/10 dtk untuk error jaringan), batas unduhan paralel (default 3). Unduhan yang terputus saat aplikasi ditutup dikembalikan sebagai *dijeda*.
- **Format**: m4a (AAC), mp3, opus; **kualitas** 128/192/256/320 kbps. Metadata (judul, artis, album, tahun, nomor) dan **cover art** disematkan ke file.
- **Folder** dan **template nama file** bisa diatur, mis. `{artist} - {title}` atau `{artist}/{album}/{title}` (token: `{artist} {title} {album} {year}`). Karakter terlarang Windows dibersihkan otomatis.
- **Deteksi duplikat**: lagu yang sudah diunduh (dan filenya masih ada) dilewati.
- Halaman **Unduhan**: pengaturan, tab *Berlangsung* / *Selesai*, putar offline, *Tampilkan di folder*, hapus dari daftar. Lagu yang sudah diunduh otomatis diputar dari file lokal (tanpa internet).

Catatan penting:
- **Kualitas**: audio YouTube sumbernya sekitar 128–160 kbps (hingga 256 kbps untuk Premium). Memilih 320 kbps hanya mengodekan ulang, tidak menambah kualitas.
- `npm run fetch-bin` sekarang mengunduh **yt-dlp.exe dan ffmpeg.exe**. Build ffmpeg yang diunduh adalah varian **GPL**; bila Anda mendistribusikan installer, Anda wajib memenuhi ketentuan lisensi GPL (sertakan pemberitahuan lisensi dan tautan ke sumbernya), atau gunakan build ffmpeg LGPL.
- Unduhan bergantung pada yt-dlp; bila YouTube berubah dan unduhan gagal, jalankan `npm run fetch-bin -- --force` untuk memperbarui. (Pembaruan otomatis saat launch menyusul di tahap 4.)

## Fitur Tahap 4

- **System tray**: menutup jendela (X) menyembunyikan aplikasi ke tray; menu tray berisi Play/Pause, Next, Previous, Mini player, Quit. Bisa dimatikan di Pengaturan.
- **Mini player**: jendela kecil tanpa bingkai, selalu di atas (ikon di bar pemutar atau menu tray). Audio tetap diputar dari jendela utama yang disembunyikan.
- **Notifikasi** saat lagu berganti (hanya bila jendela utama tidak sedang aktif) dan **SMTC**: info lagu, cover, dan tombol play/pause/next/prev/seek muncul di overlay media Windows lewat Media Session API. Media key keyboard tetap berfungsi.
- **Lirik sinkron** (ikon mikrofon di bar pemutar) dari [LRCLIB](https://lrclib.net): baris aktif disorot dan mengikuti lagu, klik baris untuk loncat ke bagian itu. Jika hanya ada lirik biasa, ditampilkan tanpa sinkronisasi.
- **Login opsional** (Pengaturan → Akun): masuk lewat halaman Google sendiri; aplikasi tidak melihat/menyimpan password. Cookie sesi dipakai untuk Beranda yang dipersonalisasi dan konten dibatasi usia (stream & unduhan), lalu dihapus saat keluar. Google kadang memblokir login di browser tertanam; aplikasi tetap bisa dipakai penuh tanpa akun.
- **Auto-update yt-dlp** setiap aplikasi dibuka (di latar belakang). Salinan yang bisa diperbarui disimpan di `%APPDATA%\ytm-desktop\bin`, jadi tetap berfungsi pada versi portable / instalasi tanpa hak tulis. Ada juga tombol "Periksa pembaruan" di Pengaturan.

## Penyempurnaan Tahap 5

- **UI**: runtime React diganti **Preact** (kode & library React tetap dipakai lewat `preact/compat`; Tailwind hanya CSS saat build). Bundle JS jauh lebih kecil, halaman selain Beranda dimuat saat dibuka (code-splitting), warna/tema disegarkan.
- **Hemat RAM**: batas heap V8, cache disk dibatasi, satu proses renderer untuk jendela utama + mini player, **mode hemat RAM** (default; mematikan akselerasi GPU dan mengaktifkan mode low-end Chromium; bisa dimatikan di Pengaturan, butuh restart), throttling + pembersihan cache saat disembunyikan ke tray tanpa musik, daftar panjang dirender malas (`content-visibility`), cache data dibatasi.
- **Riwayat putar** (Pustaka → Riwayat, 300 lagu terakhir) dan **lanjutkan sesi terakhir**: antrian, lagu, dan posisi dipulihkan (dalam keadaan jeda) saat aplikasi dibuka.
- **Impor playlist** dari tautan YouTube / YouTube Music (Pustaka → Playlist → Impor) menjadi playlist lokal, hingga 500 lagu.
- **Equalizer 10 band** (preset + kustom, ±12 dB, pre-amp otomatis anti-clipping) dan **normalisasi volume** (perataan dinamika, bukan ReplayGain per lagu). Graf audio hanya dibuat saat fitur dinyalakan, jadi tanpa EQ tidak ada tambahan beban.

- **Tampilan baru**: panel melayang dengan sudut membulat, sidebar dengan penanda aksen, kartu dengan efek hover, **5 tema** (Tengah malam, AMOLED, Samudra, Hutan, Plum) dan **6 warna aksen** (Pengaturan → Tampilan), serta layar penuh **Sedang Diputar** (klik sampul di bar pemutar): sampul besar, latar buram dari sampul, kontrol, dan lirik sinkron berdampingan.
- **Impor playlist** juga mendukung **Mix/radio** (`list=RD...`) lewat endpoint "next"; hasilnya berupa cuplikan isi mix saat ini (~25–50 lagu).

Setelah memperbarui, jalankan `npm install --ignore-scripts` sekali (dependensi berubah: React → Preact). **Jangan** menjalankan `npm audit fix --force`: perintah itu menaikkan Electron/Vite/electron-vite/youtubei.js ke versi mayor yang tidak kompatibel dengan proyek ini.

## Tahap 6 (fitur terinspirasi ytm-rs)

Catatan: installer `.exe` yang dilampirkan tidak bisa diekstrak di sandbox, jadi daftar fitur diambil dari README/wiki publik ytm-rs.

- **Radio lagu** (menu lagu → "Start radio"), **autoplay** saat antrean habis, dan **prefetch** lagu berikutnya.
- **Kecepatan putar** (0.5x–2x, opsi pitch), **pilih perangkat output**, **offset waktu lirik** per lagu, dan **kotak filter** di daftar.
- Pintasan: **F11** layar penuh, **Ctrl +/-/0** zoom, **Ctrl+M** mini player; tombol **thumbnail taskbar** (prev/play/next).
- **Scrobble ListenBrainz** dan **Discord Rich Presence** (butuh Application ID Discord milikmu sendiri) di Pengaturan.

Sengaja dilewati: SponsorBlock (kita hanya audio), listen-together (butuh server), impor Spotify (butuh login Spotify), Last.fm (butuh API key), tema terang/30 tema, 20 bahasa, auto-update aplikasi (butuh server rilis).

## Tahap 7–8 (tampilan mengikuti screenshot ytm-rs + Library terunduh)

- Sidebar ikon saja (Beranda, Jelajah, Pustaka, Unduhan), pintasan Favorit dan Terunduh, tombol Equalizer, bahasa, dan Pengaturan di bawah.
- Latar gelap dengan cahaya merah (aksen) di tepi kiri, pencarian bentuk pil.
- Beranda: chip mood bentuk pil, daftar lagu 3 kolom dengan menu titik tiga, rak dengan tombol geser kiri/kanan dan kartu lebih besar.
- Pemutar bawah: garis seek merah tipis di atas, sampul di tepi kiri, judul + artis • album, suka, kontrol dengan tombol putar putih besar, waktu, volume, lirik, antrean, mini player, dan tombol panah untuk membuka "Sedang diputar".
- Sedang diputar: menutupi area konten (pemutar tetap di bawah). Sampul besar di kiri, lirik atau antrean ("Berikutnya" + autoplay) di kanan sesuai tombol di pemutar.
- Pustaka: tab Playlist, Disukai, Terunduh, Riwayat. Tab Playlist menampilkan kartu otomatis Favorit dan Terunduh. Tab Terunduh memutar lagu dari disk tanpa internet.
- Belum ada: halaman Artis/Upload, tombol dislike, tombol muat ulang, dan bilah judul kustom.

## Tahap 9–10 (tanpa title bar, mini player, login browser, rekomendasi)

- **Tanpa title bar:** header aplikasi bisa diseret; tombol minimize/maximize/close tetap tampil di kanan atas dan warnanya mengikuti tema.
- **Mini player:** sampul penuh di kiri; judul, artis, dan kontrol (suka, sebelumnya, putar/jeda, berikutnya, bisu) di kanan.
- **Login YouTube tanpa cookie:** Pengaturan → Akun → **Masuk dengan Google (kode)**. Aplikasi menampilkan kode, halaman google.com/device terbuka otomatis, masukkan kode itu di browser mana pun lalu setujui (seperti login di TV). Aplikasi hanya menyimpan token masuk (terenkripsi); password dan cookie tidak pernah dibagikan. Setelah masuk, nama, handle, dan foto akun tampil di kartu Akun. Cara cadangan di "Cara masuk lainnya": impor cookie dari browser (Firefox paling andal) atau cookies.txt. Catatan: login hanya untuk Beranda/Jelajahi pribadi; pemutaran dan unduhan lewat yt-dlp tetap berjalan tanpa login.
- **Rekomendasi untukmu** di Beranda: radio dari 3 lagu yang terakhir kamu putar + 1 favorit acak, tanpa lagu yang sudah ada di riwayat/favorit. Dihitung di perangkat, disimpan di memori 30 menit.
- **Lirik:** tombol Timing di baris sendiri (tidak menimpa lirik), baris atas/bawah memudar dan ada ruang kosong supaya baris terakhir tetap bisa di tengah.
- **Dihapus:** tray icon (menutup jendela = keluar).
- **Hemat RAM:** sampul diminta dalam ukuran sesuai tampilan (≤256 px di daftar), tanpa blur besar di layar Sedang diputar, batas heap V8 256 MB, cache disk 30 MB, cache halaman 10 entri. Angkanya belum diukur di Windows.

## Fitur tambahan (terinspirasi ytm-rs)

- **Kontrol pemutaran** (panel Equalizer): sleep timer (15/30/60 menit atau akhir lagu), ulang A-B, fade masuk/keluar antar lagu (bukan crossfade tumpang-tindih), lewati bagian hening.
- **SponsorBlock** (Pengaturan > Pemutaran): melewati bagian non-musik. Hanya 4 karakter awal hash ID video yang dikirim ke sponsor.ajay.app.
- **Sembunyikan lagu explicit**, **halaman awal**, **visualizer** di Sedang diputar, **6 tema baru**.
- **Last.fm**: scrobble lewat otorisasi di situs Last.fm (butuh API key + shared secret gratis dari last.fm/api/account/create; password tidak pernah dimasukkan di aplikasi). Secret dan session key disimpan terenkripsi.
- **Romanisasi lirik** (Hangul, kana, Sirilik; kanji tidak didukung) — hasil perkiraan.
- **Proxy kustom** (http/https/socks4/socks5) untuk YouTube, unduhan, lirik, dan scrobble.
- **Pintasan media global** yang bisa diubah.
- **Dislike** (lagu dilewati seterusnya), tab **Artis** di Pustaka, tombol **muat ulang** (Ctrl+R), impor playlist **Spotify publik** (dicocokkan ke YouTube Music; hanya ±100 lagu pertama).
- **Pembaruan otomatis penuh**: pembaruan diunduh di latar belakang dan dipasang saat aplikasi ditutup (dapat dimatikan di Pengaturan).

## Login Google

Di Pengaturan ada tiga cara masuk:

1. **Masuk dengan Google** – membuka jendela login Google langsung (tanpa kode). Google kadang menolak jendela aplikasi dengan pesan "This browser or app may not be secure"; jika begitu, pakai cara 2.
2. **Masuk dengan Google (kode)** – OAuth device code, tanpa password/cookie di aplikasi.
3. **Cara masuk lainnya** – impor cookie dari browser atau `cookies.txt`.

Pencarian, Jelajahi, album, dan artis selalu memakai klien anonim sehingga tetap jalan walau login bermasalah; login hanya dipakai untuk Beranda pribadi dan info akun.

## Rilis otomatis (GitHub Actions)

File `.github/workflows/release.yml` membangun dan merilis installer otomatis. Cukup:

```powershell
# 1. naikkan "version" di package.json (mis. 0.4.1), lalu commit dan push
git add .
git commit -m "Versi 0.4.1"
git push
# 2. buat dan dorong tag yang sama dengan versi (awalan v)
git tag v0.4.1
git push origin v0.4.1
```

Tab **Actions** di GitHub menampilkan prosesnya (sekitar 5–10 menit); hasilnya muncul di **Releases**. Tag harus sama dengan `version` di `package.json`, kalau tidak build dihentikan.

## Pembaruan aplikasi (GitHub Releases)

App memeriksa rilis terbaru di `github.com/zeroduckgg/ytm-desktop` 15 detik setelah dibuka (tanpa error bila offline) dan lewat Pengaturan → Pembaruan aplikasi → Cek pembaruan. Bila ada versi lebih baru, app mengunduh file `*Setup*.exe` dari rilis itu, mencocokkan SHA-256 bila GitHub menyediakannya, lalu menjalankan installer. Build portable hanya membuka halaman rilis.

Cara menerbitkan versi baru:

1. Naikkan `"version"` di `package.json` (mis. `0.3.1`).
2. `npm run dist` → file ada di folder `dist`.
3. Di GitHub: Releases → Draft a new release → tag `v0.3.1` (harus sama dengan versi) → unggah file `YTM Desktop-Setup-0.3.1.exe` (dan portable bila mau) → Publish release. Rilis harus **bukan draft/pre-release** agar terbaca sebagai "latest".

Repo harus publik. Alamat repo ada di `src/main/services/appUpdate.ts` (`UPDATE_REPO`).

## Persyaratan

- Windows 10/11 x64
- **Node.js 20.11 atau lebih baru** (disarankan Node 22 LTS) dan npm 10+
- Git (opsional)

## Setup dari nol

```powershell
cd ytm-desktop
npm install
npm run fetch-bin   # mengunduh yt-dlp.exe + ffmpeg.exe ke resources/bin (wajib untuk pemutaran fallback & download)
# better-sqlite3 (modul native) di-rebuild untuk Electron oleh skrip postinstall.
# Jika gagal: npx electron-builder install-app-deps
npm run dev         # menjalankan app mode development (hot reload)
```

## Build

```powershell
npm run build       # typecheck + build main/preload/renderer ke folder out/
npm run dist        # build + buat installer NSIS dan versi portable di folder dist/
```

Hasil `dist/`:

- `YTM Desktop-Setup-<versi>.exe` (installer NSIS)
- `YTM Desktop-<versi>-portable.exe` (versi portable)

Ikon: `build/icon.png` (512x512) dipakai untuk installer, jendela, dan tray; ganti file itu untuk ikon kustom. Sebelum `npm run dist`, pastikan `npm run fetch-bin` sudah dijalankan (yt-dlp.exe dan ffmpeg.exe ikut dibundle ke installer). `npmRebuild: false` dipakai karena `better-sqlite3` sudah disiapkan untuk Electron saat `npm install`; bila Anda mengganti versi Electron, jalankan `npx electron-builder install-app-deps` dulu.

## Struktur folder

```
ytm-desktop/
├─ electron-builder.yml          # konfigurasi installer Windows x64 (NSIS + portable)
├─ electron.vite.config.ts       # build main / preload / renderer (+ CSP saat produksi)
├─ scripts/fetch-binaries.mjs    # unduh yt-dlp.exe
├─ resources/bin/                # yt-dlp.exe (+ ffmpeg.exe nanti), dibundle via extraResources
└─ src/
   ├─ shared/                    # tipe & konstanta IPC yang dipakai main, preload, renderer
   ├─ main/
   │  ├─ index.ts                # window, single instance, media keys, keamanan navigasi
   │  ├─ ipc/index.ts            # handler IPC
   │  ├─ ipc/validate.ts         # validasi & sanitasi input dari renderer
   │  └─ services/
   │     ├─ youtube.ts           # youtubei.js: search, saran, home/explore/artis/album/playlist, URL audio
   │     ├─ db.ts                # SQLite (better-sqlite3): favorit & playlist lokal
   │     ├─ streamProxy.ts       # proxy HTTP loopback untuk elemen <audio> (header benar, Range/seek)
   │     ├─ ytdlp.ts             # pemanggilan yt-dlp via child_process
   │     └─ errors.ts            # pemetaan error mentah -> kode error ramah
   ├─ preload/index.ts           # contextBridge, API minimal (tanpa ipcRenderer mentah)
   └─ renderer/src/
      ├─ pages/                  # Home, Explore, Detail (artis/album/playlist), Library, LocalPlaylist
      ├─ components/             # Sidebar, SearchBar, TrackRow, TrackMenu, QueuePanel, PlayerBar, dst.
      ├─ hooks/useAsync.ts       # pemuatan data + cache memori
      ├─ store/                  # Zustand: player, search, nav, library, toast, ui, lang
      ├─ i18n/dictionary.ts      # teks ID/EN
      └─ utils/format.ts
```

## Cara kerja pemutaran

1. Renderer meminta stream lewat IPC `resolveStream(videoId)`.
2. Main process mencari URL audio dengan youtubei.js. Jika gagal, fallback ke `yt-dlp -g`.
3. URL asli googlevideo tidak diberikan ke renderer. Renderer memutar `http://127.0.0.1:<port>/stream/<id>`, yaitu proxy lokal yang hanya menerima koneksi loopback, menambahkan header yang dibutuhkan, dan meneruskan Range request supaya seek berfungsi.
4. Bila URL kedaluwarsa (403/410), URL baru diminta otomatis satu kali.

Keamanan: `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, link eksternal dibuka di browser sistem, CSP diterapkan pada build produksi.

## Disclaimer

Aplikasi ini adalah proyek pihak ketiga, **tidak berafiliasi dengan, tidak disponsori, dan tidak didukung oleh YouTube, Google, atau YouTube Music**. Aplikasi ini ditujukan **untuk penggunaan pribadi**.

Pengguna **bertanggung jawab sepenuhnya** untuk mematuhi [Ketentuan Layanan YouTube](https://www.youtube.com/t/terms) serta hukum hak cipta yang berlaku di negaranya. Mengunduh atau menyalin konten yang dilindungi hak cipta tanpa izin dapat melanggar hukum dan ketentuan layanan tersebut. Gunakan fitur unduhan (tahap 3) hanya untuk konten yang Anda berhak menyimpannya secara offline. Pengembang tidak bertanggung jawab atas penyalahgunaan aplikasi ini.

## Lisensi

MIT (kode proyek ini). yt-dlp, ffmpeg, dan dependensi lain mengikuti lisensi masing-masing.
