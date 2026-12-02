# LABSYNC — FULL SPRINT 1–4 QA AUDIT REPORT

> **Tanggal Laporan:** 2 Desember 2026  
> **Repository:** `https://github.com/FathAron/LabSync`  
> **Branch Audit:** `qa/full-sprint-1-4-audit`  
> **Dokumen Pendamping Resmi:**
> - [LABSYNC_COMPLETE_TEST_CASES.md](./LABSYNC_COMPLETE_TEST_CASES.md)
> - [LABSYNC_DEFECT_REGISTER.md](./LABSYNC_DEFECT_REGISTER.md)
> - [LABSYNC_MISSING_REQUIREMENTS.md](./LABSYNC_MISSING_REQUIREMENTS.md)
> - [LABSYNC_FINAL_READINESS.md](./LABSYNC_FINAL_READINESS.md)

---

## A. Executive Summary

Aplikasi **LabSync** telah diaudit secara menyeluruh dari **Sprint 1 sampai Sprint 4** (termasuk peningkatan **LabSync 2.0 QR Attendance & Manual 6-Digit** serta perbaikan penuh **Peta Laboratorium** & **UI/UX**). Evaluasi dilakukan pada kode aktual React Native / Expo (`expo ~58.0.26`, `react-native 0.88.1`, `expo-router ~58.0.32`), backend Node.js (`local-notification-backend/`), model offline (`model-edom/`), serta Firebase Security Rules (`firestore.rules`).

Selama proses audit mendalam pada fase ini:
1. Ditemukan dan diperbaiki **1 bug isolasi jadwal baru (`BUG-05`)** pada `src/features/student/useStudentModule.ts` (bila `student.className` kosong, hook sebelumnya mem-bypass filter kelas dan menampilkan semua jadwal kelas lain). Bug ini diekstrak menjadi `filterSessionsForStudent()` di `src/features/student/studentUtils.ts` dan diverifikasi oleh test regresi `QA-S1-02`.
2. Seluruh suite unit, integrasi HTTP lokal, keamanan statis, dan micro-benchmark diperluas hingga **29 test frontend** (`sprint4Aslab.test.ts` + `qrAttendanceClient.test.ts` + `mapFilterUtils.test.ts` + `sprint1to4Audit.test.ts`) dan **29 test backend** (`attendanceQr.test.js` + `notificationLogic.test.js` + `sprint4PaymentAndLate.test.js`).
3. Dari **65 skenario pengujian yang dieksekusi & applicable**, **62 PASS** (**95.38%**) dan **3 FAIL** (peringatan versi minor/patch `expo-doctor` `19/20`, ketidaksesuaian `aiService.ts` sentiment lokal vs API kategori izin HTTP, serta belum adanya parser `.xlsx` di `BulkInsertModal`). Sebanyak **8 skenario cloud/hardware** berstatus **BLOCKED** dan **1 walkthrough visual device** berstatus **NOT TESTED** akibat ketiadaan `.env` live Firebase/Midtrans, Firebase CLI/Java Emulator, serta perangkat/emulator Android di lingkungan audit ini.

---

## B. Sprint 1 Evaluation

- **Requirement (`docs/SRS_SPRINT_1.md`, `TASK_BREAKDOWN_DEVELOPER.md`):** Jadwal praktikum terisolasi per kelas (`SRS-F01`), buka/tutup sesi (`SRS-F02`), presensi mandiri (`SRS-F03`), anti-duplikasi presensi (`SRS-F04`), rekap realtime asisten (`SRS-F05`), riwayat kehadiran praktikan (`SRS-F06`), Role Switcher demo (`SRS-F07`), serta responsivitas, feedback, dan empty state (`SRS-NF01..03`).
- **Implementasi:** Seluruh alur praktikum telah berjalan di atas arsitektur Firebase + Backend (`app/student/*`, `src/screens/AssistantView.tsx`, `studentUtils.ts`, `classUtils.ts`, `dateUtils.ts`, `conflictUtils.ts`). `SRS-F07` telah berevolusi menjadi Firebase Auth Role Routing sejak Sprint 2.
- **Test Case & Hasil:** `TC-S1-01..06` seluruhnya **PASS** (6/6), sedangkan `TC-S1-07` berstatus **NOT APPLICABLE** karena digantikan autentikasi asli Sprint 2.
- **Kekurangan:** Ditemukan bug isolasi kelas `BUG-05` di `useStudentModule.ts` saat `className` kosong; telah diperbaiki (`filterSessionsForStudent`). Masih terdapat sisa kompatibilitas `mockData.ts` / `centralState.ts` di `AppContext.tsx` (`BUG-13`).
- **Rekomendasi:** Hapus properti state sesi mock di `AppContext.tsx` & file mati `centralState.ts` setelah dipastikan tidak dipakai oleh skrip eksternal tim.

