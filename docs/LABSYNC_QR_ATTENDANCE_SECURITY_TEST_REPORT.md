# LabSync — Comprehensive QR Attendance Testing & Security Audit Report

Tanggal Audit: 2 Desember 2026  
Cakupan Branch: `fix/attendance-qr-geofencing` -> `main` (`local-notification-backend`, `src/`, `app/`)

---

## 1. Root Cause Analysis (Penyebab Error `http://192.168.18.5:4000` Timeout & UI QR Kosong)

Berdasarkan inspeksi langsung terhadap screenshot, `.env.local`, status port Windows, interface jaringan laptop, dan implementasi client-backend, ditemukan **5 akar masalah nyata**:

1. **Server Backend Presensi Port `4000` Tidak Sedang Berjalan**
   - Pemeriksaan `Get-NetTCPConnection -LocalPort 4000` pada laptop pengembang menunjukkan port `4000` kosong (tidak ada proses Node backend yang aktif saat error terjadi).
   - Aturan Firewall Windows `Node.js JavaScript Runtime` (Inbound `Allow`, Profile `Public`, `Enabled: True`) terkonfirmasi sudah mengizinkan trafik, sehingga blocker utama bukan firewall.
2. **Alamat IP Privat LAN pada `.env.local` Sudah Kedaluwarsa (Stale IP)**
   - `.env.local` menyimpan `EXPO_PUBLIC_PAYMENT_API_URL=http://192.168.18.5:4000`, sedangkan IP Wi-Fi laptop telah berganti menjadi **`10.137.137.213`**.
   - Mengirim paket TCP ke IP privat lama pada subnet lain (`192.168.18.5`) menyebabkan paket SYN drop diam-diam hingga `AbortController` client timeout setelah 12 detik (*"Koneksi ke server presensi terlalu lama"*).
3. **URL Resolver Tidak Menangani Stale LAN IP maupun Host Browser Web**
   - Halaman Asprak pada screenshot dibuka di Chrome (`http://localhost:8081`), namun `rewriteLocalhostUrl` sebelumnya mengabaikan rewrite saat `Platform.OS === 'web'` dan hanya menulis ulang `localhost`/`127.0.0.1`, bukan IP LAN lama (`192.168.18.5`).
4. **Ketiadaan Health Endpoint `/api/attendance/health`, Host Bind `0.0.0.0`, & Mekanisme Retry/Fallback**
   - `index.js` memanggil `listen(port)` tanpa bind eksplisit `0.0.0.0` dan tidak mencetak IP LAN aktif pada log startup.
   - `attendanceServer.js` belum memiliki endpoint ringan `GET /api/attendance/health`, serta `attendanceQrService.ts` belum melakukan retry saat timeout transien atau fallback ke host lokal.
5. **UI State Saat QR Belum Diterbitkan (`AssistantQrSessionView.tsx`)**
   - Sebelumnya ketika backend gagal merespons (`!challenge && errorMsg`), card `SCAN QR CODE PRESENSI` (tombol `Refresh QR Sekarang`) dan `KODE PRESENSI MANUAL` tetap dirender kosong di bawah banner error. Sesuai aturan reliabilitas, jika QR dan kode manual belum diterbitkan, kedua card aktif tersebut wajib disembunyikan dan diganti status tidak tersedia yang jelas.

---

## 2. Perbaikan yang Diimplementasikan

- **`local-notification-backend/index.js`**: Bind eksplisit ke `HOST || '0.0.0.0'`, mencetak seluruh URL LAN IPv4 aktif pada konsol startup, dan menambahkan peringatan keamanan bila `NODE_ENV=production` tanpa pembatasan CORS.
- **`local-notification-backend/attendanceServer.js`**: Menambahkan `GET /api/attendance/health`, dukungan `CORS_ALLOWED_ORIGIN` (default `*` untuk dev lokal), dan pengabaian header `X-Forwarded-For` kecuali `TRUST_PROXY=true`.
- **`local-notification-backend/attendanceEngine.js`**: Memperketat rate limiting berdasarkan akun (`uid:<uid>`) maupun kombinasi `${uid}:${clientIp}` serta memperluas brute-force limiting ke percobaan token QR tidak valid (`INVALID_QR_TOKEN` / format invalid).
- **`src/utils/urlRewrite.ts` & `src/utils/backendUrl.ts`**: Mendeteksi IP privat RFC1918 lama (`192.168.x.x`, `10.x.x.x`, `172.16-31.x.x`) dan otomatis menuliskannya ulang ke Metro `hostUri` aktif pada mobile atau `window.location.hostname` pada Web (`localhost`), serta menyediakan `buildBackendUrlCandidates`.
- **`src/services/attendanceQrService.ts`**: Menambahkan `checkAttendanceServerHealth()`, fallback kandidat URL, dan 1x retry otomatis pada kegagalan jaringan transien.
- **`src/features/attendance/components/AssistantQrSessionView.tsx`**, **`app/student/attendance.tsx`**, & **`app/student/scanner.tsx`**: Menyembunyikan card QR/kode manual jika challenge gagal terbit dan menampilkan status jelas *"Presensi sementara tidak tersedia. Silakan hubungi Asprak."* pada sisi praktikan saat `NETWORK_ERROR`.

