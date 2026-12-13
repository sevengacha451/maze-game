# DESAIN — THREADBELL

## Bar kompetisi (dari brief: 4.685 entri jam pertama)
Judul kompetitor rata-rata 6,6 kata; yang terpanjang 34–39 kata menjual:
fog-of-war/lantern + minimap yang terisi saat berjalan, kunci/seal membuka
gerbang keluar, run ditimer + dihitung langkah, banyak level (5–24),
musuh/warden, medali/bintang, mode ekstra (daily seed/endless/ghost).
Juri (RULES.txt): 1) maze terlihat + jalan keluar ditandai + peta terisi +
run ditimer/dihitung, 2) kedalaman (makin sulit karena alasan, alat yang
mengubah rute, salah belok ada harganya), 3) feel/polish, 4) look/orisinal,
5) struktur source per file satu tugas.

## Hook pembeda (bukan lantern/flood)
**THREADBELL — labirin yang berputar mengikuti lonceng, dan benang emas
yang bisa digulung balik.**
- **Turnstile walls**: pintu putar di persimpangan berputar 90° setiap
  lonceng berbunyi (periode terlihat di HUD sebagai ring lonceng yang
  mengisi + bunyi peringatan). Rute yang terbuka sekarang tertutup 6 detik
  lagi — pemain merencanakan rute mengikuti fase, bukan cuma menghafal.
  Turnstile hanya ditaruh di tepi loop (braided) dan divalidasi BFS di
  kedua fase, jadi level selalu bisa diselesaikan.
- **Golden thread**: benang emas mengikuti jejak pemain persis. Tekan Q
  untuk menggulung benang balik ke persimpangan/checkpoint terakhir
  (animasi unwind, penalti +3 detik). Salah belok ada harganya, tapi
  tidak pernah jadi jalan buntu yang membosankan.
- Kombinasi keduanya = alat yang mengubah rute (kriteria juri #2).

## Core loop
Jelajahi maze berkabut → kumpulkan seal → gerbang keluar terbuka →
keluar sebelum par, hindari warden, manfaatkan fase lonceng.

## Sistem (memenuhi/melebihi bar)
- 18 level kampanye, 3 zona bertema: Verdant Cloister (teal/hijau),
  Ember Vaults (bara/oranye), Violet Deep (ungu). Ukuran 13×9 → 27×19,
  maze seeded (recursive backtracker + braid), par dari panjang solusi BFS.
- Fog of war: sel terjelajah terang, belum terjelajah siluet redup;
  cahaya radial mengikuti pemain. **Minimap terisi** sel demi sel,
  menandai pemain, seal terlihat, dan gerbang setelah ditemukan.
- Seal (1–3 per level) membuka gerbang keluar yang ditandai lengkung
  bercahaya + beacon.
- Musuh 2 tipe AI nyata: **Warden** (patroli waypoint, mengejar via BFS
  saat pemain dalam jangkauan, sentuh = −1 hati + respawn checkpoint +
  penalti waktu) dan **Shade** (berkeliaran, melompat ke dekat pemain
  berkala, sentuh = mencuri waktu −5 detik + kabut menebal sesaat).
- Hazard 2 tipe: **ember vents** (semburan api periodik berfase) dan
  **rift pairs** (portal teleport berpasangan di zona ungu).
- Skor: timer + langkah + par waktu/langkah → bintang 1–3, medali,
  best time tersimpan (localStorage), skor run.
- Mode: Campaign 18 level + level select berbintang, **Daily Seed**
  (maze dari tanggal), **Endless Descent** (prosedural makin dalam,
  skor kedalaman). Ghost: best-run thread ditampilkan sebagai benang
  perak tipis saat mengulang level.
- Suara WebAudio synth penuh (langkah, seal, lonceng, alert warden,
  fanfare menang, ambient pad per zona), mute M.
- Juice: partikel seal/vent/exit, floating text, screen shake, tween
  gerak halus, animasi putar turnstile, layar menang berbintang,
  pause, help, menu judul, level select.
- Kontrol: WASD/panah, klik mouse = pathfind BFS ke sel tujuan,
  Q rewind thread, P/Esc pause, M mute, R restart.

## Presentasi / screenshot
Canvas 1280×720. Maze besar memenuhi layar kiri, panel kanan berisi
minimap yang terisi, ring lonceng, timer/langkah/par, seal, hati.
Dinding bergradien + bevel + tekstur titik seeded per zona; lantai
berpola papan redup; benang emas bercahaya; gerbang lengkung emas.
4 screenshot: 1) cover gameplay zona 2 (maze+gerbang+minimap+timer
terlihat), 2) menu judul + pilihan mode, 3) zona ungu rift+shade,
4) layar menang bintang/par. Semua render asli via mode `?shot=`.

## Judul pitch (draf)
"Threadbell v1 — rotating turnstile walls on a bell timer, golden rewind
thread, 18 levels in 3 zones, wardens and shades, fog minimap that fills,
timed par stars, daily seed and endless descent" (33 kata)

## v2 (iterasi 13 Des, sebelum tutup 19.00 WIB)
- **Chime shards**: pickup opsional cyan di dead end (3/4/5 per zona),
  +150 skor, HUD Shards n/N, titik di minimap, bunyi chime — detour
  keputusan rute; salah belok bisa membayar.
- Exit: pilar cahaya saat terbuka, label EXIT berpelat gelap (tidak
  bertabrakan dengan aktor), ring denyut di lantai, lengkung lebih besar.
- Benang emas: glow lebar + inti terang + aliran cahaya beranimasi +
  simpul checkpoint terlihat.
- Turnstile: ghost bar fase berikutnya (merah saat peringatan lonceng).
- Dinding ber-drop-shadow, fog checker lebih terbaca, banner berpelat,
  panel HUD baris Shards, squash pemain mengikuti kecepatan, shake
  kecil saat bump/shade mencuri waktu.
- Screenshot diambil ulang; staging shot kini detour ke shard terdekat
  (state hasil jalan sungguhan) dan tidak mengunjungi ulang seal lama.
- Tes logika 20/20 (3 tes shard baru).

## Struktur source (kriteria juri #5)
game/index.html, game/src/{rng,levels,maze,scoring,audio,render,input,
enemies,main}.js — satu file satu tugas, nama fungsi deskriptif.
Logika murni (rng/levels/maze/scoring) bisa dites di Node tanpa DOM.


## v3 (13 Des, sesudah round 3: peringkat 2.752/12.800)
Diagnosa: sistem dalam tapi cover tak terbaca di contact sheet juri.
- Kamera dekat 64px/sel mengikuti pemain; dinding tebal ber-depth;
  fog belum dijelajah hitam pekat, sudah dijelajah terang; benang tipis;
  panah EXIT di tepi viewport; HUD lebih besar.
- Bell Freeze (Space, abilities.js): warden/shade/turnstile berhenti 3s,
  jam bell berhenti, cooldown 12s di HUD.
- Relic draft 1-dari-3 antar level (relics.js): Extra Heart, Swift
  Boots, Chime Magnet; terbawa sepanjang run.
- Screenshot stage ulang; cover dicek terbaca pada 768x480.
