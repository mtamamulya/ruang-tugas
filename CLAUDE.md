# Melanjutkan Ruang Tugas

Snapshot ini berasal dari commit `3554d47` pada repo [mtamamulya/ruang-tugas](https://github.com/mtamamulya/ruang-tugas/tree/3554d47). Baca `README.md` untuk instalasi lengkap.

## Tujuan pengguna

Pengguna ingin memberi satu perintah dari dashboard leader dan melihat agen mengambil tugas, mengerjakan draf, menyerahkan hasil, dan merevisi di kantor pixel art 2D. Untuk mode otonom, sumber yang dipilih pengguna adalah **Paket ChatGPT leader**. Seluruh permintaan untuk pekerjaan itu berjalan pada klien lokal leader menggunakan sesi leader yang telah diotorisasi. Jalur OpenAI API hub tersedia sebagai pilihan terpisah.

## Menjalankan proyek

Gunakan Node.js 24 atau lebih baru. Dari folder yang memuat `package.json`, jalankan `npm ci` dan `npm test`. Untuk instalasi baru, nyalakan `npm run hub` di satu terminal dan `npm start` di terminal kedua. Hub memakai port 4310, sedangkan dashboard lokal memakai port 4320. Masukkan kunci leader dari terminal hub, hubungkan ChatGPT melalui halaman resmi, lalu pilih **Otonom → Paket ChatGPT leader**. Login tim dan koneksi ChatGPT adalah dua langkah tersendiri.

Pada laptop asal, periksa dahulu apakah port sudah digunakan. Klien anggota sebelumnya memakai port 4321, dan sesi uji sebelumnya memakai direktori data khusus. Memulai proses dari folder baru dengan lokasi data default dapat membuat tim baru. Memulai ulang klien menghapus sesi OAuth dalam memori.

## Peta source

| File | Tanggung jawab |
| --- | --- |
| `local.mjs` | Server lokal, status dashboard, callback OAuth, akses leader, dan endpoint `POST /leader-plan`. |
| `chatgpt.mjs` | Login OAuth dengan PKCE, verifikasi identitas, status sesi, dan permintaan model memakai paket pengguna. |
| `hub.mjs` | Anggota, hak akses, penyimpanan tugas tim di SQLite, dan jalur otonom berbasis API. |
| `autonomy.mjs` | Perencanaan, pembagian ke maksimal tiga agen, pemeriksaan, maksimal dua putaran revisi, dan penyimpanan hasil. |
| `public/app.js` | Interaksi dashboard, pembaruan status, riwayat proses, dan animasi kantor 2D. |
| `public/index.html`, `public/style.css` | Struktur dan tampilan dashboard. |
| `workflow.test.mjs`, `autonomy.test.mjs` | Uji integrasi lokal dan siklus revisi dengan model pengganti. |

## Masalah terakhir yang perlu dilanjutkan

Tes tugas biasa pernah berhasil mengirim jawaban `17 + 25 = 42` dari anggota ke leader. Keempat tes otomatis lulus ketika paket ini dibuat. Tes nyata mode otonom untuk tiga caption kopi **belum berhasil dimulai pada pemeriksaan terakhir**.

Pengguna melaporkan bahwa tab leader menampilkan **Putuskan akun** setelah refresh. Namun pembacaan langsung `GET http://127.0.0.1:4320/state` pada waktu pemeriksaan menunjukkan `board.me.role = leader`, `account.connected = false`, dan `planRuns = []`. Percobaan `POST /leader-plan` mengembalikan HTTP 403. Penyebab perbedaan tampilan dan status server belum diketahui.

1. Bandingkan respons `/state` pada tab pengguna dengan respons langsung dari server pada waktu yang sama. Periksa origin, port, `board.me.role`, `account.connected`, dan apakah permintaan status berhasil. Cukup catat nilai yang relevan tanpa menyalin token, URL callback lengkap, atau isi database.
2. Jika klien yang sama menunjukkan sesi leader aktif, periksa `planRuns` agar tes tidak dijalankan dua kali. Buka **Otonom** pada dashboard sebelum mengirim perintah agar pengguna dapat melihat proses.
3. Gunakan brief berikut. Setelah tugas selesai, laporkan tiga caption dan jumlah revisi yang benar-benar tercatat di riwayat. Jika terhenti, laporkan tahap dan pesan kesalahan aktual.

> Buat tiga caption Instagram promosi kopi untuk kedai lokal. Bagi satu caption per agen dengan tema ritual pagi, jeda siang, dan ngopi bersama teman. Gunakan bahasa Indonesia santai, maksimal 35 kata per caption, dengan pembuka dan ajakan bertindak yang berbeda. Hindari mengarang harga, diskon, merek, atau alamat. Periksa tiap caption dan minta revisi khusus bila ada kekurangan.

Distribusi ini berisi source, dokumentasi, lisensi, dan lockfile. Konfigurasi rahasia, sesi akun, data tim, serta hasil pribadi tetap berada di perangkat asal.