---

## 3. Matriks Hasil Pengujian (A–I)

| Test ID | Test Scenario | Expected Result | Actual Result | Status | Evidence |
|---|---|---|---|---|---|
| A.1 | Server aktif & menerima request health + HTTP LAN bind | `200 OK` pada `127.0.0.1` & IP LAN `10.137.137.213` | `LOOPBACK` & `LAN_WIFI` merespons `{ ok: true, status: 'UP' }` | PASS | Probe live `node -e` bind `0.0.0.0` + `attendanceQr.test.js` |
| A.2 | Server presensi tidak aktif | Request gagal terkontrol, tanpa crash/record | `assert.rejects` ECONNREFUSED; UI tampilkan unavailable state | PASS | `attendanceQr.test.js` L1069 + `AssistantQrSessionView.tsx` |
| A.3 | IP server berubah dari `.env.local` lama (`192.168.18.5` -> `10.137.137.213` / Web `localhost`) | Resolver menulis ulang stale private IP ke host aktif | Rewritten ke `10.137.137.213:4000` (mobile) & `localhost:4000` (Web) | PASS | `geofenceClient.test.ts` + `urlRewrite.ts` |
| A.4–A.5 | Port 4000 unreachable & pemeriksaan firewall Windows | Cek status port & aturan firewall inbound Node | Firewall Node Public Allow = True; port 4000 sebelumnya mati | PASS | `Get-NetTCPConnection` & `Get-NetFirewallRule` |
| A.6–A.7 | Uji koneksi fisik lintas HP-laptop (Wi-Fi sama vs jaringan berbeda) | HP satu Wi-Fi terhubung, jaringan berbeda ditolak | Belum diuji pada 2 perangkat fisik eksternal | NOT TESTED | Membutuhkan HP fisik + router LAN nyata |
| A.8–A.10 | Timeout, retry otomatis & kegagalan di tengah pembuatan QR | Timeout bounded (6.5s) + retry 1x + candidate fallback | Diimplementasikan pada `callAttendanceApi`; simulasi timeout fisik belum diuji | PASS / NOT TESTED | `attendanceQrService.ts` + mock test |
| A.11–A.12 | Backend restart saat sesi `ACTIVE` lalu hidup kembali | State sesi & challenge bertahan di Firestore, token lama expired ditolak, refresh baru berhasil | `410 TOKEN_EXPIRED` untuk token prarestart lama, refresh baru & submit `200 OK` | PASS | `attendanceQr.test.js` ("server restart recovery") |
| B.1–B.14 | Pembuatan QR Asprak, rotasi 60s + overlap 15s, multi-mahasiswa, idempotency, sesi CLOSED, tanpa duplicate session | QR hanya untuk sesi terbuka, terikat `sessionId`, menolak sesi lain/expired/CLOSED | Seluruh 14 kasus alur & batas waktu QR lulus di test suite | PASS | `attendanceQr.test.js` (tests 1–5, 8, 10) |
| C.1–C.12 | Kode 6 digit, salin aman, regenerate, expire 5 menit, salah/CLOSED/brute force, otorisasi | Backend validation identik dengan QR & rate-limit 5 percobaan salah -> `429` | Lulus seluruh validasi + brute-force block 429; tombol salin UI diverifikasi statis | PASS | `attendanceQr.test.js` + `safeExpoModules.ts` |
| D.1–D.13 | Alur student verify -> confirm -> submit, role guard, non-kelas, belum login, duplikasi | Identitas dari JWT `uid`, histori & monitoring Asprak terbarui atomik | Ditolak `401/403/409/410` sesuai kasus; data tersimpan dengan `verifiedByServer: true` | PASS | `attendanceQr.test.js` + `qrAttendanceClient.test.ts` |
| E.1–E.12 | Geofencing Haversine server-side (dalam radius, batas 49.5m, luar 55m/1.2km/25km, GPS mati/denied/stale/low-accuracy/mock/kosong, pindah lokasi sebelum submit) | Server hitung ulang Haversine, tolak luar radius `403 OUTSIDE_GEOFENCE`, tolak jarak palsu client | Seluruh 12 kasus logika geofencing lulus; sensor GPS HP nyata belum diuji | PASS (Logic) / NOT TESTED (Hardware) | `attendanceQr.test.js` + `geofenceClient.test.ts` |
| F.1–F.14 | Security Audit (QR zero PII, 192-bit token, timingSafeEqual, replay/forgery, XFF spoofing, QR rate-limit, token logs, HTTP check) | Forgery `studentId`/`timestamp`/`ON_TIME`/`distanceMeters` diabaikan; XFF spoofing tidak tembus rate limit | Dikonfirmasi aman di kode & test; HTTP lokal dicatat sebagai risiko jika dipakai produksi | PASS | `attendanceQr.test.js` L909–L1109 + audit kode |
| G | Network & API Security (`http://192.168.18.5:4000`) | HTTP LAN hanya untuk dev lokal; produksi wajib HTTPS/TLS & CORS terbatas | Dikonfirmasi HTTP lokal tidak aman di jaringan publik/produksi | PASS (Audit) | `attendanceServer.js`, `index.js`, `.env.local` |
| H.1–H.8 | Session state & tampilan unavailable saat backend mati | QR/kode tidak ditampilkan aktif jika challenge gagal terbit; student melihat *"Presensi sementara tidak tersedia. Silakan hubungi Asprak."* | Card QR & kode manual disembunyikan saat `!challenge && !loading`; pesan error tampil | PASS | `AssistantQrSessionView.tsx`, `attendance.tsx`, `scanner.tsx` |
| I | Two-device E2E simulation (Device 1 Asprak + Device 2 Student) | Student submit -> langsung terlihat di endpoint monitoring Asprak tanpa duplikasi | Disimulasikan via 2 JWT berbeda ke live HTTP server lokal; HP fisik belum diuji | PASS (Simulated) / NOT TESTED (Physical) | `attendanceQr.test.js` L1095–L1109 |