---

## C. Sprint 2 Evaluation

- **Requirement (`SPRINT_2_TASK_DIVISION.md`, `SPRINT_2_MODELS_API_AND_AUTH.md`):** Autentikasi Firebase (`SRS-01`), Role-based routing & header/profile (`SRS-02`), `firestore.rules` (`SRS-03`), Global feedback/error contextual (`SRS-04`), CRUD sesi & kelas (`SRS-05`), jadwal per kelas (`SRS-06`), buka/tutup sesi + anti-duplikasi (`SRS-07..08`), pengajuan izin + lampiran (`SRS-09..10`), klasifikasi AI alasan izin (`SRS-11`), serta persetujuan/penolakan izin oleh asisten (`SRS-12`).
- **Implementasi:** Auth Firebase lengkap dengan rollback auth jika write profil ditolak whitelist (`authService.ts` line 249), CRUD praktikum lengkap (`practicumService.ts`, `usePracticum.ts`), leave management + Firebase Storage upload (`leaveService.ts`, `storageService.ts`, `AssistantLeaveSection.tsx`), serta contextual error (`contextualError.ts`).
- **Test Case & Hasil:** `TC-S2-01` & `TC-S2-02` **PASS**; `TC-GAP-01` **FAIL** (kesenjangan AI kategori izin); `TC-E2E-01` & `TC-E2E-03` **BLOCKED** (Firebase Auth/Storage live).
- **Kekurangan:** `SRS-11` hanya memakai model sentiment lokal EDOM (`positif`/`netral`/`negatif`), belum endpoint HTTP kategori izin (`Sakit`/`Keperluan Keluarga`/`Kegiatan Akademik`). Whitelist `isAllowedAssistantEmail()` hardcoded 5 email di `firestore.rules`.
- **Rekomendasi:** Sediakan endpoint klasifikasi kategori izin atau perbarui SRS; ganti hardcoded whitelist email menjadi sistem undangan/role claim oleh Aslab.

---

## D. Sprint 3 Evaluation

- **Requirement (`SRS_SPRINT_3.md`, `SPRINT_3_TASK_DIVISION.md`):** Halaman presensi (`SRS-01`), validasi lokasi GPS geofence (`SRS-02`), pengelolaan lokasi lab (`SRS-03`), peta interaktif (`SRS-04`), informasi aktivitas lab sedang berlangsung/berikutnya (`SRS-05`), push notification perangkat & jadwal (`SRS-06`), serta penanganan izin perangkat (`SRS-07`).
- **Implementasi:** Validasi lokasi & presensi diperkuat oleh **LabSync 2.0 QR + 6-Digit Backend** (`attendanceQrService.ts`, `attendanceEngine.js`, `scanner.tsx`, `attendance.tsx`). Peta dirombak total melalui `mapFilterUtils.ts`, `osmMapHtml.ts`, dan `LaboratoryMapsView.tsx`. Engine notifikasi berada di `notificationService.ts` & `local-notification-backend/notificationLogic.js`.
- **Test Case & Hasil:** `TC-S3-01..02` (2/2), `TC-MAP-01..05` (5/5), dan `TC-NTF-01..11` (11/11) seluruhnya **PASS**. Uji live kamera/GPS/push fisik (`TC-E2E-04..06`) berstatus **BLOCKED**.
- **Kekurangan:** Sebelum perbaikan audit, peta memiliki bug kritikal pin gagal render saat ada lab tanpa GPS, pin bertumpuk tidak bisa dipilih, filter tidak sinkron, tidak ada list bawah scrollable, dan belum interaktif di Web (`BUG-01..04`). Kini seluruhnya sudah diperbaiki.
- **Rekomendasi:** Tambah tombol deep-link navigasi eksternal Google/Apple Maps pada detail lab terpilih serta jalankan uji lapangan GPS outdoor menggunakan Dev Build.

