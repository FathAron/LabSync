# LABSYNC — PANDUAN AUDIT MANUAL & PEMBAGIAN UAT (3 AUDITOR)

> **Tanggal Pembuatan:** 2 Desember 2026  
> **Lingkup:** Pengujian manual menyeluruh lintas fitur, aktor (`Guest/Auth`, `Praktikan`, `Asprak`, `Aslab`, `System/Backend/Rules`), aplikasi Mobile (`EAS Dev Build`) & Web Browser  
> **Dokumen Terkait:**
> - [LABSYNC_DEFECT_REGISTER.md](./LABSYNC_DEFECT_REGISTER.md)
> - [LABSYNC_FINAL_READINESS.md](./LABSYNC_FINAL_READINESS.md)
> - [LABSYNC_COMPLETE_TEST_CASES.md](./LABSYNC_COMPLETE_TEST_CASES.md)

---

## 0. Persiapan Bersama Sebelum Memulai

1. **Perangkat & Build:**
   - **Mobile (Android/iOS):** Gunakan **EAS Development Build** agar kamera QR (`expo-camera`), GPS (`expo-location`), dan Push Notification tray berfungsi penuh (Expo Go standar tidak memuat seluruh native module dev build).
   - **Web Browser:** Siapkan browser desktop untuk menguji kompatibilitas Web (`Peta Lab`, `window.confirm`, responsivitas UI).
2. **Backend, Env & Firebase Rules:**
   - Pastikan [firestore.rules](../firestore.rules) dan [storage.rules](../storage.rules) terbaru sudah ter-deploy ke Firebase Project uji.
   - Jalankan [local-notification-backend/index.js](../local-notification-backend/index.js) dengan `.env` aktif (`MIDTRANS_SERVER_KEY` Sandbox aktif + endpoint dapat diakses perangkat/tunnel bila menguji webhook Midtrans live).
   - Opsional: jalankan [backend-ai/server.js](../backend-ai/server.js) jika ingin menguji endpoint AI online (`EXPO_PUBLIC_AI_API_URL`), atau biarkan mati untuk menguji fallback offline.
3. **Akun Uji Minimal (4 Akun):**
   - **Auditor 1 (Praktikan):** 1 akun **Praktikan Kelas A** + 1 akun **Praktikan Kelas B** (untuk verifikasi isolasi kelas/lab dan switch akun).
   - **Auditor 2 (Asprak):** 1 akun **Asprak** (yang hanya ditugaskan ke Kelas A / Lab A1 oleh Auditor 3).
   - **Auditor 3 (Aslab & System Ops):** 1 akun **Aslab** (email whitelist asisten) + akses terminal backend & Firebase Console.

---

## 1. Alur Koordinasi Lintas Auditor (Timeline 4 Fase)

1. **Fase 1 — Setup Awal (Auditor 3):** Buat Lab, Kelas, & tugaskan Asprak + Praktikan -> **Auditor 1 & 2** verifikasi onboarding/registrasi & tampilan awal.
2. **Fase 2 — Siklus Sesi & Presensi Live (Auditor 2 <-> Auditor 1):** Auditor 2 buat sesi & buka gerbang presensi -> Auditor 1 uji **Scan QR** (tepat waktu), **Kode 6 Digit** (simulasi terlambat -> terbit denda), & error geofencing.
3. **Fase 3 — Izin, AI, Pembayaran Midtrans & Peta (Auditor 1 <-> Auditor 2 <-> Auditor 3):** Auditor 1 ajukan izin (lampiran) & bayar denda Midtrans -> Auditor 2 review izin -> Auditor 3 pantau webhook, push notification, & metrik finansial di Dashboard.
4. **Fase 4 — Isolasi, Pemindahan Lab & Negative Security Test (Semua):** Auditor 3 pindahkan praktikan antar-lab -> Auditor 1 & 2 cek sinkronisasi daftar hadir/jadwal -> semua jalankan percobaan negative/bypass.

---

## 2. Pembagian Tugas & Checklist per Auditor

### Auditor 1 — Praktikan, Auth Onboarding & Mobile Client Experience

**Fokus:** Alur tamu/auth (`app/(auth)/*`), tab praktikan (`Beranda`, `Riwayat`, `Perizinan`, `Peta Lab`, `Denda`), `Scan QR` & `Presensi` 6 digit, geofencing GPS, profil, serta notifikasi.