---

## 4. Jawaban Eksplisit Pertanyaan Keamanan (Bagian J)

1. **Apakah sistem QR Attendance saat ini aman digunakan?**
   - **Untuk pengembangan lokal & jaringan kampus terkontrol: Aman secara logika otorisasi dan integritas data.** Namun **untuk rilis produksi publik: BELUM aman** selama masih berjalan lewat **`http://` polos (tanpa HTTPS/TLS)** dan `CORS *`. Bukti: [attendanceServer.js](file:///D:/Kuliah/Semester%205/Praktikum%20PPK/Prak%206/LabSync/local-notification-backend/attendanceServer.js) memvalidasi Firebase ID Token di setiap request kecuali `/health`, dan `firestore.rules` memblokir tulis langsung ke `attendance` dan `attendanceChallenges`.
2. **Apakah mahasiswa bisa memanipulasi request dari aplikasi?**
   - Request langsung memang bisa dikirim lewat tool HTTP (curl/Postman) selama mahasiswa punya Firebase ID Token miliknya, **tetapi manipulasi payload ditolak/diabaikan server**: `uid` diambil eksklusif dari `auth.verifyIdToken()`, status `ON_TIME/LATE` dan `timestamp` dihitung dari `nowMs` server, dan jarak dihitung ulang via Haversine di server (`attendanceEngine.js` L1352–L1401). Terbukti lulus di test payload forgery (`attendanceQr.test.js` L1073–L1093).
3. **Apakah QR dapat disebarkan ke mahasiswa lain di luar laboratorium?**
   - Foto/forward QR tetap bisa dibaca, **namun presensi dari luar area laboratorium ditolak oleh backend (`403 OUTSIDE_GEOFENCE`)** karena endpoint `/verify` dan `/submit` mewajibkan koordinat GPS segar (`<= 120s`, akurasi `<= 150m`, `mocked !== true`) dalam `radiusMeters` lab (`attendanceEngine.js` L883–L960 & `evaluateLaboratoryGeofence`).
4. **Apakah kode manual bisa ditebak?**
   - Kemungkinan menebak dalam 1 sesi sangat kecil: kode 6 digit (`100000–999999`) digenerate dengan CSPRNG `crypto.randomInt`, kedaluwarsa tiap 5 menit, dan dilindungi `rateLimiter` (`MAX_INVALID_ATTEMPTS = 5` per 2 menit per `uid` dan IP -> `429 RATE_LIMITED`) yang juga kebal terhadap pemalsuan header `X-Forwarded-For` (`attendanceEngine.js` L668–L685 & `attendanceQr.test.js` L1010–L1035).
5. **Apakah presensi bisa dilakukan dua kali?**
   - **Tidak.** Dokumen memakai ID deterministik `${sessionId}_${uid}` dan penulisan dibungkus transaksi atomik `db.runTransaction` (`attendanceEngine.js` L1257–L1350). Request kedua mengembalikan `alreadyAttended: true` tanpa membuat record atau denda ganda (lulus di test idempotency).
6. **Apakah lokasi GPS dapat dimanipulasi?**
   - Client memeriksa `coords.mocked` dan backend menolak `location.mocked === true` (`403 MOCK_LOCATION_DETECTED`), `LOCATION_STALE`, `LOW_GPS_ACCURACY`, serta mengabaikan `distanceMeters` kiriman client. **Risiko tersisa (keterbatasan platform):** Fake GPS tingkat root/kernel OS atau emulasi perangkat yang menyembunyikan flag `mocked` dari Android Location API tetap tidak 100% dapat dideteksi hanya dari app level tanpa Play Integrity API + DeviceCheck.
7. **Apakah backend benar-benar memvalidasi seluruh proses?**
   - **Ya.** Role user (`users/{uid}`), status sesi (`ACTIVE`), kepemilikan challenge, kelayakan kelas/lab, token (`timingSafeEqual`), TTL, duplikasi, geofencing, keterlambatan WIB, dan pembuatan `fineInvoices` semuanya dijalankan di backend (`attendanceEngine.js`), bukan di client.
8. **Apakah penggunaan HTTP pada konfigurasi sekarang aman?**
   - **Tidak untuk produksi.** Alamat `http://192.168.18.5:4000` atau `http://10.137.137.213:4000` mengirim `Authorization: Bearer <Firebase JWT>` dan koordinat GPS tanpa enkripsi TLS di Wi-Fi sehingga rentan sniffing/MITM di jaringan bersama. Wajib diganti **HTTPS** untuk deployment produksi.
9. **Apakah server timeout dapat menyebabkan data presensi tidak konsisten?**
   - **Tidak menimbulkan duplikasi maupun record setengah jadi.** Bila timeout terjadi sebelum transaksi server berjalan, tidak ada dokumen `attendance` maupun `fineInvoices` yang ditulis. Bila timeout terjadi tepat setelah transaksi server sukses lalu client mengulang request (retry), ID deterministik `${sessionId}_${uid}` membuat submit kedua bersifat idempoten.
10. **Apa saja risiko yang masih belum ditangani?**
    - **HTTPS/TLS belum aktif** pada backend lokal (produksi wajib deploy di belakang reverse proxy / Cloud Run HTTPS).
    - **Rate limiter masih in-memory (`Map`)**: apabila server dijalankan multi-instance atau sering restart, hitungan rate limit reset di memori (untuk skala besar perlu Redis/Firestore counter).
    - **Attestation integritas perangkat** (Google Play Integrity / App Attest) belum dipasang untuk melawan mock GPS yang disembunyikan oleh perangkat rooted.
    - **Fisik Wi-Fi + Kamera + GPS nyata** belum dieksekusi di environment agent ini.

---

## 5. Performance Findings & Remaining Issues

- **Performance**: Penambahan pengecekan `GET /api/attendance/health` (`3.5s` timeout), timeout per-attempt `6.5s`, dan `450ms` backoff + candidate fallback mencegah UI membeku 12 detik pada stale IP. Backend suite (31 test) berjalan dalam ~305ms; 5 suite TS frontend (34 test) berjalan dalam ~296ms.
- **Verification Results (Setelah Edit Terakhir)**:
  - `npm --prefix local-notification-backend test`: **PASS 31/31** (`0` fail, `0` skipped)
  - `npx tsc --noEmit`: **PASS** (`0` error)
  - `npx expo lint`: **PASS** (`0` error)
  - 5 Frontend TypeScript test suites (`node --test`): **PASS 34/34** (`0` fail, `0` skipped)
  - Live `0.0.0.0` bind HTTP health probe (`127.0.0.1` & `10.137.137.213`): **PASS** (`200 OK { ok: true, status: 'UP' }`)

---

## 6. Final Acceptance & Production Readiness

- **Development / Demo Praktikum Lokal (Wi-Fi Terpercaya + `npm start` aktif):** **SIAP DIGUNAKAN** (pastikan `.env.local` tidak memakai IP lama — sudah disetel ke `http://localhost:4000` dengan auto-rewrite IP LAN Metro aktif — dan backend berjalan pada port `4000`).
- **Produksi Publik Internet:** **BELUM SIAP (BLOCKED BY DEPLOYMENT INFRASTRUCTURE)** — harus di-deploy ke host **HTTPS**, menyetel `CORS_ALLOWED_ORIGIN`, dan menguji E2E pada 2 perangkat Android fisik + kamera + GPS nyata sebelum rilis publik.
