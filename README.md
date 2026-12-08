# Ruang Tugas

Dashboard lokal berbahasa Indonesia untuk tim. Leader menulis tujuan, meminta AI membaginya menjadi tugas, meninjau penanggung jawab, lalu membagikan kartu. Anggota membaca brief dan memilih **Jalankan & kirim ke leader**. Hasil muncul di papan leader secara otomatis. Input dan hasil pada versi ini berupa teks.

## Mulai di komputer leader

Pasang Node.js 24 atau lebih baru dan unduh repo. Di folder repo jalankan:

```sh
npm ci
npm run hub
```

Simpan **kunci pribadi leader** yang muncul saat hub pertama kali dibuat. Biarkan terminal ini aktif. Buka terminal kedua di folder yang sama:

```sh
npm start
```

Buka **http://127.0.0.1:4320** dan masukkan kunci leader. Pilih **Tambah anggota**, buat satu identitas untuk setiap orang, dan kirim kunci masing-masing secara pribadi. Kunci memberi akses ke peran dan data milik orang tersebut. Setiap anggota menggunakan instalasi dan akun OS pribadinya.

## Hubungkan anggota di komputer lain

Hub menyimpan kartu dan hasil di SQLite, mendengarkan pada loopback port 4310. Agar semua komputer memakai papan yang sama, sediakan akses ke hub melalui tunnel SSH atau reverse proxy HTTPS tim. Contoh jika komputer hub memiliki layanan SSH yang dapat diakses anggota:

```sh
ssh -N -L 4310:127.0.0.1:4310 nama-pengguna@alamat-komputer-hub
```

Di komputer anggota, biarkan tunnel aktif, unduh repo, jalankan `npm ci` lalu `npm start`, buka alamat dashboard lokal dan masukkan kunci anggota. Anggota hanya menjalankan klien. Untuk hub di belakang HTTPS, atur `RUANG_HUB` ke origin HTTPS hub sebelum menjalankan klien. Hanya endpoint hub yang dibagikan ke tim. Klien dan callback OAuth tetap di perangkat masing-masing.

## Jalankan pekerjaan

1. Setiap orang memilih **Hubungkan ChatGPT**, login di halaman OpenAI, memilih workspace Business miliknya, dan memberi izin penggunaan paket untuk aplikasi. Admin workspace perlu mengizinkan aplikasi. Jika akses aplikasi atau paket belum tersedia, jalur AI belum bisa digunakan. Kunci tim hanya membuka papan.
2. Leader memilih **Buat tugas**, mengisi tujuan dan memilih **Susun dengan AI leader**. Leader dapat mengedit judul, instruksi, dan penanggung jawab sebelum membagikan. Pilihan **Tulis tugas sendiri** juga tersedia.
3. Anggota membuka brief, lalu menekan **Jalankan & kirim ke leader**. Klien memilih model pertama yang tersedia untuk profil aktif. Teks tugas dikirim dari perangkat anggota ke OpenAI, lalu hasil lengkap dikirim ke hub. Leader dapat membaca hasil lewat **Lihat hasil**. Papan diperbarui setiap empat detik.
4. Ketika pengiriman hasil gagal, klien menyimpan hasil di perangkat dan mencoba mengirim kembali setiap 30 detik selama anggota terhubung. Tombol **Kirim ulang hasil** juga tersedia. Pengiriman ulang tidak mengulang inferensi. Jika klien mati sebelum hasil tersimpan, tugas dapat diambil ulang setelah 15 menit dan permintaan AI baru memakai kuota. Hub harus aktif saat sinkronisasi.

## Akses dan data