| Kode | Fitur / Operasi | Langkah Pengecekan Manual | Kriteria **PASS** | Status |
|---|---|---|---|---|
| **A1-01** | **Welcome, Register & Whitelist** | 1. Buka aplikasi saat logout (`welcome`).<br>2. Buka Daftar -> pilih peran **Praktikan**, isi form lengkap (Nama, NIM, Email, Kelas mis. `A`, Password), submit.<br>3. Coba daftar **Asisten** memakai email biasa (non-whitelist), lalu coba buka route sembarang mis. `/halaman-tidak-ada` (`+not-found`). | - Teks UI di [welcome.tsx](../app/(auth)/welcome.tsx) & [+not-found.tsx](../app/+not-found.tsx) berbahasa Indonesia rapi.<br>- Praktikan masuk ke `/student`; form asisten menampilkan teks bantuan syarat whitelist email asisten.<br>- Pendaftaran asisten non-whitelist ditolak rules tanpa meninggalkan sesi login menggantung.<br>- `+not-found` tampil sesuai tema terang + link kembali sesuai status login. | `[ ] PASS` `[ ] FAIL` `[ ] BLOCKED` |
| **A1-02** | **Login, Lupa Sandi & Auth Persistence** | 1. Coba login dengan password salah.<br>2. Buka **Lupa Kata Sandi** ([forgot-password.tsx](../app/(auth)/forgot-password.tsx)) -> tekan tombol kembali.<br>3. Login sebagai **Praktikan Kelas A**.<br>4. Force-close aplikasi di HP lalu buka kembali. | - Error login tampil dalam Bahasa Indonesia yang jelas.<br>- Tombol kembali di Forgot Password tidak error meski dibuka langsung (fallback ke login).<br>- Setelah aplikasi ditutup paksa & dibuka lagi, akun **tetap login**. | `[ ] PASS` `[ ] FAIL` `[ ] BLOCKED` |
| **A1-03** | **Isolasi Jadwal & Multi-Sesi Beranda** | 1. Pastikan Auditor 2 sudah membuat sesi **Kelas A** dan sesi **Kelas B**.<br>2. Lihat tab `Beranda` ([student/index.tsx](../app/student/index.tsx)) pada akun **Praktikan Kelas A**.<br>3. Jika ada `> 1` sesi aktif (`attendanceOpen: true`), klik **`Masukkan Kode Presensi 6 Digit`**. | - Hanya sesi **Kelas A** yang muncul (sesi **Kelas B** tidak bocor sama sekali, termasuk angka badge header `X Aktif`).<br>- Sebelum Asprak membuka presensi (`attendanceOpen: false`), tombol Hero berstatus **`MENUNGGU ASPRAK BUKA QR`** (nonaktif).<br>- Saat `> 1` sesi aktif, layar `Presensi` ([student/attendance.tsx](../app/student/attendance.tsx)) tidak terkunci paksa ke 1 sesi; jika terkunci (`SESI DIPILIH`), tombol **`Gunakan Sesi Lain`** melepas kunci sesi. | `[ ] PASS` `[ ] FAIL` `[ ] BLOCKED` |
| **A1-04** | **Presensi Scan QR & Geofencing GPS** | 1. *(Negative - Luar Radius)* Berdiri di luar radius lab, pindai QR dari layar Auditor 2.<br>2. *(Positive - Dalam Radius)* Masuk ke radius lab, tekan **`SCAN QR PRESENSI`**, pindai QR lalu konfirmasi hadir. | - Di luar radius, muncul kartu status geofence beserta jarak & aksi retry (presensi ditolak server).<br>- Di dalam radius, lembar konfirmasi tampil lengkap dan setelah submit muncul hasil **`ON_TIME`**.<br>- Pindai QR yang sama untuk ke-2 kalinya ditolak (anti-duplikasi). | `[ ] PASS` `[ ] FAIL` `[ ] BLOCKED` |
| **A1-05** | **Presensi Kode 6 Digit & Skenario Terlambat (`LATE`)** | 1. Minta Auditor 2 membuka sesi dengan `gracePeriodMinutes` singkat (mis. 1 menit) lalu tunggu lewat batas grace period.<br>2. Tekan **`Masukkan Kode Presensi 6 Digit`**, masukkan kode dari Auditor 2, verifikasi & konfirmasi.<br>3. Buka tab **`Riwayat`** ([history.tsx](../app/student/history.tsx)) & cek kartu hasil. | - Status tercatat **`Terlambat` (`LATE`)**.<br>- Kartu pada tab `Riwayat` menampilkan baris **`Keterlambatan: X menit`**.<br>- Badge merah di tab **`Denda`** bertambah otomatis (`+1`). | `[ ] PASS` `[ ] FAIL` `[ ] BLOCKED` |
| **A1-06** | **Perizinan, Klasifikasi AI & Lampiran Lintas Perangkat** | 1. Buka tab **`Perizinan`** ([leave.tsx](../app/student/leave.tsx)), pastikan sesi `CLOSED` tidak ada di pilihan sesi.<br>2. Ketik alasan mis. *"Saya sedang demam dan sakit perut sejak semalam"* -> cek preview kategori AI.<br>3. Lampirkan foto/PDF surat dokter & kirim izin.<br>4. Setelah izin `APPROVED` oleh Auditor 2, cek tab `Riwayat` & `Denda`. | - Kategori AI terdeteksi akurat (`Sakit / Kesehatan`).<br>- Lampiran berhasil diunggah (Firebase Storage atau fallback `local-leave` backend) dan **dapat dibuka** Auditor 2 dari perangkat berbeda.<br>- Izin `APPROVED` membuat status di `Riwayat` tampil **`EXCUSED`** (meski praktikan tidak scan QR) dan denda `UNPAID` menjadi `WAIVED`. | `[ ] PASS` `[ ] FAIL` `[ ] BLOCKED` |
| **A1-07** | **Peta Lab Interaktif (Mobile & Web)** | 1. Buka tab **`Peta Lab`** di HP dan di Browser Web.<br>2. Izinkan akses GPS, uji pencarian nama lab/kode matkul, uji seluruh chip filter, klik marker pin bertumpuk, lalu klik **`Reset`**. | - Seluruh marker valid tampil (pin bertumpuk menyebar rapi & bisa dipilih satu per satu).<br>- Di Web, GPS browser aktif & titik lokasi pengguna tampil; warna titik legend **"Dipilih"** sesuai marker aktif.<br>- List lab bawah bisa di-scroll dan selalu sinkron dengan pin peta. | `[ ] PASS` `[ ] FAIL` `[ ] BLOCKED` |
| **A1-08** | **Pembayaran Denda Midtrans Snap & Recovery `PENDING`** | 1. Buka tab **`Denda`** ([payments.tsx](../app/student/payments.tsx)) -> klik **`Bayar Sekarang`** pada tagihan `UNPAID` -> tutup modal Snap sebelum bayar agar status menjadi **`PENDING`**.<br>2. Cek kembali kartu tagihan di tab `Denda`.<br>3. Klik **`Lanjutkan Bayar`**, selesaikan pembayaran di Midtrans Sandbox Simulator, lalu tekan **`Cek Status`** jika perlu. | - Invoice `PENDING` **tetap menampilkan tombol `Lanjutkan Bayar`** dan **`Cek Status`**.<br>- Menekan `Cek Status` berulang cepat tidak memicu duplikasi request.<br>- Setelah bayar sukses, status berubah **`PAID`**, counter **"Transaksi lunas"** hanya menghitung transaksi `success`, dan push notifikasi lunas diterima. | `[ ] PASS` `[ ] FAIL` `[ ] BLOCKED` |
| **A1-09** | **Profil, Toast Safe Area & Switch Akun** | 1. Klik avatar profil di header -> ubah nama tampilan -> Simpan.<br>2. Logout lalu login ke **Praktikan Kelas B** di perangkat yang sama.<br>3. Buka modal Notifikasi & amati posisi `FeedbackToast`. | - Perubahan nama berhasil; modal tetap terbuka bila simpan gagal.<br>- Toast feedback bawah **tidak tertindih bottom tab bar**.<br>- Saat ganti ke Praktikan B, daftar denda & status-baca notifikasi terisolasi per UID (bersih dari data Praktikan A). | `[ ] PASS` `[ ] FAIL` `[ ] BLOCKED` |

