# LabSync — Attendance QR + 6-Digit Code & GPS Geofencing Implementation Report

Branch: `fix/attendance-qr-geofencing`

---

## 1. Root Cause Analysis (Kenapa Presensi di Expo Go Tidak Berjalan Sebelumnya)

1. **Perbedaan Branch & Backend Presensi Tidak Aktif**
   - Branch `main` sebelumnya belum memuat pembaruan alur QR Code & kode 6 digit end-to-end serta backend `/api/attendance/*` (`local-notification-backend`).
2. **URL `localhost` / `127.0.0.1` Tidak Terjangkau dari HP Android Expo Go**
   - Saat aplikasi diuji di HP fisik Android melalui Expo Go, `EXPO_PUBLIC_ATTENDANCE_API_URL` / `EXPO_PUBLIC_PAYMENT_API_URL` yang mengarah ke `http://localhost:4000` atau `http://127.0.0.1:4000` (atau kosong) gagal menghubungi server laptop karena `localhost` pada HP mengarah ke perangkat HP sendiri.
   - Solusi: `src/utils/urlRewrite.ts` + `src/utils/backendUrl.ts` (`resolveBackendBaseUrl`) otomatis mendeteksi host IP LAN Metro dari `expo-constants` (`Constants.expoConfig?.hostUri`) pada perangkat mobile non-web dan menulis ulang `localhost`/`127.0.0.1` ke IP LAN host.
3. **Ketiadaan Validasi Geofencing GPS Otoritatif pada Backend**
   - Sebelumnya `attendanceEngine.js` dan `attendanceServer.js` menerima permintaan `/api/attendance/verify` dan `/api/attendance/submit` tanpa memvalidasi koordinat GPS mahasiswa terhadap koordinat & radius laboratorium.
   - Kini `evaluateLaboratoryGeofence` di backend memvalidasi keberadaan koordinat, menolak fake/mock GPS, memeriksa kesegaran timestamp lokasi (`<= 120 detik`), memeriksa akurasi GPS (`<= 150 meter`), serta menghitung ulang jarak Haversine langsung di server terhadap `laboratories/{id}` (`latitude`, `longitude`, `radiusMeters`).

---

## 2. Arsitektur Geofencing End-to-End (QR Code & Kode Manual 6 Digit)

### 2.1 Backend Authoritative Geofencing (`local-notification-backend/attendanceEngine.js`, `attendanceServer.js`)
- **Berlaku Identik untuk QR Code maupun Kode 6 Digit**: baik endpoint `POST /api/attendance/verify` maupun `POST /api/attendance/submit` menjalankan `evaluateLaboratoryGeofence`.
- **Validasi Lokasi & Anti-Manipulasi**:
  - Client dilarang mengirim nilai jarak/status kelayakan yang dipercaya server — server selalu menghitung jarak dengan `calculateHaversineDistanceMeters(studentLat, studentLng, labLat, labLng)` dan membandingkan `distanceMeters <= lab.radiusMeters`.
  - Menolak koordinat lab yang belum dikonfigurasi (`422 LAB_GEOFENCE_NOT_CONFIGURED`).
  - Menolak lokasi kosong / GPS mati (`422 LOCATION_REQUIRED`), lokasi mock (`403 MOCK_LOCATION_DETECTED`), lokasi usang > 120 detik (`422 LOCATION_STALE`), akurasi buruk > 150 meter (`422 LOW_GPS_ACCURACY`), dan jarak melebihi radius lab (`403 OUTSIDE_GEOFENCE`) tanpa menulis dokumen `attendance`.
  - Presensi berhasil menyimpan metadata audit lokasi pada `attendance/${sessionId}_${studentId}`: `geofenceStatus: 'VALID'`, `distanceMeters`, `allowedRadiusMeters`, `locationAccuracyMeters`, `locationCapturedAt`, `locationValidatedAt`, `studentLatitude`, dan `studentLongitude`.