---

## E. Sprint 4 Evaluation

- **Requirement (`SRS_SPRINT_4.md`, `SPRINT_4_TASK_DIVISION.md`, `SPRINT_4_MODELS_API_AND_PAYMENT.md`):** Manajemen lab oleh Aslab (`SRS-01`), Single & 3 Bulk Insert terpisah dengan template & review (`SRS-02`), Dashboard Keberlangsungan Lab (`SRS-03`), pembatasan scope Asprak (`SRS-04`), kalkulasi terlambat/denda + exempt izin `APPROVED` (`SRS-05`), integrasi Midtrans Sandbox + SHA-512 webhook idempoten (`SRS-06`), notifikasi & riwayat denda/bayar (`SRS-07`).
- **Implementasi:** Seluruh modul aktif di `laboratoryService.ts`, `BulkInsertModal.tsx`, `csvBulkUtils.ts`, `AslabDashboardSection.tsx`, `dashboardUtils.ts`, `lateDetectionEngine.js`, `paymentServer.js`, `fineService.ts`, `paymentService.ts`, `useFines.ts`, `MidtransCheckoutModal.tsx`, dan `app/student/payments.tsx`. Fitur QR dinamis & 6-digit kode presensi terintegrasi penuh ke `AssistantView` & `AssistantQrSessionView`.
- **Test Case & Hasil:** `TC-CSV-01..04` (4/4), `TC-DASH-01` (1/1), `TC-S4-01..02` (2/2), `TC-QRC-01..03` (3/3), `TC-BQR-01..08` (8/8), dan `TC-PAY-01..10` (10/10) seluruhnya **PASS**! `TC-GAP-02` (`.xlsx` import) **FAIL**; `TC-E2E-07` & `TC-E2E-09` **BLOCKED**.
- **Kekurangan:** Bug tampilan `'Semua Kelas'` untuk Asprak di `ProfileModal.tsx` (`BUG-06`, sudah diperbaiki); belum mendukung `.xlsx` biner (`BUG-10`); `sessions` & `classes` rules di `firestore.rules` belum mengunci `assignedClasses` Asprak di level rules server (`BUG-08`); tersisa file mati `paymentPlaceholder.ts` (`BUG-13`).
- **Rekomendasi:** Lengkapi parser XLSX atau revisi SRS ke `.csv`, kunci kepemilikan kelas Asprak pada mutasi `sessions` di `firestore.rules`, dan hapus `paymentPlaceholder.ts`.

---

## F. Requirement Traceability Matrix (Ringkasan SRS Sprint 1–4)

