# LABSYNC — COMPLETE TEST CASES & EXECUTION LOG (SPRINT 1–4)

> **Tanggal Eksekusi:** 2 Desember 2026  
> **Branch:** `qa/full-sprint-1-4-audit`  
> **Total Test Cases:** 75 (**62 PASS**, **3 FAIL**, **8 BLOCKED**, **1 NOT TESTED**, **1 NOT APPLICABLE**)  
> **Pass Rate (Executed & Applicable = 65):** **95.38%** (`62 / 65`)

---

## Ringkasan Statistik Eksekusi

| Status | Jumlah | Penjelasan |
|---|---:|---|
| **PASS** | 62 | Teruji & lolos langsung pada unit, integrasi HTTP, security static, performance, tsc, lint, & Android/Web bundler |
| **FAIL** | 3 | 1 peringatan minor versi paket `expo-doctor` (`19/20`), 2 kesenjangan spesifikasi SRS (`aiService.ts` sentiment vs kategori izin, `.xlsx` parser belum ada) |
| **BLOCKED** | 8 | Terhambat ketiadaan Firebase CLI/Java Emulator, `.env` Firebase/Midtrans Sandbox aktif, & perangkat fisik kamera/GPS/FCM |
| **NOT TESTED** | 1 | Walkthrough visual/touch langsung pada emulator/browser UI live |
| **NOT APPLICABLE** | 1 | `SRS-F07` (Demo Role Switcher Sprint 1) digantikan permanen oleh Firebase Auth Role Routing sejak Sprint 2 |
| **TOTAL** | **75** | **100% terdokumentasi tanpa manipulasi hasil** |

---

## 1. Sprint 1 — Core Schedule, Attendance & Role Shell (7 Cases)

| Test ID | Sprint | SRS | Class | Test Scenario & Preconditions | Test Steps | Expected Result | Actual Result | Status | Evidence / Remarks |
|---|---|---|---|---|---|---|---|---|---|
| **TC-S1-01** | S1 | SRS-F01, SRS-06 | Functional / Boundary | Normalisasi kode kelas & isolasi kelas ketat (`IF-26-C` vs `C`, string kosong). | Panggil `normalizeClassCode`, `formatDisplayClass`, `isClassMatching` untuk berbagai format. | `'Kelas Kelas C'`->`'C'`, `'IF-26-C'` terisolasi dari `'C'`, string kosong mengembalikan `false`. | Seluruh assertion tepat. | **PASS** | `sprint1to4Audit.test.ts` (`QA-S1-01`) |
| **TC-S1-02** | S1 | SRS-F01 | Security / Regression | Isolasi jadwal praktikan jika `className` kosong atau hanya memakai `classCode`. | Panggil `filterSessionsForStudent` dengan `className: ''` & `classCode: ''`, lalu dengan `classCode: 'C'`. | Profil tanpa kelas -> `[]` (tidak bocor semua kelas); `classCode: 'C'` -> hanya sesi Kelas C. | Bug kebocoran lama ditemukan & diperbaiki; test lulus. | **PASS** | `QA-S1-02` + `useStudentModule.ts` |
| **TC-S1-03** | S1 | SRS-F01 | Functional | Pemetaan laboratorium sesuai kelas (`getAvailableLaboratoriesForClass`). | Berikan kelas `'C'` dan daftar lab campuran (`A1`, `C2`, `C Tambahan`). | Lab C diprioritaskan teratas dengan `isMapped: true`, lainnya fallback `false`. | Sesuai urutan pemetaan & flag `isMapped`. | **PASS** | `QA-S1-03` |
| **TC-S1-04** | S1 | SRS-F01 | Boundary / Negative | Deteksi bentrok jadwal lab fisik vs bentrok kelompok & rentang waktu terbalik. | Uji tabrakan lab sama, tabrakan kelas sama di lab beda, dua kelas berbeda paralel, dan jam terbalik `14:00-12:00`. | Tabrakan lab & grup terdeteksi; beda lab+grup diizinkan; batas sentuh `12:00` diizinkan. | Semua assertion sesuai aturan. | **PASS** | `QA-S1-04` (`conflictUtils.ts`) |
| **TC-S1-05** | S1 | SRS-F01 | Boundary | Parsing tanggal `Asia/Jakarta` (`UTC+7`) anti off-by-one UTC. | Uji `'2026-12-01T18:30:00.000Z'` (`01:30 WIB` 2 Des) & `'2026-12-01'`. | Hari & tanggal bergeser akurat ke `2 Desember`, `'01:30 WIB'`. | Parsing tepat tanpa pergeseran hari. | **PASS** | `QA-S1-05` (`dateUtils.ts`) |
| **TC-S1-06** | S1 | SRS-F04, SRS-NF02 | Negative | Pencarian duplikat rekam kehadiran & interpretasi payload error. | Uji `findStudentRecord` dan `interpretRecordResult({ ok: false })` / `null`. | Mengembalikan record cocok atau `null`, status gagal terbaca dengan pesan error. | Lulus seluruh assertion. | **PASS** | `QA-S1-06` |
| **TC-S1-07** | S1 | SRS-F07 | Functional | Simulasi Demo Role Switcher di Header. | Evaluasi arsitektur pasca Sprint 2–4 (`app/_layout.tsx` & `Header.tsx`). | Fitur simulasi digantikan Firebase Auth Role Routing permanen. | Tidak lagi dipakai di jalur aktif. | **NOT APPLICABLE** | Digantikan Auth Sprint 2 (`SRS-02`) |

