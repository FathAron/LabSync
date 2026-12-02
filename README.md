# LabSync — Sistem Manajemen & Presensi Praktikum Laboratorium

Aplikasi mobile dan web berbasis **React Native (Expo SDK 58 / Expo Router)** dengan backend **Node.js + Firebase Admin SDK + Firestore**, mencakup manajemen jadwal & laboratorium, **Presensi QR Code Dinamis & Kode Manual 6 Digit + GPS Geofencing** dengan kontrol buka/kunci presensi oleh Asprak, perizinan praktikan dengan **klasifikasi kategori AI domain Indonesia offline** + fallback upload lampiran ke backend, **Push Notification**, peta laboratorium interaktif (**OpenStreetMap / Leaflet**), serta deteksi keterlambatan & pembayaran denda (**Midtrans Sandbox**).

---

## Fitur Utama

1. **Autentikasi & Multi-Role (`Aslab`, `Asprak`, `Praktikan`)**
   - Isolasi akses per kelas/grup (`A`, `B`, `C`, `IF-xx-xx`) dan aturan keamanan Firestore (`firestore.rules`).
2. **Presensi QR Dinamis + Kode Manual 6 Digit + GPS Geofencing**
   - Asprak membuka sesi (`PENDING -> ACTIVE`, `attendanceOpen: false`), lalu secara eksplisit membuka/mengunci gerbang presensi (**`Buka Presensi`** / **`Kunci / Tutup Presensi`**) -> server menerbitkan QR token kriptografis (rotasi 60 detik + overlap 15 detik) & kode 6 digit (5 menit) serta menampilkan daftar mahasiswa **Belum Hadir**.
   - Praktikan memindai QR (`/student/scanner`) atau memasukkan kode 6 digit (`/student/attendance`) -> backend memvalidasi identitas JWT, kelas, `attendanceOpen === true`, token/kode, anti-duplikasi (`${sessionId}_${uid}`), dan jarak **Haversine GPS** terhadap koordinat & radius laboratorium.
3. **Perizinan, Fallback Lampiran & Klasifikasi AI Offline**
   - Pengajuan izin oleh praktikan diklasifikasikan secara lokal berbasis aturan domain Bahasa Indonesia (`Sakit / Kesehatan`, `Keperluan Keluarga`, `Kegiatan Akademik / Dinas`, `Kendala Transportasi / Teknis`) dengan fallback model `model-edom` / kategori umum sebagai informasi pendukung bagi Asprak/Aslab.
   - Upload dokumen pendukung (PDF/JPG/PNG/WEBP) mencoba Firebase Storage terlebih dahulu dan otomatis fallback ke endpoint `/api/attendance/leave-attachments` di backend lokal bila Storage bucket belum aktif.
4. **Push Notification Real-Time (`Expo Push Service`)**
   - Pengiriman otomatis saat sesi praktikum dibuka (`ACTIVE`), jadwal diperbarui, pengajuan izin disetujui/ditolak, atau tagihan denda baru terbit.
5. **Peta Laboratorium & Manajemen Lab Aslab + Pembayaran Denda**
   - CRUD laboratorium dengan koordinat GPS + radius geofence + pratinjau mini peta, bulk import CSV, rekap denda keterlambatan, dan checkout **Midtrans Sandbox**.

---

## Setup Environment (Wajib 1x Sebelum Demo / Laptop Baru)

### 1. Install Dependensi
```powershell
# Di root project
npm install

# Di folder backend
cd local-notification-backend
npm install
cd ..
```

### 2. Konfigurasi Key Midtrans & Backend (`local-notification-backend/.env`)
1. Generate **Server Key Sandbox** di dashboard Midtrans:
   - https://dashboard.sandbox.midtrans.com/settings/access-keys/credentials/create
2. Salin `local-notification-backend/.env.example` menjadi **`local-notification-backend/.env`** (jangan edit `.env.example` dengan key asli):
   ```env
   MIDTRANS_SERVER_KEY=SB-Mid-server-ISI_KEY_SANDBOX_ANDA
   MIDTRANS_IS_PRODUCTION=false
   PAYMENT_PORT=4000
   DEFAULT_FINE_AMOUNT=10000
   FIREBASE_PROJECT_ID=labsync-b6934
   ```
3. Pastikan file **Service Account JSON** Firebase Admin SDK sudah diletakkan di dalam folder `local-notification-backend/`.