| Sprint | SRS | Requirement | Code Evidence | Test ID | Status |
|---|---|---|---|---|---|
| S1 | SRS-F01 | Jadwal & isolasi kelas | `app/student/index.tsx`, `useStudentModule.ts`, `studentUtils.ts`, `conflictUtils.ts` | TC-S1-01..05 | **PASS** |
| S1 | SRS-F02..F06 | Buka/tutup sesi, presensi, anti-duplikat, rekap, riwayat | `AssistantView.tsx`, `history.tsx`, `attendanceEngine.js`, `attendanceQrService.ts` | TC-S1-06, TC-BQR-01..08 | **PASS** |
| S1 | SRS-F07 | Demo Role Switcher | Diganti Auth Routing `app/_layout.tsx` | TC-S1-07 | **NOT APPLICABLE** |
| S1 | SRS-NF01..03 | Responsiveness, toast feedback, empty state | `FeedbackToast.tsx`, `EmptyState.tsx`, `studentTokens.ts` | TC-TECH-03..04, TC-E2E-08 | **PARTIAL / NOT TESTED UI** |
| S2 | SRS-01..02 | Firebase Auth & Role Routing | `authService.ts`, `app/(auth)/*`, `Header.tsx`, `ProfileModal.tsx` | TC-E2E-01 | **BLOCKED (Live)** |
| S2 | SRS-03 | Firebase Security Rules | `firestore.rules` | TC-SEC-01, TC-E2E-02 | **PASS (Static)** / **BLOCKED (Emu)** |
| S2 | SRS-04 | Global Error & Feedback UI | `contextualError.ts`, `FeedbackToast.tsx`, `AppContext.tsx` | TC-S2-01 | **PASS** |
| S2 | SRS-05..08 | CRUD Praktikum, Jadwal, Sesi & Anti-Duplikasi | `practicumService.ts`, `usePracticum.ts`, `SessionFormModal.tsx` | TC-S1-02, TC-BQR-03 | **PASS** (CRUD live: **BLOCKED**) |
| S2 | SRS-09..10, 12 | Pengajuan, Lampiran & Review Izin | `app/student/leave.tsx`, `leaveService.ts`, `AssistantLeaveSection.tsx` | TC-E2E-03 | **PASS (UI/Build)** / **BLOCKED (Storage)** |
| S2 | SRS-11 | Klasifikasi AI Alasan Izin | `src/services/aiService.ts`, `model-edom/sentiment.js` | TC-S2-02, TC-GAP-01 | **FAIL (Partial Gap)** |
| S3 | SRS-01..03 | Halaman presensi, validasi GPS, CRUD Lab | `scanner.tsx`, `attendance.tsx`, `locationService.ts`, `laboratoryService.ts` | TC-QRC-01..03, TC-BQR-01..08, TC-E2E-04..05 | **PASS (Engine)** / **BLOCKED (HW)** |
| S3 | SRS-04..05 | Peta Lab Interaktif & Info Aktivitas | `mapFilterUtils.ts`, `osmMapHtml.ts`, `LaboratoryMapsView.tsx`, `labActivityUtils.ts` | TC-S3-01..02, TC-MAP-01..05, TC-PERF-01 | **PASS** |
| S3 | SRS-06..07 | Push Notifications & Permission Handling | `notificationService.ts`, `notificationLogic.js`, `permissionService.ts` | TC-NTF-01..11, TC-E2E-06 | **PASS (Logic)** / **BLOCKED (Push HW)** |
| S4 | SRS-01, SRS-03 | Manajemen Lab Aslab & Dashboard | `AslabDashboardSection.tsx`, `dashboardUtils.ts`, `LaboratoryManagementModal.tsx` | TC-DASH-01, TC-S4-02 | **PASS** |
| S4 | SRS-02 | Single Insert & 3 Bulk Insert CSV/XLSX | `BulkInsertModal.tsx`, `csvBulkUtils.ts` | TC-CSV-01..04, TC-S4-01, TC-GAP-02 | **PARTIAL (CSV PASS, XLSX FAIL)** |
| S4 | SRS-04 | Scope Sesi Asprak per kelas tugas | `AssistantView.tsx`, `SessionFormModal.tsx`, `ProfileModal.tsx`, `attendanceEngine.js` | TC-BQR-04 | **PASS** (Rules gap `BUG-08`) |
| S4 | SRS-05..07 | Terlambat, Denda, Midtrans Sandbox, Payment History | `lateDetectionEngine.js`, `paymentServer.js`, `MidtransCheckoutModal.tsx`, `payments.tsx` | TC-PAY-01..10, TC-E2E-07 | **PASS (Engine/HTTP)** / **BLOCKED (Sandbox Live)** |

---

## G. Complete Test Execution Report (Ringkasan — Detail Penuh di `LABSYNC_COMPLETE_TEST_CASES.md`)

Seluruh **75 test cases** beserta preconditions, langkah, expected, actual, dan evidence terdokumentasi rinci di [LABSYNC_COMPLETE_TEST_CASES.md](./LABSYNC_COMPLETE_TEST_CASES.md):
- `TC-S1-01` s.d. `TC-S1-06`: **6 PASS**, `TC-S1-07`: **NOT APPLICABLE**
- `TC-S2-01` s.d. `TC-S2-02`: **2 PASS**
- `TC-S3-01..02`, `TC-MAP-01..05`, `TC-NTF-01..11`: **18 PASS**
- `TC-CSV-01..04`, `TC-DASH-01`, `TC-S4-01..02`, `TC-QRC-01..03`, `TC-BQR-01..08`, `TC-PAY-01..10`: **28 PASS**
- `TC-SEC-01..03`, `TC-PERF-01`, `TC-TECH-01..04`: **8 PASS**; `TC-TECH-05` (`npx expo-doctor`): **FAIL** (19/20, 5 paket SDK 58 tertinggal versi minor/patch)
- `TC-GAP-01..02`: **2 FAIL** (`aiService` kategori izin & `.xlsx` import)
- `TC-E2E-01..09`: **8 BLOCKED**, **1 NOT TESTED**