---

## 2. Sprint 2 — Error Handling, Auth, Leave & AI Advisory (2 Cases)

| Test ID | Sprint | SRS | Class | Test Scenario & Preconditions | Test Steps | Expected Result | Actual Result | Status | Evidence / Remarks |
|---|---|---|---|---|---|---|---|---|---|
| **TC-S2-01** | S2 | SRS-04 | Error Handling | Terjemahan error teknis Firebase ke pesan kontekstual Indonesia. | Panggil `formatContextualError` untuk `permission-denied`, `network request failed`, `auth/invalid-credential`. | Kategori `'permission'`, `'network'`, `'auth'` dengan pesan Indonesia ramah pengguna. | Semua kategori & pesan akurat. | **PASS** | `QA-S2-01` (`contextualError.ts`) |
| **TC-S2-02** | S2 | SRS-11 | Negative / Boundary | Perilaku klasifier AI offline `model-edom/sentiment.js`. | Uji teks kosong `'   '`, kata tak dikenal `'zxqvbnm'`, & alasan izin sakit. | Input kosong -> `empty_input`, kata asing -> `unknown_vocabulary`, tanpa exception. | Berjalan deterministik tanpa crash. | **PASS** | `QA-S2-02` (`model-edom/sentiment.js`) |

---

## 3. Sprint 3 — Interactive Laboratory Maps, Geofencing & Notifications (18 Cases)