---

### Auditor 2 — Asprak (Operasional Sesi, Gerbang QR & Review Izin)

**Fokus:** Pembatasan scope Asprak, manajemen sesi penugasan ([AssistantView.tsx](../src/screens/AssistantView.tsx)), gerbang QR & Kode 6 Digit ([AssistantQrSessionView.tsx](../src/features/attendance/components/AssistantQrSessionView.tsx)), rekap real-time, dan review perizinan.

| Kode | Fitur / Operasi | Langkah Pengecekan Manual | Kriteria **PASS** | Status |
|---|---|---|---|---|
| **A2-01** | **Pembatasan Tampilan & Scope Asprak** | 1. Login sebagai akun **Asprak** yang hanya ditugaskan ke Lab/Kelas **A**.<br>2. Periksa daftar tab & tombol aksi cepat di tab `Praktikum`.<br>3. Klik avatar profil di header. | - Asprak **tidak melihat** tab `Dashboard` maupun tombol `Kelola Kelas`, `Kelola Lab`, dan `Bulk Insert CSV`.<br>- `ProfileModal` menampilkan peran **`Asisten Praktikum (Asprak)`** beserta kelas/lab tugasnya (bukan `'Semua Kelas'`).<br>- Header & daftar sesi hanya menampilkan sesi kelas/lab tugasnya. | `[ ] PASS` `[ ] FAIL` `[ ] BLOCKED` |
| **A2-02** | **Tambah Sesi, Non-Custom Course & Cek Bentrok** | 1. Klik **`Tambah Sesi`** di tab `Praktikum`.<br>2. Periksa dropdown mata praktikum & pilihan kelas/lab.<br>3. Coba buat sesi yang **bertabrakan jam** di lab sama atau di kelas/grup sama, lalu buat sesi normal yang valid. | - Tidak ada opsi **`+ Input Mata Praktikum Baru (Manual)`** (khusus Aslab).<br>- Pilihan kelas & lab terbatas ke scope tugas Asprak.<br>- Sistem memperingatkan **bentrok ruangan maupun bentrok kelas/grup (`groupConflicts`)** saat jam bertabrakan, dan berhasil menyimpan bila tidak bentrok. | `[ ] PASS` `[ ] FAIL` `[ ] BLOCKED` |
| **A2-03** | **Gerbang Dua Tahap (`Buka Sesi` -> `Buka Presensi`)** | 1. Pada sesi `PENDING`, klik **`Buka Sesi`** -> konfirmasi.<br>2. Cek ke Auditor 1 apakah QR sudah terbuka.<br>3. Klik **`Buka Presensi`** pada kartu sesi -> tekan **`Buka Presensi (Terbitkan QR & Kode)`**. | - Setelah `Buka Sesi`, status menjadi `ACTIVE` tetapi QR/kode masih terkunci bagi praktikan.<br>- Setelah `Buka Presensi (Terbitkan QR & Kode)`, QR dinamis berotasi otomatis dan **Kode 6 Digit** muncul lengkap dengan tombol **`Salin Kode`** & **`Regenerate`**. | `[ ] PASS` `[ ] FAIL` `[ ] BLOCKED` |
| **A2-04** | **Rotasi QR, `Kunci / Tutup Presensi`, & Monitor Real-Time** | 1. Tunggu 1x rotasi QR atau klik **`Refresh QR Sekarang`**, minta Auditor 1 scan QR baru & input Kode 6 Digit.<br>2. Amati `CHECK-IN TERBARU` & `BELUM HADIR`.<br>3. Klik **`Kunci / Tutup Presensi`**, minta Auditor 1 coba scan -> buka kembali -> terakhir klik **`Tutup Sesi`** (uji juga di **Web Browser**). | - Daftar `CHECK-IN TERBARU` membedakan **`QR Scan`** vs **`Kode 6 Digit`**.<br>- KPI `Tepat Waktu`, `Terlambat`, `Izin`, `Belum Hadir` update real-time tanpa double-count `EXCUSED`.<br>- Saat presensi dikunci, Auditor 1 langsung ditolak; saat dibuka lagi, berjalan normal.<br>- Konfirmasi `Hapus` / `Tutup` bekerja di Mobile & **Web Browser**. | `[ ] PASS` `[ ] FAIL` `[ ] BLOCKED` |
| **A2-05** | **Review Perizinan & Lampiran Lintas Perangkat** | 1. Buka tab **`Perizinan`** di akun Asprak.<br>2. Pastikan pengajuan izin **Praktikan Kelas B** tidak tampil.<br>3. Buka izin **Praktikan Kelas A** dari Auditor 1, klik **lihat lampiran**.<br>4. Klik **`Setujui`** (atau `Tolak`) dengan catatan, lalu buka kembali kartu izin tersebut setelah final. | - Izin **Kelas B tidak muncul** di akun Asprak.<br>- Lampiran dari perangkat Auditor 1 **terbuka utuh**.<br>- Setelah disetujui/ditolak, modal detail menjadi **read-only** (hanya status, catatan reviewer, dan tombol `Tutup`). | `[ ] PASS` `[ ] FAIL` `[ ] BLOCKED` |