---

## H. Test Summary

| Kategori | Total |
|---|---:|
| Total Test Cases | **75** |
| **PASS** | **62** |
| **FAIL** | **3** |
| **BLOCKED** | **8** |
| **NOT TESTED** | **1** |
| **NOT APPLICABLE** | **1** |
| **Executed & Applicable (`PASS + FAIL`)** | **65** |
| **Persentase Keberhasilan (`PASS / Executed & Applicable`)** | **95.38%** (`62 / 65`) |

---

## I. Defect Register (Ringkasan — Detail Penuh di `LABSYNC_DEFECT_REGISTER.md`)

Ditemukan **15 defect** (`1 Critical`, `4 High`, `4 Medium`, `6 Low`). Sebanyak **8 defect (`BUG-01` s.d. `BUG-07` & `BUG-14` docs alignment)** telah diperbaiki dan diverifikasi regresi, sedangkan **7 defect** lain (`BUG-08` s.d. `BUG-13`, `BUG-15`) tercatat terbuka beserta rencana penanganannya di [LABSYNC_DEFECT_REGISTER.md](./LABSYNC_DEFECT_REGISTER.md).

---

## J. Missing Requirements

Tidak ada requirement inti yang tidak diimplementasikan sama sekali, namun terdapat **5 kesenjangan parsial / struktural** (`GAP-01` s.d. `GAP-05`) yang didokumentasikan rinci pada [LABSYNC_MISSING_REQUIREMENTS.md](./LABSYNC_MISSING_REQUIREMENTS.md) (AI leave classification vs EDOM sentiment, `.xlsx` import, server-side rules untuk Asprak class scope, konsolidasi `AslabView` -> `AssistantView`, serta whitelist 5 email asisten).

---

## K. Security Findings

1. **[PASS] Client Tidak Dapat Memanipulasi Presensi, Denda, Maupun Pembayaran:** `firestore.rules` menetapkan `allow create, update, delete: if false;` pada koleksi `attendance`, `attendanceChallenges`, `fineInvoices`, dan `paymentTransactions`. Seluruh penulisan berasal dari Admin SDK backend setelah verifikasi token & signature (`QA-SEC-01`).
2. **[PASS] Verifikasi Webhook & Proteksi Secret Key:** `paymentServer.js` memakai SHA-512 `crypto.timingSafeEqual` dan menegakkan mode Sandbox. Pemindaian seluruh file `app/` dan `src/` membuktikan **0 referensi** ke `MIDTRANS_SERVER_KEY` maupun private key Firebase Admin (`QA-SEC-02`).
3. **[PASS] QR Token Hardening:** `attendanceEngine.js` menggunakan token acak 24-byte `base64url` (bebas PII), masa berlaku 60 detik + 15 detik overlap rotasi, rate-limit brute force kode 6 digit (`5 attempts / 2 menit`), penolakan replay lintas sesi & protokol non-`labsync://` (`QA-SEC-03`, `attendanceQr.test.js`).
4. **[PASS] Anti Self-Elevation pada Profil Pengguna:** `users/{userId}` menolak perubahan `role` & `assistantRole` oleh user sendiri (`firestore.rules` lines 91–98), serta pembuatan akun `assistant` dibatasi hanya untuk 5 email whitelist (`isAllowedAssistantEmail`).
5. **[MEDIUM OPEN — `BUG-08`] Scoped Session Rules untuk Asprak:** Aturan `sessions` dan `classes` di `firestore.rules` (`allow create, update, delete: if isAssistant();`) belum memeriksa `assignedClasses` di level rule database (saat ini dikunci di UI & endpoint QR). Perlu hardening di sisi Firestore Rules / Cloud Functions sebelum rilis jangka panjang.

---

## L. Performance Findings

Pengukuran nyata dilakukan pasca edit akhir (tanpa perkiraan fiktif):
- **Komputasi Klien & Logika Inti (`QA-PERF-01` di Node v24.21.0):**
  - Filter & sorting **500 sesi praktikum** (`filterSessionsForStudent`): **`1.95 ms`**
  - Pembentukan daftar **60 laboratorium**, jarak Haversine, clustering 12 pin bertumpuk, & bounds (`buildLaboratoryListItems` + `offsetOverlappingMarkerPoints` + `computeMapBounds`): **`16.34 ms`**
  - Parsing **1.000 baris CSV** + validasi 100 baris batch (`parseCsvRecords` + `validateBulkImportRow`): **`11.53 ms`**