| Test ID | Sprint | SRS | Class | Test Scenario & Preconditions | Test Steps | Expected Result | Actual Result | Status | Evidence / Remarks |
|---|---|---|---|---|---|---|---|---|---|
| **TC-S3-01** | S3 | SRS-05 | Functional | Penentuan aktivitas lab (`ongoingSession`, `nextSession`, fallback nama `room`, format jarak). | Uji lab dengan 1 sesi `ACTIVE` jendela saat ini, 1 `PENDING` masa depan, & jarak `-5 / 48.4 / 1520 m`. | `ongoingSession` terisi sesi aktif, `nextSession` terisi mendatang, format `'-'`, `'48 m'`, `'1.52 km'`. | Sesuai seluruh assertion. | **PASS** | `QA-S3-01` (`labActivityUtils.ts`) |
| **TC-S3-02** | S3 | SRS-04 | Security / Boundary | Sanitasi HTML XSS tooltip Leaflet & fallback center `NaN` di `osmMapHtml.ts`. | Panggil `buildOsmMapHtml(NaN, NaN)` & inspeksi fungsi HTML/JS di dalamnya. | Ada `escapeHtml`, `isValidCoord`, `fitAllLabs`, listener Web `message`, & tidak ada `[NaN,`. | Kontrak HTML aman & valid. | **PASS** | `QA-S3-02` |
| **TC-MAP-01** | S3 | SRS-04 | Boundary / Negative | Validasi koordinat lab WGS84 valid vs `0,0`, `NaN`, `undefined`, `lat > 90`, `lng > 180`. | Uji `hasValidLabCoordinates` & `formatLabCoordinates`. | Hanya koordinat valid finite non-`(0,0)` diterima; invalid -> `'Koordinat belum diatur'`. | 100% lulus. | **PASS** | `mapFilterUtils.test.ts` |
| **TC-MAP-02** | S3 | SRS-04 | Boundary | Penanganan peta untuk 0, 1, 2, 12 lab (termasuk 1 invalid), & jarak antar kota. | Jalankan `computeMapBounds` pada setiap himpunan. | 0 -> `null`, 1 -> `isSinglePoint: true`, 12 campur -> 11 titik valid, Jakarta-Semarang valid. | Lulus seluruh skenario. | **PASS** | `mapFilterUtils.test.ts` |
| **TC-MAP-03** | S3 | SRS-04 | Functional | Penyebaran marker bertumpuk di koordinat identik (Lab C1 & C2). | Panggil `offsetOverlappingMarkerPoints` pada 2 bertumpuk + 1 terisolasi + 1 invalid. | 3 titik dikembalikan; titik bertumpuk disebar (`isOffset: true`), lab terisolasi tetap. | Lulus tanpa menggeser titik tunggal. | **PASS** | `mapFilterUtils.test.ts` |
| **TC-MAP-04** | S3 | SRS-04 | Functional | Search (nama, lokasi, kode matkul) & 4 mode filter (`all`, `active`, `available`, `no_coords`) + Reset. | Jalankan `buildLaboratoryListItems` + `filterLaboratoryItems`. | Semua kueri, mode filter, hasil kosong, & reset mengembalikan hasil eksak. | Lulus 100%. | **PASS** | `mapFilterUtils.test.ts` |
| **TC-MAP-05** | S3 | SRS-04 | Functional | Sinkronisasi pilihan lab saat filter berubah & kalkulasi jarak Haversine. | Jalankan `resolveSelectedLaboratoryId` & `calculateDistanceMeters`. | Pilihan dipertahankan jika valid, fallback ke item pertama, kosong jika 0 hasil; jarak valid. | Lulus seluruh assertion. | **PASS** | `mapFilterUtils.test.ts` |
| **TC-NTF-01..11** | S3 | SRS-06 | Integration / Unit | 11 test `notificationLogic.test.js`: deteksi jadwal baru/berubah, transisi `ACTIVE`, review `APPROVED`/`REJECTED`, idempoten event ID, route payload, matching kelas. | Jalankan `npm --prefix local-notification-backend test`. | Seluruh 11 skenario logika notifikasi lulus tanpa duplikasi lintas kelas. | **11/11 PASS** | **PASS** | `notificationLogic.test.js` |

---

## 4. Sprint 4 — Aslab, Bulk CSV, Late/Fines, Midtrans & LabSync 2.0 QR (28 Cases)