### 3. Konfigurasi Frontend (`.env.local` di root `LabSync`)
Salin `.env.example` menjadi **`.env.local`**, isi seluruh variabel `EXPO_PUBLIC_FIREBASE_*`, lalu pastikan URL backend lokal memakai `localhost`:
```env
EXPO_PUBLIC_PAYMENT_API_URL=http://localhost:4000
```
> Menggunakan `http://localhost:4000` membuat Anda **tidak perlu mengubah IP lagi saat berpindah Wi-Fi**: browser Web tetap memakai `localhost:4000`, sedangkan aplikasi mobile (EAS Development Build / Expo Go) otomatis menulis ulang `localhost` menjadi IP LAN laptop dari Metro.

---

## Panduan Menjalankan Aplikasi untuk Demo (2 Terminal)

Pastikan **laptop dan HP Android terhubung ke jaringan Wi-Fi / hotspot yang sama**, dan jalankan **2 terminal sekaligus**:

### Terminal 1 — Backend (Notifikasi + Presensi QR + Geofencing + Midtrans)
```powershell
cd "local-notification-backend"
npm start
```
Tunggu hingga muncul log berikut (biarkan terminal ini tetap aktif selama demo):
```text
[API SERVER] LAN reachable URL(s): http://<IP_WIFI_LAPTOP>:4000
[API SERVER] Health check: http://localhost:4000/api/attendance/health
[READY] Backend is listening for notification & payment events.
```

### Terminal 2 — Frontend Expo
```powershell
npx expo start -c
```
- Tekan **`w`** jika ingin membuka tampilan Web di browser (`http://localhost:8081`).
- Pada HP Android, buka **LabSync (EAS Development Build)** pada jaringan Wi-Fi yang sama.

---

## Command Tambahan & Troubleshooting Cepat

- **Cek status backend hidup/sehat (buka di browser):**
  `http://localhost:4000/api/attendance/health` -> harus mengembalikan `{"ok":true,"service":"labsync-attendance","status":"UP",...}`.
- **Jika Port 4000 bentrok / nyangkut (`EADDRINUSE`):**
  ```powershell
  Get-NetTCPConnection -LocalPort 4000 -State Listen -ErrorAction SilentlyContinue | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force }
  ```
- **Rebuild APK EAS terbaru (wajib 1x bila native module baru seperti `expo-camera` belum ada di APK HP):**
  ```powershell
  npx eas-cli@latest build --platform android --profile development
  ```
- **Jalankan automated tests & typecheck:**
  ```powershell
  npx tsc --noEmit
  npx expo lint
  npm --prefix local-notification-backend test
  ```

---

## Urutan Checklist Demo End-to-End

1. Pastikan **Terminal 1 (`local-notification-backend`)** sudah status `[READY]` **sebelum** menekan tombol apa pun agar push notification & endpoint QR langsung aktif.
2. **Akun Aslab:** Buka Manajemen Laboratorium → verifikasi titik koordinat GPS (`Latitude`, `Longitude`), pratinjau peta geofence, dan `Radius Presensi` (mis. `50` meter).
3. **Akun Asprak (Web / HP 1):** Login → pilih sesi praktikum (`PENDING`) → klik **`Buka Sesi`** (`ACTIVE`, `attendanceOpen: false`) → klik **`Buka Presensi`** untuk menerbitkan QR Code dinamis, kode manual 6 digit, dan melihat daftar **Belum Hadir**; push notification otomatis dikirim ke kelas target.
4. **Akun Praktikan (HP 2):**
   - Pastikan **GPS** dan izin **Kamera & Lokasi** aktif.
   - Buka notifikasi atau klik **`Catat Presensi (Scan QR)`** / **`Gunakan Kode Presensi 6 Digit`** (tersedia setelah Asprak menekan **`Buka Presensi`**).
   - Di dalam radius lab: tampil banner hijau **`STATUS: LOKASI TERVERIFIKASI`** → klik **`LANJUTKAN PRESENSI`** → status langsung muncul di monitoring Asprak.
   - Di luar radius lab: presensi ditolak dengan tampilan **`Anda Belum Berada di Area Laboratorium`**.
5. **Izin & Pembayaran Denda:**
   - Ajukan izin pada tab **Perizinan** (klasifikasi kategori domain izin offline berjalan otomatis) → Asprak Terima/Tolak → push notification keputusan masuk ke HP praktikan.
   - Presensi melewati grace period menghasilkan tagihan denda `UNPAID` yang dapat dibayar melalui **Midtrans Sandbox** pada tab **Denda**.

---

## Dokumentasi Terkait
- [Laporan Implementasi Geofencing & QR Attendance](docs/ATTENDANCE_GEOFENCING_REPORT.md)
- [Arsitektur Alur QR Attendance](docs/ATTENDANCE_QR_FLOW.md)
- [Penilaian Kesiapan Akhir & Audit QA](docs/LABSYNC_FINAL_READINESS.md)
- [Register Defect & Temuan Audit](docs/LABSYNC_DEFECT_REGISTER.md)
- [Firestore Security Rules](firestore.rules)