---

### Auditor 3 — Aslab, Backend Engine, Security Rules & Edge-Case Ops

**Fokus:** Dashboard Aslab, `Kelola Kelas`, `Kelola Lab`, `Bulk Insert CSV`, sinkronisasi pemindahan lab, engine backend (`lateDetectionEngine`, `paymentServer`, `notificationLogic`), serta security & API negative tests.

| Kode | Fitur / Operasi | Langkah Pengecekan Manual | Kriteria **PASS** | Status |
|---|---|---|---|---|
| **A3-01** | **Dashboard Keberlangsungan Lab Aslab** | 1. Login akun **Aslab** -> buka tab **`Dashboard`**.<br>2. Ubah filter periode (**Harian / Mingguan / Bulanan**) setelah Auditor 1 terlambat & melunasi denda.<br>3. Cocokkan angka dengan dokumen Firestore. | - Jumlah lab aktif, kehadiran (`Tepat Waktu`, `Terlambat`, `Izin`), serta rekap **`PAID` / `UNPAID` / `WAIVED`** dan jumlah transaksi sukses cocok 100%. | `[ ] PASS` `[ ] FAIL` `[ ] BLOCKED` |
| **A3-02** | **Manajemen Kelas & Custom Course** | 1. Di tab `Praktikum`, buka **`Kelola Kelas`** -> buat kelas baru (`IF-26-A`), edit kelas, assign praktikan, & uji hapus kelas dummy di **Web Browser**.<br>2. Buka **`Tambah Sesi`** & cek opsi **`+ Input Mata Praktikum Baru (Manual)`**. | - CRUD kelas berhasil dan field `className` **serta** `classCode` mahasiswa ikut sinkron.<br>- Hapus kelas di Web berjalan lewat `window.confirm`.<br>- Opsi custom course aktif untuk Aslab. | `[ ] PASS` `[ ] FAIL` `[ ] BLOCKED` |
| **A3-03** | **Manajemen Lab, Validasi Koordinat & Pindah Lab** | 1. Buka **`Kelola Lab`** -> uji simpan koordinat `0, 0` atau kosongkan `gracePeriodMinutes`, lalu isi data lab valid (koordinat gedung lab, radius `100m`, grace `10m`, denda custom atau kosong).<br>2. Tugaskan **Auditor 2 (Asprak)** dan **Auditor 1 (Praktikan A)** ke Lab 1.<br>3. **Pindahkan** Praktikan A dari Lab 1 ke Lab 2.<br>4. Cek daftar **`BELUM HADIR`** pada sesi Lab 1 vs Lab 2 bersama Auditor 2. | - Koordinat `(0,0)` & `gracePeriodMinutes` kosong ditolak validasi; menghapus `fineAmount` tidak error.<br>- Saat Praktikan A dipindah antar-lab, `users/{uid}.assignedLabIds` ikut diperbarui dan daftar `BELUM HADIR` di QR session mengikuti `studentIds` lab terbaru.<br>- Aslab lain tetap diizinkan mengedit lab. | `[ ] PASS` `[ ] FAIL` `[ ] BLOCKED` |
| **A3-04** | **Bulk Insert CSV (3 Template + Validasi Error)** | 1. Klik **`Bulk Insert CSV`** -> ambil ke-3 template (`Laboratorium`, `Praktikan`, `Asprak`).<br>2. Upload CSV campuran (1 baris valid, 1 baris `lat: 95` / role salah, 1 duplikat).<br>3. Perbaiki/Edit atau Deny baris error di daftar review, lalu simpan baris valid. | - Hanya menerima `.csv` *(catat bahwa `.xlsx` memang belum didukung — `GAP-02`)*.<br>- Baris error ditandai spesifik sebelum disimpan; pesan sukses tampil dengan banner **hijau**. | `[ ] PASS` `[ ] FAIL` `[ ] BLOCKED` |
| **A3-05** | **Backend Payment, Anti-Race & Stale `orderId`** | 1. Pantau log `local-notification-backend` saat Auditor 1 transaksi Snap, `Lanjutkan Bayar`, hingga webhook Midtrans Sandbox (`POST /api/payments/midtrans-webhook`).<br>2. *(Negative)* Kirim webhook ber-`signature_key` palsu.<br>3. *(Negative)* Panggil `/api/payments/create-transaction` untuk invoice yang sudah `PAID`.<br>4. *(Edge Case)* Jika ada `ORD-1` dan `ORD-2`, simulasikan `settlement` datang pada `ORD-1`. | - Webhook palsu ditolak **`403 FORBIDDEN`**.<br>- Invoice `PAID` ditolak **`409 CONFLICT`** (`db.runTransaction`).<br>- `settlement` pada `ORD-1` lama tetap melunaskan `fineInvoices` ke **`PAID`**.<br>- Push notif pembayaran sukses terkirim tepat **1 kali**. | `[ ] PASS` `[ ] FAIL` `[ ] BLOCKED` |
| **A3-06** | **Push Notification Deep-Link & Listener Leak Check** | 1. Minta Auditor 1 membiarkan app di background/killed state.<br>2. Buat/ubah/buka sesi atau review izin, serta simulasikan putus koneksi sebentar pada `local-notification-backend` untuk memicu reconnect `onSnapshot`.<br>3. Minta Auditor 1 mengetuk notifikasi di tray HP. | - Ketuk notif `SESSION_OPENED` saat `attendanceOpen: true` membawa ke sesi target (saat `attendanceOpen: false` tidak langsung melempar ke kamera scanner).<br>- Tidak terjadi notifikasi ganda pasca reconnect listener `onSnapshot`. | `[ ] PASS` `[ ] FAIL` `[ ] BLOCKED` |
| **A3-07** | **Security Rules Probe & Backend AI Check** | 1. *(Rules Probe)* Dengan token Praktikan/Asprak biasa, coba tulis langsung `users/{uid}` untuk ubah `role`, `assignedClasses`, `assignedLabIds`, atau `className`; tulis langsung ke `attendance` / `fineInvoices`; baca `notificationDispatches`.<br>2. *(Backend AI)* Uji pengajuan izin saat [backend-ai/server.js](../backend-ai/server.js) aktif maupun dimatikan. | - Seluruh percobaan manipulasi `users`, `attendance`, `fineInvoices`, dan baca `notificationDispatches` oleh non-asisten **ditolak (`PERMISSION_DENIED`)**.<br>- Saat `backend-ai` mati (>4,5 detik), klasifikasi izin tetap sukses via fallback offline *(catat `backend-ai/server.js` belum memverifikasi token di sisi server bila dibuka ke publik)*. | `[ ] PASS` `[ ] FAIL` `[ ] BLOCKED` |

---

## 3. Log Rekap Hasil Audit Manual Tim

Salin atau isi tabel di bawah saat pelaksanaan UAT bersama:

| Kode Uji | Auditor | Perangkat / OS / Browser | Hasil (`PASS` / `FAIL` / `BLOCKED`) | Bukti / Catatan (Screenshot / Log / Waktu WIB) |
|---|---|---|---|---|
| `A1-01` .. `A1-09` | Auditor 1 | Android / iOS / Web | | |
| `A2-01` .. `A2-05` | Auditor 2 | Android / Web | | |
| `A3-01` .. `A3-07` | Auditor 3 | Web + Node Terminal + Console | | |

### Keputusan Lulus UAT Manual
- **Lulus Penuh:** Seluruh 21 skenario (`A1-01..09`, `A2-01..05`, `A3-01..07`) berstatus **`PASS`** tanpa kebocoran data lintas kelas/lab, tanpa kegagalan transaksi/webhook, dan tanpa `PERMISSION_DENIED` pada alur normal.
- Bila ada item **`FAIL`**, wajib catat **Kode Uji, Akun Penguji, Langkah Reproduksi, dan Log Error** untuk perbaikan cepat sebelum rilis produksi.