| Test ID | Sprint | SRS | Class | Test Scenario & Preconditions | Test Steps | Expected Result | Actual Result | Status | Evidence / Remarks |
|---|---|---|---|---|---|---|---|---|---|
| **TC-CSV-01** | S4 | SRS-02 | Functional | 3 template CSV terpisah (Laboratorium, Praktikan, Asprak). | Panggil `createCsvTemplate` untuk ke-3 tipe. | Header masing-masing sesuai `CSV_HEADERS`. | Sesuai 100%. | **PASS** | `sprint4Aslab.test.ts` |
| **TC-CSV-02** | S4 | SRS-02 | Boundary | Parsing CSV dengan UTF-8 BOM, CRLF, koma dalam tanda kutip, & baris kosong. | Panggil `parseCsvRecords` & `normalizeCsvHeader`. | Koma dikutip utuh, baris kosong di-skip, header terpetakan tepat. | Lulus. | **PASS** | `sprint4Aslab.test.ts` |
| **TC-CSV-03** | S4 | SRS-02 | Negative | Validasi field wajib lab, rentang, & anti-duplikasi DB/batch. | Panggil `validateBulkImportRow` dengan data tidak valid & duplikat. | Menolak baris cacat & duplikat, mengizinkan baris bersih. | Lulus. | **PASS** | `sprint4Aslab.test.ts` |
| **TC-CSV-04** | S4 | SRS-02 | Negative | Anti-duplikat mahasiswa pada matkul sama & penolakan mismatch role Asprak. | Validasi student ganda & akun student untuk import `asprak`. | Ditolak dengan pesan validasi eksplisit. | Lulus. | **PASS** | `sprint4Aslab.test.ts` |
| **TC-DASH-01** | S4 | SRS-03 | Functional | Rentang waktu `Asia/Jakarta` & agregasi statistik/keuangan `buildAslabDashboardData`. | Uji agregasi periode, lab aktif, anggota, dan invoice. | Angka agregasi cocok 100%. | Lulus. | **PASS** | `sprint4Aslab.test.ts` |
| **TC-S4-01** | S4 | SRS-02 | Boundary / Negative | Uji batas ekstrim CSV (radius `9` vs `5000`, `lat 91`, `lng -181`, `grace -1` vs `0`, `fine 0` vs `1`, CSV kosong). | Panggil `parseCsvRecords('')` & `validateBulkImportRow` kasus batas. | 6 error di baris melanggar batas; `[]` error di batas valid; header ID terpetakan. | Lulus penuh. | **PASS** | `sprint1to4Audit.test.ts` (`QA-S4-01`) |
| **TC-S4-02** | S4 | SRS-03 | Functional | Perhitungan dashboard Aslab lintas Harian/Mingguan/Bulanan & transaksi Midtrans (`PAID` vs `UNPAID`). | Panggil `buildAslabDashboardData` dengan invoice PAID & UNPAID. | `paidAmount=10000`, `unpaidAmount=15000`, `successTransactionsCount=1`. | Lulus penuh. | **PASS** | `QA-S4-02` |
| **TC-QRC-01..03** | S4+2.0 | SRS-01 | Functional / Negative | Parse QR URI `labsync://` & JSON valid, tolak URL asing/token pendek/rusak, pertahankan `attendanceStatus` & `lateMinutes`. | Jalankan `qrAttendanceClient.test.ts`. | URI/JSON valid ter-parse; token <16 char atau domain asing ditolak; status record terbaca utuh. | **3/3 PASS** | **PASS** | `qrAttendanceClient.test.ts` |
| **TC-BQR-01..08** | S4+2.0 | SRS-01, Sec | E2E / Security | 8 test `attendanceQr.test.js`: token bebas PII, anti-duplikat, tolak closed/wrong-class/expired/non-enrolled, overlap grace 15s, LATE+fineInvoice/EXCUSED atomik, rate-limit brute force kode 6 digit, server HTTP end-to-end. | Jalankan `npm --prefix local-notification-backend test`. | Seluruh 8 skenario QR security & HTTP loopback lulus. | **8/8 PASS** | **PASS** | `attendanceQr.test.js` |
| **TC-PAY-01..10** | S4 | SRS-05, SRS-06 | E2E / Security | 10 test `sprint4PaymentAndLate.test.js`: grace boundary (`ON_TIME`), `+1s` (`LATE`), izin disetujui (`EXCUSED`), SHA-512 Midtrans signature, mapping status, idempoten fine 1/sesi, waive tanpa ubah PAID, guard order kadaluarsa, HTTP auth/ownership webhook. | Jalankan `npm --prefix local-notification-backend test`. | Seluruh 10 test engine keterlambatan, denda, & server pembayaran lulus. | **10/10 PASS** | **PASS** | `sprint4PaymentAndLate.test.js` |