### 2.2 Pengambilan GPS & Alur Praktikan (`app/student/scanner.tsx`, `app/student/attendance.tsx`, `src/services/locationService.ts`)
- Tombol utama pada kartu sesi (`src/features/student/components/SessionCard.tsx`) berlabel **`Catat Presensi (Scan QR)`** dan disertai opsi **`Gunakan Kode Presensi 6 Digit`**.
- Saat QR dipindai atau kode 6 digit dimasukkan:
  1. `getVerifiedAttendanceLocation()` memeriksa izin lokasi, status GPS perangkat (`hasServicesEnabledAsync`), mengambil posisi `Location.Accuracy.High`, memeriksa `mocked`, umur timestamp, dan akurasi.
  2. Jika valid lokal, aplikasi memanggil `verifyStudentAttendanceChallenge({ ..., location })` ke backend.
  3. **Jika di dalam radius**: `QrAttendanceConfirmSheet` menampilkan status hijau **`STATUS: LOKASI TERVERIFIKASI` (`VALID`)** beserta jarak & radius lab serta tombol utama **`LANJUTKAN PRESENSI`**.
  4. **Saat menekan `LANJUTKAN PRESENSI`**: aplikasi mengambil ulang GPS terbaru agar perpindahan ke luar area antara tahap verifikasi dan konfirmasi tetap ditolak server.
  5. **Jika gagal/ditolak**: `GeofenceStatusCard` menampilkan kartu penolakan spesifik untuk:
     - `OUTSIDE_GEOFENCE` (*Anda Belum Berada di Area Laboratorium* — jarak saat ini, radius maksimum, status `DI LUAR AREA`, `COBA LAGI`, `KEMBALI`),
     - `LOW_ACCURACY` (*Lokasi Belum Cukup Akurat*),
     - `GPS_DISABLED` (*GPS Perangkat Belum Aktif* + tombol `Buka Pengaturan`),
     - `PERMISSION_DENIED` (*Izin Akses Lokasi Diperlukan* + `Buka Pengaturan`),
     - `MOCK_LOCATION` & `LAB_NOT_CONFIGURED`.
  6. Setelah presensi berhasil, `AttendanceResultView` menampilkan ringkasan `Validasi Lokasi GPS` (`Dalam radius lab • X m (maks. Y m)`).

### 2.3 Dashboard Monitoring Asprak & Pengaturan Lab Aslab
- **Asprak (`src/features/attendance/components/AssistantQrSessionView.tsx`)**:
  - Ketika membuka sesi `PENDING`, Challenge API langsung mengaktifkan sesi menjadi `ACTIVE` dan menerbitkan QR dinamis + kode 6 digit.
  - Halaman menampilkan mata kuliah, lab, kelas, pertemuan/modul, waktu, status sesi, QR Code SVG + countdown refresh, kode manual 6 digit + countdown + salin + regenerate, KPI `Hadir / Terlambat / Izin / Belum Hadir`, daftar `CHECK-IN TERBARU`, serta daftar eksplisit mahasiswa berstatus **`Belum Hadir`** (`BELUM HADIR`).
- **Aslab (`src/features/assistant/components/LaboratoryManagementModal.tsx` & `LabGeofenceMapPreview.tsx`)**:
  - Form tambah/edit laboratorium dilengkapi tombol **Ambil Koordinat GPS Saat Ini**, input `Latitude`, `Longitude`, `Radius Presensi (meter)`, serta **Pratinjau Mini Peta OSM (`LabGeofenceMapPreview`)** yang langsung menampilkan pin lab dan lingkaran radius geofencing.

---

## 3. Hasil Verifikasi Otomatis

Seluruh pemeriksaan di bawah dijalankan setelah edit kode terakhir:

| Pemeriksaan | Perintah | Hasil |
| --- | --- | --- |
| TypeScript Typecheck | `npx tsc --noEmit` | **PASS** (exit 0, 0 error) |
| ESLint Check | `npx expo lint` | **PASS** (exit 0, 0 error/warning) |
| Backend QR + Geofencing Suite | `npm --prefix local-notification-backend test` | **PASS 30/30** (`0` fail, `0` skipped) — mencakup batas radius, luar radius (`55m > 50m`, `1200m`, `25km`), radius kustom, kode manual di luar area, re-validasi saat submit setelah berpindah lokasi, tolak jarak palsu dari client, GPS usang, akurasi rendah, mock GPS, dan koordinat lab belum diatur |
| Frontend TypeScript Test Suites | `node --test` (5 suite: `sprint4Aslab.test.ts`, `geofenceClient.test.ts`, `qrAttendanceClient.test.ts`, `mapFilterUtils.test.ts`, `sprint1to4Audit.test.ts`) | **PASS 34/34** (`0` fail, `0` skipped) |
| Expo Production Bundle (Android) | `npx expo export --platform android --output-dir .expo-export-geo` | **PASS** (1577 modules, Android HBC bundle terbangun tanpa error) |
| Expo Production Bundle (Web) | `npx expo export --platform web --output-dir .expo-web-geo` | **PASS** (1170 modules, 23 web bundles terbangun tanpa error) |

### Ruang Lingkup yang Belum Diuji Secara Langsung (Memerlukan Perangkat Fisik / Lingkungan Firebase Live)
- **NOT TESTED di workspace ini**: eksekusi runtime langsung di HP Android melalui **Expo Go**, pemindaian kamera fisik QR, pembacaan sensor GPS outdoor/indoor nyata, koneksi jaringan ke backend live dengan `.env` Firebase Admin SDK, serta notifikasi push FCM/Expo real-time (tidak ada perangkat/emulator Android atau `.env` kredensial Firebase di environment agent).

---

## 4. Panduan Menjalankan & Menguji di HP Android Expo Go

1. Pastikan berada di branch `fix/attendance-qr-geofencing` pada repo lokal LabSync dan jalankan backend di terminal terpisah:
   ```bash
   cd local-notification-backend
   # Pastikan local-notification-backend/.env berisi FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, FIREBASE_PRIVATE_KEY
   npm install
   npm start
   ```
2. Pastikan laptop & HP Android terhubung ke jaringan Wi-Fi / hotspot LAN yang sama.
3. Pada file `.env` root project:
   - Biarkan `EXPO_PUBLIC_ATTENDANCE_API_URL=http://localhost:4000` (atau isi langsung `http://<IP_LAN_LAPTOP>:4000`). Dengan `resolveBackendBaseUrl`, `localhost` otomatis diubah ke IP LAN Metro laptop saat dibuka lewat Expo Go Android.
4. Jalankan Expo dev server di root project:
   ```bash
   npx expo start -c
   ```
5. Skenario uji fisik yang direkomendasikan di HP Android:
   - **Aslab**: buka Manajemen Laboratorium -> isi/ambil koordinat GPS lab & set radius (mis. `50` m) -> pastikan pratinjau pin + lingkaran geofence muncul.
   - **Asprak**: login -> pilih jadwal praktikum -> klik sesi -> tekan tombol mulai sesi -> pastikan status `ACTIVE`, QR & kode 6 digit tampil, dan daftar `BELUM HADIR` muncul.
   - **Mahasiswa (di luar radius)**: scan QR atau masukkan kode 6 digit -> verifikasi muncul layar merah `Anda Belum Berada di Area Laboratorium` + jarak aktual vs radius maks dan data presensi **tidak masuk** ke Firestore.
   - **Mahasiswa (di dalam radius)**: ulangi saat berada di area lab -> verifikasi muncul banner hijau `STATUS: LOKASI TERVERIFIKASI` + tombol `LANJUTKAN PRESENSI` -> konfirmasi dan cek status tercatat + muncul di rekap Asprak.