- **Bundling Production Metro:**
  - `npx expo export --platform android`: **`17680 ms`**, **1572 modul**, bundle Hermes `6 MB`
  - `npx expo export --platform web`: **`1502 ms`**, **1165 modul**, 23 JS route chunks
- **Temuan Listener (`BUG-11`):** `usePracticum()` masih membuka `onSnapshot` tersendiri di tiap screen/komponen yang memanggilnya (`Header`, `_layout`, tabs), sehingga disarankan dipusatkan ke satu provider di rilis berikutnya untuk menghemat kuota read & memori seluler.

---

## M. UI/UX Findings

- **Perbaikan yang Telah Diselesaikan:**
  - **Peta Laboratorium:** Kini memiliki daftar kartu vertikal interaktif tepat di bawah peta yang mudah di-scroll dan diklik, dua arah sinkronisasi pin <-> kartu, penyebaran marker bertumpuk, lencana `"Tanpa GPS"`, chip filter + tombol `Reset`, serta peta interaktif di Web.
  - **Konsistensi Visual & Warna:** Menyatukan palet **Deep Navy (`#0F2744`) · Cobalt (`#2563EB`) · Teal/Cyan (`#0D9488`/`#0891B2`) · Emerald (`#059669`) · Amber (`#D97706`) · Coral (`#E11D48`)** di tab bar, Header, Riwayat, Perizinan, Denda, Dashboard Aslab, ProfileModal, NotificationModal, dan Checkout Modal; menghapus emoji `"✨ Klasifikasi AI"` dan meringkas tab `"Pengajuan Izin"` -> `"Perizinan"`.
- **Saran UX Lanjutan:** Pull-to-refresh eksplisit di daftar jadwal/riwayat, tautan langsung Google/Apple Maps pada detail lab, dan indikator offline banner.

---

## N. Technical Debt

1. **`src/features/student/paymentPlaceholder.ts` & `src/features/student/centralState.ts` + `src/data/mockData.ts` (`BUG-13`):** Kode transisi Sprint 1–3 yang masih tersimpan.
2. **Duplicate Listeners pada `usePracticum()` (`BUG-11`):** Konsolidasi listener Firestore ke Context Provider tunggal.
3. **Sisa Token Kompatibilitas `mochaDark` (`BUG-15`):** Masih dipakai oleh beberapa modal form minor (`AppModal`, `AttendanceModal`, `LeaveRequestModal`, `SessionFormModal`), walau sudah di-alias ke `#0F2744`.
4. **SDK 58 Minor/Patch Version Drift (`BUG-12`):** 5 paket tertinggal patch di `expo-doctor`.

---

## O. Remaining Blockers

1. **Ketiadaan Lingkungan Uji Live/Hardware:** Tidak tersedianya `.env` proyek Firebase & Midtrans Sandbox, `firebase` CLI + Java (Emulator Suite), serta perangkat/emulator Android (`adb`) memblokir eksekusi langsung **8 test case end-to-end cloud/hardware (`TC-E2E-01..07, 09`)** dan **1 visual device walkthrough (`TC-E2E-08`)**.
2. **Keputusan Produk PM (`GAP-01` & `GAP-02`):** Kepastian apakah `aiService.ts` perlu endpoint NLP kategori izin dan apakah `.xlsx` wajib didukung sebelum Go-Live.

---

## P. Final Readiness Assessment

**VERDICT: `READY WITH LIMITATIONS`**

Secara arsitektur kode, logika bisnis, keamanan backend-authoritative, fitur Peta Laboratorium, dan kompilasi multi-platform (`Android` & `Web`), aplikasi LabSync berada pada kondisi **matang dan siap memasuki tahap UAT / Pilot Staging** dengan tingkat keberhasilan **95.38% (`62 / 65`)** pada pengujian terotomasi dan statis yang dieksekusi. Peluncuran penuh ke produksi wajib didahului oleh satu putaran UAT langsung menggunakan **Development Build + Firebase/Midtrans Sandbox aktif** untuk memverifikasi ke-9 kasus hardware/cloud yang saat ini berstatus `BLOCKED` / `NOT TESTED`.