---

## 5. Security, Performance & Technical Checks (9 Cases)

| Test ID | Sprint | SRS | Class | Test Scenario & Preconditions | Test Steps | Expected Result | Actual Result | Status | Evidence / Remarks |
|---|---|---|---|---|---|---|---|---|---|
| **TC-SEC-01** | S2–4 | Security | Security | Audit aturan `firestore.rules` (tulis backend-only & anti eskalasi role). | Uji regex aturan atas `attendance`, `attendanceChallenges`, `fineInvoices`, `paymentTransactions`, `users`, `laboratories`, `leaveRequests`. | Klien dilarang menulis langsung absensi/denda/pembayaran & tidak bisa mengubah `role` sendiri. | Seluruh kontrak aturan terverifikasi di file rules. | **PASS** | `QA-SEC-01` |
| **TC-SEC-02** | S4 | Security | Security | Pemindaian rahasia di kode frontend (`app/` & `src/`). | Scan semua file klien terhadap `MIDTRANS_SERVER_KEY` & `BEGIN PRIVATE KEY`. | Nol kebocoran secret key di kode frontend. | Tidak ada secret key di frontend. | **PASS** | `QA-SEC-02` |
| **TC-SEC-03** | S4+2.0 | SRS-01 | Security / Negative | Penolakan URL protokol lain (`https://evil.example`), token pendek, & payload >1KB di `parseLabSyncQrPayload`. | Kirim payload berbahaya ke parser QR. | Semua payload invalid ditolak (`null`). | Lulus penuh. | **PASS** | `QA-SEC-03` |
| **TC-PERF-01** | All | Perf | Performance | Micro-benchmark dataset besar: 500 sesi, 60 lab (12 pin bertumpuk), 1.000 baris CSV + 100-row validasi. | Ukur `performance.now()` pada operasi di Node. | Semua operasi selesai cepat jauh di bawah ambang respons UI. | 500 sesi `1.95ms`, 60 lab map `16.34ms`, 1000 CSV `11.53ms`. | **PASS** | `QA-PERF-01` |
| **TC-TECH-01** | All | Quality | Technical | TypeScript strict typecheck proyek penuh. | Jalankan `npx tsc --noEmit`. | Exit 0, 0 error tipe. | Exit 0, 0 error. | **PASS** | Verified post-fix |
| **TC-TECH-02** | All | Quality | Technical | Expo ESLint + aturan hook React. | Jalankan `npx expo lint`. | Exit 0, 0 error. | Exit 0, tanpa error/warning. | **PASS** | Verified post-fix |
| **TC-TECH-03** | All | Quality | Technical | Production Metro Android Hermes Bundle Export. | Jalankan `npx expo export --platform android`. | Exit 0 menghasilkan bundle `.hbc`. | Bundled `1572` modul dalam `17680ms` (`6MB` `.hbc`). | **PASS** | Verified post-fix |
| **TC-TECH-04** | All | Quality | Technical | Production Metro Web Bundle Export. | Jalankan `npx expo export --platform web`. | Exit 0 menghasilkan route chunks Web. | Bundled `1165` modul dalam `1502ms` (23 JS bundles). | **PASS** | Verified post-fix |
| **TC-TECH-05** | All | Quality | Technical | Diagnostik dependensi Expo SDK 58. | Jalankan `npx expo-doctor`. | 20/20 cek lulus. | 19/20 lulus; 1 check gagal karena 5 paket minor/patch SDK 58 tertinggal (`expo 58.0.26` vs `~58.1.0`, dll). | **FAIL** | Non-fatal dependency drift |

---

## 6. SRS Gaps & Blocked Live Cloud / Device Cases (11 Cases)