Aplikasi memakai OAuth Authorization Code dengan PKCE, validasi ID token, serta izin penggunaan paket. Token akses ChatGPT hanya ada dalam memori proses lokal. Hub tidak menerima token ChatGPT. Hub menyimpan hash kunci tim dan teks pekerjaan. Leader dapat melihat seluruh tugas, anggota hanya dapat melihat dan menjalankan tugasnya sendiri. Data lokal ada di `.data/` yang diabaikan Git. Simpan folder database dan kunci leader secara privat. Setelah klien ditutup, masuk kembali dengan kunci tim dan hubungkan ulang ChatGPT. Saat token kedaluwarsa, hubungkan ulang akun. Kelola akses aplikasi dari pengaturan ChatGPT.

Integrasi ditujukan untuk aplikasi open-source **yang dijalankan lokal**. Akses pemakaian paket bergantung pada dukungan OpenAI, izin organisasi dan batas akun. Distribusi sebagai layanan AI hosted memerlukan akses yang sesuai. Setiap orang menggunakan paket untuk tugasnya sendiri. Leader tidak dapat menjalankan tugas atas nama anggota.

- [Panduan login dan penggunaan paket](https://developers.openai.com/siwc/quickstart)
- [Pengaturan paket Business](https://help.openai.com/en/articles/20001542-using-your-chatgpt-plan-in-other-apps-and-sites)
- [Ketentuan Sign in with ChatGPT](https://openai.com/policies/sign-in-with-chatgpt-terms/)

## Mode Otonom

Pilihan default **Paket ChatGPT leader** menggunakan akun yang terhubung pada klien leader. Pilih **Otonom**, tuliskan tujuan, lalu pilih **Jalankan dengan paket leader** untuk mengizinkan satu pekerjaan otomatis. Klien lokal melakukan seluruh permintaan dan menyimpan riwayatnya di perangkat leader. Biarkan proses klien menyala. Jika sesi habis atau paket mencapai batas, pekerjaan terhenti dan draf tetap tersedia. Untuk pekerjaan berikutnya, hubungkan ulang jika diperlukan.

Pilihan terpisah **OpenAI API hub** memakai `OPENAI_API_KEY` di file `.env` pada komputer hub. Pilihan `RUANG_MODEL` mengganti model default `gpt-4.1-mini`. Pemakaian jalur ini ditagihkan ke proyek API. Setiap sumber memiliki riwayat sendiri.

Di dashboard leader pilih **Otonom**, tuliskan hasil teks yang diinginkan, lalu pilih **Jalankan otonom** sekali. Leader menentukan kriteria dan membagi pekerjaan ke maksimal tiga agen virtual. Setiap putaran, leader membaca seluruh draf dan dapat mengembalikan bagian tertentu dengan catatan revisi. Maksimal dua putaran revisi, hingga 13 panggilan model per perintah (1 rencana, 9 draf, dan 3 pemeriksaan). Hasil akhir tersedia setelah leader menyetujuinya. Penilaian memakai model dan hanya mencakup teks yang tersedia. Mode ini tidak menjalankan kode, browsing, atau mengirim pekerjaan ke akun anggota.

Kantor menampilkan pengambilan tugas, penyerahan draf, pemeriksaan, dan pengambilan revisi. Klik meja untuk membaca draf agen. Hub menyimpan pekerjaan dan riwayat di SQLite. Jika hub berhenti saat ada pekerjaan aktif, status menjadi terhenti saat hub dinyalakan lagi. Draf terakhir tetap dapat dibaca; delapan perintah terbaru ditampilkan di dashboard.

## Verifikasi

Jalankan `npm test`. Tes menjalankan hub dan dua klien HTTP dengan penyedia AI pengganti. Tes mencakup rencana AI, penugasan, pembatasan akun, penolakan origin asing, pengiriman hasil setelah gangguan jaringan, dan pencegahan eksekusi ganda. Untuk uji integrasi nyata, gunakan dua akun yang diizinkan dan satu tugas teks kecil. Tes otomatis tidak menggunakan kuota Business.

`HUB_PORT` mengubah port hub. `PORT` mengubah port klien dan callback. `RUANG_DATA` mengubah direktori penyimpanan lokal. Gunakan direktori terpisah jika menjalankan dua klien pada komputer yang sama.