| Test ID | Sprint | SRS | Class | Test Scenario & Preconditions | Expected Result | Actual Result / Alasan | Status |
|---|---|---|---|---|---|---|---|
| **TC-GAP-01** | S2 | SRS-11 | Compliance | `aiService.ts` memanggil endpoint HTTP `POST EXPO_PUBLIC_AI_API_URL` & mengembalikan kategori izin (`Sakit`/`Keperluan Keluarga`/`Kegiatan Akademik`). | Endpoint eksternal dipanggil & kategori izin dikembalikan. | Memakai model sentiment lokal (`model-edom/sentiment.js` -> `positif`/`netral`/`negatif`). | **FAIL** |
| **TC-GAP-02** | S4 | SRS-02 | Compliance | Upload file workbook `.xlsx` di `BulkInsertModal`. | File `.xlsx` terbaca dan masuk review list. | Hanya `.csv` didukung; parser XLSX belum ada. | **FAIL** |
| **TC-E2E-01** | S2 | SRS-01, 02 | E2E / Live | Register, Login, Role Routing, & Reset Password live ke Firebase Auth. | Akun berhasil registrasi/login sesuai role. | `.env` Firebase & Firebase Emulator tidak tersedia di environment uji. | **BLOCKED** |
| **TC-E2E-02** | S2–4 | SRS-03, 05 | Integration | Eksekusi rules live `firestore.rules` pada Firebase Emulator Suite. | Rules menolak tamper client & mengizinkan operasi sah. | CLI `firebase` & `java` runtime tidak terinstal di mesin ini. | **BLOCKED** |
| **TC-E2E-03** | S2 | SRS-09 | Integration | Unggah lampiran PDF/JPG pengajuan izin ke Firebase Storage. | File tersimpan dan URL unduh tersedia di kartu izin. | Kredensial Firebase Storage live tidak tersedia. | **BLOCKED** |
| **TC-E2E-04** | S3+4 | SRS-01 | E2E / Device | Pemindaian QR langsung memakai kamera (`expo-camera`) di HP fisik. | QR dinamis terbaca instan & menuju konfirmasi presensi. | Tidak ada emulator/`adb`/perangkat fisik terhubung. | **BLOCKED** |
| **TC-E2E-05** | S3 | SRS-02 | E2E / Device | Pengambilan koordinat GPS real (`expo-location`) saat presensi & di Peta Lab. | Koordinat & akurasi meter terbaca akurat di luar ruangan. | Perangkat GPS fisik tidak tersedia di lingkungan CLI audit. | **BLOCKED** |
| **TC-E2E-06** | S3+4 | SRS-06, 07 | E2E / Device | Pengiriman Push Notification FCM/Expo Push ke perangkat Android/iOS (`Dev Build`). | Notifikasi jadwal/izin/denda/bayar muncul di tray perangkat. | Membutuhkan EAS Dev Build fisik & Firebase Admin credentials aktif. | **BLOCKED** |
| **TC-E2E-07** | S4 | SRS-06 | E2E / Cloud | Pembayaran Midtrans Snap Sandbox melalui WebView & callback webhook internet publik. | Transaksi Snap Sandbox lunas & webhook memperbarui `PAID`. | `MIDTRANS_SERVER_KEY` & endpoint `.env` live tidak tersedia (logika mock HTTP telah lulus di `TC-PAY-10`). | **BLOCKED** |
| **TC-E2E-08** | S1–4 | UI/UX | Visual UI | Inspeksi visual interaktif klik, scroll layar kecil/keyboard terbuka di emulator/browser. | Tidak ada overlap/overflow maupun glitch interaktif nyata. | Emulator & sesi visual interaktif live tidak dijalankan di environment ini. | **NOT TESTED** |
| **TC-E2E-09** | S1–4 | SRS-07 | E2E / Realtime | Sinkronisasi multi-perangkat bersamaan (Asprak buka sesi -> Praktikan scan -> Rekap Asprak update seketika). | Counter kehadiran Asprak bertambah seketika tanpa refresh manual. | Membutuhkan Firebase project aktif & 2 sesi perangkat bersamaan. | **BLOCKED** |
