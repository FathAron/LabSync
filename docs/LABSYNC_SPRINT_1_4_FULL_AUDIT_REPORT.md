# LABSYNC — COMPLETE SPRINT 1–4 AUDIT, QUALITY ASSURANCE, MAP BUG FIX & UI/UX ENHANCEMENT REPORT

> **Tanggal Audit:** 2 Desember 2026  
> **Branch Kerja:** `feat/sprint1-4-qa-map-ui-polish` (berbasis commit `a3033a8` / `feat/attendance-qr-ui-redesign` di atas `origin/main` `c7dd8e4`)  
> **Lokasi Project:** `D:\Kuliah\Semester 5\Praktikum PPK\Prak 6\LabSync` (Worktree QA terisolasi)  
> **Lingkup:** Audit total Sprint 1 s.d. Sprint 4 + Verifikasi LabSync 2.0 QR Attendance + Perbaikan Menyeluruh Fitur Map (`osmMapHtml.ts`, `mapFilterUtils.ts`, `LaboratoryMapsView.tsx`) + Peningkatan Konsistensi UI/UX & Palet Warna Profesional

---

## A. Executive Summary

### 1. Identitas & Arsitektur Teknis Aktual (`package.json`)
- **Framework:** Expo (`~58.0.26`) dengan Expo Router (`~58.0.32`) — file-based routing di `app/`
- **Runtime UI:** React `19.3.0`, React Native `0.88.1`, React Native Web `^0.21.4`, React Native SVG `15.16.0`
- **Peta:** OpenStreetMap + Leaflet `1.9.4` via `react-native-webview` (`14.0.1`) untuk iOS/Android serta HTML `<iframe>` interaktif untuk Web (tanpa `react-native-maps`)
- **Backend & Persistence:** Firebase SDK (`^13.3.0`: Auth, Cloud Firestore, Firebase Storage + `firestore.rules`) dan service Node.js/Fastify pada `local-notification-backend/` (`attendanceEngine.js`, `attendanceServer.js`, `lateDetectionEngine.js`, `paymentServer.js`, `notificationLogic.js`, `index.js`)
- **Peran Pengguna (Role & Sub-Role):**
  - `student` (Praktikan) — rute `app/student/*` (`index`, `history`, `leave`, `maps`, `payments`, `scanner`, `attendance`)
  - `assistant` (`assistantRole: 'asprak'` & `assistantRole: 'aslab'`) — rute `app/assistant/*` (`index.tsx` -> `AssistantView.tsx`, `qr/[sessionId].tsx`)

### 2. Ringkasan Hasil Audit & Perbaikan
| Aspek | Kondisi Awal | Hasil Perbaikan & Temuan Saat Ini |
|---|---|---|
| **Sistem Presensi (Sprint 1–4 + LabSync 2.0)** | Sebelum LabSync 2.0, presensi bergantung GPS client & tulis langsung. | Arsitektur QR Dinamis + Kode Manual 6 Digit + GPS + Late Detection + Exempt Izin `APPROVED` sudah terimplementasi dengan backend validation (`attendanceEngine.js`, `attendanceQrService.ts`) dan `29/29` test backend lulus. |
| **Fitur Peta Laboratorium (Sprint 3)** | Pin gagal render seluruhnya jika ada 1 lab tanpa koordinat; pin bertumpuk tidak bisa diklik; filter/pencarian tidak memperbarui pin peta; tidak ada daftar lab vertikal di bawah peta; Web hanya menampilkan teks placeholder; crash `.toFixed(5)` jika koordinat kosong. | **Diperbaiki total:** dibuat `src/features/maps/mapFilterUtils.ts` (`5/5` unit test lulus), Leaflet HTML di `osmMapHtml.ts` aman terhadap koordinat invalid/bertumpuk (`offsetOverlappingMarkerPoints`) + `fitBounds`, dan `LaboratoryMapsView.tsx` kini memiliki pencarian multi-field, filter chips + Reset, mode peta interaktif di Web (`iframe`) & Mobile (`WebView`), FAB `Semua Pin` & `Lokasi Saya`, daftar laboratorium clickable & scrollable di bawah peta, serta panel detail aman. |
| **Konsistensi UI/UX & Palet Warna** | Masih tersisa token/warna legacy (`#474329` mocha, `#FC75B4` pink, `#F0E5D6` sand, `#6A4F1D` coklat), emoji `✨ Klasifikasi AI`, dan tab bar Aslab `"Pengajuan Izin"` rawan terpotong. | **Ditingkatkan & disatukan:** palet terstandar pada `studentTokens.ts` (Deep Navy `#0F2744`, Cobalt Blue `#2563EB`, Teal `#0D9488`, Cyan `#0891B2`, Emerald `#059669`, Amber `#D97706`, Coral `#E11D48`), tab & filter chip baru di Riwayat, Perizinan, Aslab Dashboard, ProfileModal, NotificationModal, dan Checkout Modal. |
| **Kualitas Build & Uji Otomatis** | Perlu validasi lintas platform pasca edit. | `npx tsc --noEmit` (**0 error**), `npx expo lint` (**0 error**), unit test frontend compiled (**13/13 pass**), backend test (**29/29 pass**), Android export (**1572 modules**), Web export (**1165 modules**). `npx expo-doctor` (**19/20 pass**, 1 warning minor versi SDK 58). |

### 3. Status Kesiapan Akhir
**CONDITIONAL READY FOR UAT / STAGING PILOT** — Aplikasi siap untuk uji coba terintegrasi (Staging/UAT) bersama pengguna asli, dengan catatan pengujian live end-to-end di perangkat Android/iOS dengan Firebase, Midtrans Sandbox, dan push token fisik (`EAS`/`Dev Client`) perlu dieksekusi oleh tim pada environment perangkat nyata (karena audit ini tidak menjalankan emulator/perangkat fisik berjaringan Firebase live).

---

## B. Sprint 1–4 Documentation-Based Evaluation

1. **Sprint 1 (`docs/SRS_SPRINT_1.md`, `docs/TASK_BREAKDOWN_DEVELOPER.md`, `docs/TASK-01_02_TLDR_REVIEW.md`, `docs/TASK-04_TLDR_REVIEW.md`):**
   - Seluruh fondasi alur praktikum (jadwal per kelas, buka/tutup sesi asisten, anti-double attendance, rekap realtime, riwayat kehadiran praktikan, dan desain Flexbox responsif + empty state) sudah ada dan ditingkatkan dengan persistent Firebase + QR/6-digit attendance. Role Switcher demo Sprint 1 (`SRS-F07`) secara resmi berevolusi menjadi Firebase Auth Role Routing di Sprint 2.
2. **Sprint 2 (`docs/SPRINT_2_TASK_DIVISION.md`, `docs/SPRINT_2_MODELS_API_AND_AUTH.md`, `docs/SPRINT_2_RULES_AND_BOUNDARIES.md`):**
   - Auth Firebase, role routing (`student` vs `assistant`), `firestore.rules`, CRUD kelas/sesi, anti-duplikasi `${sessionId}_${studentId}`, serta pengajuan izin + unggah bukti PDF/JPG/PNG (`storageService.ts`) dan keputusan asisten (`LeaveReviewModal.tsx`) beroperasi sesuai aturan.
   - **Deviasi Dokumentasi vs Implementasi:** `docs/SPRINT_2_MODELS_API_AND_AUTH.md` (Section 3B) mendefinisikan `aiService.ts` memanggil endpoint HTTP eksternal (`POST EXPO_PUBLIC_AI_API_URL`) untuk memprediksi kategori izin (`Sakit`, `Keperluan Keluarga`, `Kegiatan Akademik`), namun implementasi `src/services/aiService.ts` memakai modul lokal offline (`model-edom/sentiment.js` -> `positif`/`netral`/`negatif`) yang tetap mengisi `AIClassificationResult` dengan fallback aman (`AI tidak pernah memutuskan ACC/Tolak`).
3. **Sprint 3 (`docs/SRS_SPRINT_3.md`, `docs/SPRINT_3_TASK_DIVISION.md`, `docs/SPRINT_3_MODELS_AND_INTEGRATION.md`, `docs/SPRINT_3_RULES_AND_BOUNDARIES.md`):**
   - Geofencing location (`locationService.ts`), permission handler + Open Settings (`permissionService.ts`), CRUD lokasi lab (`laboratoryService.ts`, `useLaboratories.ts`), aktivitas lab (`labActivityUtils.ts`), peta interaktif (`LaboratoryMapsView.tsx`, `osmMapHtml.ts`), dan push notification device registration + schedule listener (`notificationService.ts`, `local-notification-backend/notificationLogic.js`) telah diimplementasikan.
   - Halaman presensi Sprint 3 telah diperkuat oleh arsitektur **LabSync 2.0** (`app/student/scanner.tsx`, `app/student/attendance.tsx`, `app/assistant/qr/[sessionId].tsx`).
   - Bug kritis peta pada `osmMapHtml.ts` & `LaboratoryMapsView.tsx` telah diperbaiki pada audit ini.
4. **Sprint 4 (`docs/SRS_SPRINT_4.md`, `docs/SPRINT_4_TASK_DIVISION.md`, `docs/SPRINT_4_MODELS_API_AND_PAYMENT.md`, `docs/SPRINT_4_INTEGRATION_REPORT.md`, `docs/SPRINT_4_WIPIN_INTEGRATION_REPORT.md`):**
   - **SRS-01 & SRS-03 (Aslab):** Manajemen Lab CRUD multi-lab per mata kuliah, penugasan & perpindahan praktikan/Asprak, serta Dashboard Aslab (`AslabDashboardSection.tsx`, `dashboardUtils.ts`) terimplementasi lengkap. Catatan struktural: alih-alih file `src/screens/AslabView.tsx` terpisah, fitur Aslab terintegrasi langsung sebagai tab `Dashboard` dan modal manajemen di `src/screens/AssistantView.tsx` bila `assistantRole === 'aslab'`.
   - **SRS-02 (Single & 3 Bulk Insert):** Tersedia 3 alur & template terpisah (Laboratorium, Praktikan, Asprak) dengan review list editable Accept/Deny (`BulkInsertModal.tsx`, `csvBulkUtils.ts`). Format input yang didukung adalah `.csv` (spesifikasi awal menyebut `CSV/XLSX`, sehingga `.xlsx` biner belum diparsing — status `PARTIAL`).
   - **SRS-04 s.d. SRS-07 (Asprak Scope, Keterlambatan, Denda, Midtrans Sandbox, Notifikasi, Riwayat Denda):** Terimplementasi penuh pada `lateDetectionEngine.js`, `paymentServer.js`, `fineService.ts`, `paymentService.ts`, `useFines.ts`, `MidtransCheckoutModal.tsx`, `PaymentHistoryList.tsx`, dan `app/student/payments.tsx`.
   - **Bug Minor Baru Ditemukan & Diperbaiki:** `ProfileModal.tsx` menampilkan `'Semua Kelas'` untuk `asprak`, padahal Asprak seharusnya melihat `assignedClasses` miliknya. Kini dibedakan antara `Aslab` (`Semua Kelas & Lab`) dan `Asprak` (`assignedClasses`).

---

## C. Sprint 1–4 Feature Traceability Matrix

### Sprint 1 — UI Fondasi & Alur Dasar Praktikum
| ID SRS | Requirement | Implementasi | Pengujian / Bukti | Status | Kekurangan |
|---|---|---|---|---|---|
| **SRS-F01** | Jadwal & detail sesi praktikum per kelas | `app/student/index.tsx`, `SessionCard.tsx`, `WeeklyCalendarStrip.tsx`, `studentUtils.ts` | Web & Android Metro export lulus; filter kelas di `useStudentModule.ts` | **PASS** | — |
| **SRS-F02** | Buka & tutup sesi asisten (PENDING -> ACTIVE -> CLOSED) | `src/screens/AssistantView.tsx`, `SessionControlModal.tsx`, `attendanceEngine.js` | Unit test backend `attendanceQr.test.js` (`starts pending session...`) & UI verify | **PASS** | — |
| **SRS-F03** | Presensi mandiri praktikan | Berevolusi ke `scanner.tsx`, `attendance.tsx`, `AttendanceModal.tsx` | Unit test backend (`attendanceQr.test.js`) & client (`qrAttendanceClient.test.ts`) | **PASS** | Perlu uji kamera/GPS langsung di HP fisik |
| **SRS-F04** | Anti-double attendance (`sessionId + studentId`) | `firestore.rules` (doc ID `sessionId + '_' + studentId`), `attendanceEngine.js` | Unit test `prevents duplicate attendance for the same student and session` lulus | **PASS** | — |
| **SRS-F05** | Rekap kehadiran realtime asisten | `AssistantView.tsx`, `AttendanceSummaryModal.tsx`, `AssistantQrSessionView.tsx` | `onSnapshot` attendance & status filter; kompilasi TS 0 error | **PASS** | Uji live sinkronisasi multi-perangkat belum dijalankan di sini |
| **SRS-F06** | Riwayat kehadiran pribadi praktikan | `app/student/history.tsx`, `HistoryItem.tsx` + filter status (`Semua/Tepat/Telat/Izin`) | `qrAttendanceClient.test.ts` (`preserves attendanceStatus and lateMinutes`) | **PASS** | — |
| **SRS-F07** | Role Switcher (berevolusi ke Auth Routing di Sprint 2) | Digantikan oleh Auth Role Routing di `app/_layout.tsx` & `AppContext.tsx` | Tervalidasi via `app/_layout.tsx` & `firestore.rules` | **PASS** | Switcher simulasi tidak relevan setelah Auth asli Sprint 2 |
| **SRS-NF01** | Responsiveness & Flexbox lintas ukuran layar | `CONTENT_MAX_WIDTH = 960`, `SafeAreaInsets`, Web & mobile responsive Flexbox | Android & Web bundle export 0 error; perbaikan scroll Peta Lab | **PASS** | Verifikasi visual fisik HP (iOS/Android) belum dilakukan di env ini |
| **SRS-NF02** | Feedback instan (loading, toast, disable double tap) | `FeedbackToast.tsx`, `AppButton.tsx` (`loading`/`disabled`), `SuccessCheckmark.tsx` | Diperiksa pada kode & lint; toast warna diperbarui | **PASS** | — |
| **SRS-NF03** | Penanganan Empty State & Edge Cases | `EmptyState.tsx`, `StudentEmptyState.tsx`, validasi koordinat & pesan konteks `contextualError.ts` | Unit test `mapFilterUtils.test.ts` (0/1/many/no-coords) lulus | **PASS** | — |

### Sprint 2 — Firebase Auth, Firestore CRUD, Security Rules, Leave & AI
| ID SRS | Requirement | Implementasi | Pengujian / Bukti | Status | Kekurangan |
|---|---|---|---|---|---|
| **SRS-01** | Autentikasi Firebase (Register, Login, Logout, Persistence) | `authService.ts`, `app/(auth)/login.tsx`, `register.tsx`, `forgot-password.tsx`, `welcome.tsx` | Typecheck & Metro bundle lulus | **NOT TESTED** (Live Firebase) | Alur register/login live terhadap Firebase Auth belum dijalankan di env ini |
| **SRS-02** | Role-Based Routing & Header + Profil | `app/_layout.tsx`, `Header.tsx`, `ProfileModal.tsx` | Perbaikan tampilan kelas Asprak di `ProfileModal.tsx` | **PASS** | Uji navigasi live lintas akun belum dijalankan |
| **SRS-03** | Firebase Security Rules (`firestore.rules`) | `firestore.rules` (role checks, owner checks, anti-tamper attendance & fineInvoices) | Review baris ke baris (lines 1–301) sesuai kontrak & Sprint 4 | **PASS** | Rules Emulator Firebase belum dijalankan (`firebase emulators`) |
| **SRS-04** | Global Error & Feedback UI | `AppContext.tsx` (`showToast`, `reportError`), `FeedbackToast.tsx` | Kontrak UI & lint lulus | **PASS** | — |
| **SRS-05** | CRUD Kelas & Sesi oleh Asisten | `practicumService.ts`, `usePracticum.ts`, `ClassManagementModal.tsx`, `SessionFormModal.tsx` | Typecheck, lint, & Android/Web export lulus | **NOT TESTED** (Live Firestore) | Uji CRUD live ke Firestore belum dijalankan |
| **SRS-06** | Jadwal Spesifik Praktikan per kelas | `useStudentModule.ts`, `classUtils.ts`, `notificationLogic.js` | Unit test `academic class matching` lulus | **PASS** | — |
| **SRS-07** | Buka/Tutup Sesi + Rekap Realtime | `AssistantView.tsx`, `SessionControlModal.tsx`, `attendanceQrService.ts` | Backend unit test `attendanceQr.test.js` lulus | **PASS** | — |
| **SRS-08** | Presensi Terintegrasi & Anti-Duplikasi | `attendanceEngine.js`, `attendanceQrService.ts`, `practicumService.ts` | Backend unit test idempotency & overlap grace lulus | **PASS** | — |
| **SRS-09** | Form Pengajuan Izin Praktikan + Lampiran | `app/student/leave.tsx`, `LeaveRequestModal.tsx`, `storageService.ts`, `leaveService.ts` | Kompilasi TS & Metro export lulus | **NOT TESTED** (Live Storage) | Upload PDF/JPG ke Firebase Storage belum diuji live |
| **SRS-10** | Riwayat & Status Pengajuan Izin Praktikan | `app/student/leave.tsx`, `LeaveStatusCard.tsx` + filter status baru (`Semua/Menunggu/Disetujui/Ditolak`) | Kompilasi TS, lint, & UI review lulus | **PASS** | — |
| **SRS-11** | Integrasi Klasifikasi AI pada Alasan Izin | `src/services/aiService.ts` | Review implementasi & `LeaveStatusCard.tsx` | **PARTIAL** | Memakai heuristik sentiment lokal (`model-edom/sentiment.js`), bukan HTTP `POST EXPO_PUBLIC_AI_API_URL` kategori izin sesuai spesifikasi Sprint 2 Sec 3B |
| **SRS-12** | Pemeriksaan & Keputusan Izin oleh Asisten | `AssistantLeaveSection.tsx`, `LeaveReviewModal.tsx`, `leaveService.ts` | Ditambah filter status review; kompilasi & lint lulus | **PASS** | Uji trigger bebas denda live bergantung runtime backend+Firestore |

### Sprint 3 — Geofencing, Interactive Maps & Push Notifications
| ID SRS | Requirement | Implementasi | Pengujian / Bukti | Status | Kekurangan |
|---|---|---|---|---|---|
| **SRS-01** | Halaman Presensi Terpadu | `app/student/scanner.tsx`, `app/student/attendance.tsx`, `AttendanceModal.tsx` | `qrAttendanceClient.test.ts` (3/3 pass) & `attendanceQr.test.js` (8/8 pass) | **PASS** | Kamera HP nyata belum diuji di env ini |
| **SRS-02** | Validasi Lokasi Presensi (Radius Geofence) | `locationService.ts`, `attendanceEngine.js`, `mapFilterUtils.ts` (`calculateDistanceMeters`) | Backend geolocation radius verification & `mapFilterUtils.test.ts` | **PASS** | GPS outdoor nyata belum diuji di HP |
| **SRS-03** | Pengelolaan Lokasi Laboratorium | `laboratoryService.ts`, `useLaboratories.ts`, `LaboratoryManagementModal.tsx` | `sprint4Aslab.test.ts` (5/5 pass) & audit rules | **PASS** | — |
| **SRS-04** | Peta Laboratorium Interaktif (Marker, Filter, List Bawah, Web+Mobile) | `osmMapHtml.ts`, `mapFilterUtils.ts`, `LaboratoryMapsView.tsx`, `app/student/maps.tsx` | **`mapFilterUtils.test.ts` (5/5 pass)**, `tsc`, `lint`, Android & Web bundle build pass | **PASS** (Logic/Bundle) | Rendering visual langsung di Expo Go HP / browser live masih perlu dicek manual dengan `npm start` |
| **SRS-05** | Informasi Aktivitas Laboratorium (Sedang Berlangsung & Berikutnya) | `labActivityUtils.ts` (`getLaboratoryActivitySummary`), panel detail di `LaboratoryMapsView.tsx` | Review logika & perlindungan koordinat aman via `hasValidLabCoordinates` | **PASS** | — |
| **SRS-06** | Push Notification (Device Token + Listener Backend) | `notificationService.ts`, `local-notification-backend/index.js`, `notificationLogic.js`, `NotificationModal.tsx` | Backend unit test `notificationLogic.test.js` (**11/11 pass**) | **PASS** (Backend Logic) | Push notif FCM/Expo Push ke perangkat nyata memerlukan Development Build (`eas build`) |
| **SRS-07** | Penanganan Izin & Kondisi Perangkat | `permissionService.ts`, `NotificationPermissionBanner.tsx`, warning banner di `LaboratoryMapsView.tsx` | Lint, Typecheck, Web/Android export pass | **PASS** | — |

### Sprint 4 — Aslab, Bulk CSV, Late/Fine Engine & Midtrans Sandbox
| ID SRS | Requirement | Implementasi | Pengujian / Bukti | Status | Kekurangan |
|---|---|---|---|---|---|
| **SRS-01** | Manajemen Lab oleh Aslab (CRUD, multi-lab matkul, transfer praktikan/Asprak) | `laboratoryService.ts`, `useLaboratories.ts`, `LaboratoryManagementModal.tsx` | `sprint4Aslab.test.ts` + security rules review (`aslab` full access) | **PASS** | Perlu uji UI transfer massal di Firebase nyata |
| **SRS-02** | Single Insert & 3 Bulk Insert Terpisah + Template + Review Edit | `BulkInsertModal.tsx`, `csvBulkUtils.ts` | Unit test `sprint4Aslab.test.ts` (3 CSV tests pass: BOM, CRLF, duplikasi, role check) | **PARTIAL** | Hanya mendukung `.csv` (parsing `.xlsx` belum diimplementasikan meski SRS menyebut `CSV/XLSX`) |
| **SRS-03** | Dashboard Keberlangsungan Lab (Statistik, Jadwal, Riwayat, Keuangan) | `AslabDashboardSection.tsx`, `dashboardUtils.ts` (terintegrasi di tab `Dashboard` dalam `AssistantView.tsx`) | Unit test `buildAslabDashboardData` + `getJakartaPeriodRange` lulus | **PASS** | Disatukan di `AssistantView.tsx` (tidak ada file `AslabView.tsx` terpisah) |
| **SRS-04** | Pembatasan Scope Sesi Asprak per Kelas Penugasan | `AssistantView.tsx`, `SessionFormModal.tsx`, `firestore.rules`, `ProfileModal.tsx` (fixed) | Review aturan kelas & `assignedClasses` di `AssistantView.tsx` + `ProfileModal.tsx` | **PASS** | — |
| **SRS-05** | Perhitungan Keterlambatan (Grace Period Asia/Jakarta), Denda & Exempt Izin | `lateDetectionEngine.js`, `fineService.ts`, `firestore.rules` | Backend `sprint4PaymentAndLate.test.js` (boundary, 1s late, excused leave, idempotent fine) | **PASS** | — |
| **SRS-06** | Integrasi Midtrans Sandbox + SHA-512 Webhook Idempoten | `paymentServer.js`, `paymentService.ts`, `MidtransCheckoutModal.tsx`, `index.js` | `sprint4PaymentAndLate.test.js` (`createPaymentHttpServer`, SHA-512 webhook) lulus | **PASS** (Unit/HTTP Mock) | Transaksi live ke Midtrans Snap API perlu `MIDTRANS_SERVER_KEY` Sandbox aktif |
| **SRS-07** | Notifikasi & Riwayat Pembayaran Denda + Badges | `useFines.ts`, `app/student/payments.tsx`, `PaymentHistoryList.tsx`, `app/student/_layout.tsx` | Badge unpaid count, filter status tagihan (`Belum Lunas/Lunas/Semua`), Typecheck & lint pass | **PASS** | File mati `paymentPlaceholder.ts` masih ada (tidak dipanggil router) |

---

## D. Complete Bug Report (Terverifikasi)

### Bugs yang Ditemukan & SUDAH DIPERBAIKI pada Audit Ini
1. **[CRITICAL] Bug Peta #1 — Seluruh Marker Gagal Render Jika 1 Lab Tanpa Koordinat (`osmMapHtml.ts` & `LaboratoryMapsView.tsx`):**
   - **Akar Masalah:** `updateMapState()` langsung memanggil `L.circle([lab.latitude, lab.longitude])` & `L.marker(...)` tanpa validasi `isFinite`, sehingga 1 entri korup (`0,0`, `NaN`, atau `undefined`) menghentikan loop `forEach` Leaflet. Panel detail juga memanggil `latitude.toFixed(5)` langsung.
   - **Perbaikan:** Menambahkan `hasValidGeoCoordinates` / `hasValidLabCoordinates` di `mapFilterUtils.ts` serta `isValidCoord` di `osmMapHtml.ts`. Lab tanpa koordinat tetap tampil di daftar dengan lencana `"Tanpa GPS"` & aman di panel detail (`"Koordinat belum diatur"`), sementara pin peta merender semua lab valid.
2. **[HIGH] Bug Peta #2 — Daftar Laboratorium Bawah Tidak Dapat Di-scroll / Diklik & Hanya Chip Horizontal (`LaboratoryMapsView.tsx`):**
   - **Akar Masalah:** Daftar lab sebelumnya hanya berupa horizontal chip strip tipis di atas peta, dan area bawah peta hanya berisi detail 1 lab terpilih yang terhimpit di dalam layout non-scrollable dengan `mapCard` height tetap.
   - **Perbaikan:** Membangun daftar vertikal lengkap kartu laboratorium interaktif tepat di bawah peta di dalam satu `ScrollView` native ber-padding bawah aman (`paddingBottom: 120`) + tombol cepat `"Detail: <Lab> ↓"`, plus mekanisme auto-scroll kartu saat pin peta disentuh.
3. **[HIGH] Bug Peta #3 — Marker Bertumpuk Tidak Dapat Dipilih & Peta Tidak Auto-Fit (`osmMapHtml.ts` & `mapFilterUtils.ts`):**
   - **Akar Masalah:** Lab pada koordinat identik (mis. multi-lantai gedung sama) menumpuk persis dan menutup klik pin terbawah; peta juga terkunci `setView(labs[0], 17)` tanpa `fitBounds`.
   - **Perbaikan:** Implementasi `offsetOverlappingMarkerPoints` (spiral sebar ~13m untuk cluster berkoordinat identik sembari mempertahankan radius lingkaran pada titik asli) + `window.fitAllLabs()` / `map.fitBounds` otomatis saat awal atau ubah filter + tombol FAB `"Semua Pin"`.
4. **[HIGH] Bug Peta #4 — Pencarian & Filter Tidak Memperbarui Pin Peta (`LaboratoryMapsView.tsx`):**
   - **Akar Masalah:** `useEffect` pengirim state ke `WebView` mengirim variabel `laboratories` mentah alih-alih hasil filter, dan search hanya mengecek `name` & `description`. On Web (`Platform.OS === 'web'`), hanya menampilkan placeholder statis.
   - **Perbaikan:** Pencarian kini meliputi `name`, `courseCode`, `courseName`, `locationName`, `description`, serta nama mata kuliah sesi aktif/mendatang. State peta dikirim dari hasil filter + mendukung tombol `Reset`, dan mode Web kini merender `<iframe>` Leaflet interaktif beserta komunikasi `postMessage`.
5. **[MEDIUM] Profil Asprak Menampilkan `'Semua Kelas'` (`src/components/ProfileModal.tsx`):**
   - **Akar Masalah:** Baris `Kelas` mengecek `isAssistant ? 'Semua Kelas'`, tidak membedakan `aslab` vs `asprak` (`assignedClasses`).
   - **Perbaikan:** `aslab` menampilkan `'Semua Kelas & Lab'`, sedangkan `asprak` menampilkan daftar `assignedClasses` terformat (`formatDisplayClass`).
6. **[MEDIUM] Inkonstistensi Visual Legacy & Emoji AI (`LeaveStatusCard.tsx`, `AslabDashboardSection.tsx`, `AssistantView.tsx`, dll.):**
   - **Akar Masalah:** Tersisa warna mocha/coklat/pink/pasir legacy (`mochaDark`, `butterCream`, `sand`, `#6A4F1D`), teks `"✨ Klasifikasi AI"`, dan tab `"Pengajuan Izin"` pada header 4-tab Aslab.
   - **Perbaikan:** Migrasi ke token Cobalt/Teal/Cyan/Emerald/Coral (`studentTokens.ts`), penggantian emoji dengan ikon `Ionicons`, penambahan filter status di `history.tsx`, `leave.tsx`, `AssistantLeaveSection.tsx`, serta label tab `"Perizinan"`.

### Bugs / Keterbatasan Tersisa (Documented Honestly)
7. **[LOW] Format `.xlsx` Belum Didukung di Bulk Insert (`BulkInsertModal.tsx` & `csvBulkUtils.ts`):** SRS Sprint 4 SRS-02 menyebut `CSV/XLSX`; implementasi baru mendukung `.csv` (3 template terpisah).
8. **[LOW] Klasifikasi AI Memakai Modul Sentiment Lokal (`aiService.ts`):** Tidak memanggil HTTP endpoint `EXPO_PUBLIC_AI_API_URL` kategori izin (`Sakit`, `Keperluan Keluarga`, `Kegiatan Akademik`) sebagaimana kontrak dokumen Sprint 2 Section 3B.
9. **[LOW] File Mati Tidak Terpakai (`src/features/student/paymentPlaceholder.ts`):** Residual placeholder sebelum integrasi `useFines.ts`.
10. **[LOW] Drift Versi Patch SDK 58 (`package.json` vs `npx expo-doctor`):** 5 paket (`expo`, `expo-dev-client`, `expo-location`, `expo-notifications`, `expo-router`) berbeda minor/patch terhadap rekomendasi SDK 58 terbaru.

---

## E. Map Feature Audit & Testing Report

### Modul Baru & Modifikasi
1. **`src/features/maps/mapFilterUtils.ts`** — Pure utility module: `hasValidGeoCoordinates`, `hasValidLabCoordinates`, `formatLabCoordinates`, `calculateDistanceMeters`, `buildLaboratoryListItems`, `filterLaboratoryItems`, `resolveSelectedLaboratoryId`, `offsetOverlappingMarkerPoints`, `computeMapBounds`.
2. **`src/features/maps/osmMapHtml.ts`** — Leaflet `1.9.4` template dengan validasi koordinat JS, sanitasi HTML tooltip (`escapeHtml`), pewarnaan status pin (`Dipilih` Cobalt `#2563EB`, `Ada Sesi` Emerald `#059669`, `Tersedia` Teal `#0D9488`, `User` Deep Navy `#0F2744`), `window.fitAllLabs()`, dan dual-bridge `ReactNativeWebView` + Web `window.parent.postMessage`.
3. **`src/features/maps/components/LaboratoryMapsView.tsx`** — Layar peta lengkap untuk Mahasiswa & Asisten (`app/student/maps.tsx` & tab `Peta Lab` di `AssistantView.tsx`).

### Skenario Pengujian Peta (16 Kasus)
| # | Skenario Uji | Metode Verifikasi | Hasil |
|---|---|---|---|
| 1 | 0 laboratorium (kosong) | `computeMapBounds([])` test + `EmptyState` di UI | **PASS** |
| 2 | 1 laboratorium (single pin + `setView`) | `mapFilterUtils.test.ts` (`isSinglePoint === true`) + `osmMapHtml.ts` | **PASS** |
| 3 | 2 laboratorium | `mapFilterUtils.test.ts` (`computeMapBounds`) | **PASS** |
| 4 | Banyak laboratorium (12 lab) + scroll daftar | `mapFilterUtils.test.ts` + single-level `ScrollView` tanpa batasan tinggi sempit | **PASS** |
| 5 | Koordinat bertumpuk / identik (Lab C1 & C2) | `offsetOverlappingMarkerPoints` test (radius sebar ~13m, `clusterSize: 2`) | **PASS** |
| 6 | Koordinat berjauhan (antar kota) | `computeMapBounds` test (`north/south/east/west` envelope valid) | **PASS** |
| 7 | Lab dengan koordinat hilang / `0,0` / `NaN` | `hasValidLabCoordinates` + `formatLabCoordinates` test + lencana `"Tanpa GPS"` | **PASS** |
| 8 | Pencarian berdasarkan Nama Lab | `filterLaboratoryItems` test + review UI | **PASS** |
| 9 | Pencarian berdasarkan Lokasi / Gedung | `filterLaboratoryItems` (`"Gedung B"`) test | **PASS** |
| 10 | Pencarian berdasarkan Kode / Nama Matkul | `filterLaboratoryItems` (`"basdat"`) test | **PASS** |
| 11 | Pencarian tidak ditemukan -> tombol Reset | `filterLaboratoryItems` empty test + `handleResetFilters()` CTA | **PASS** |
| 12 | Filter Mode (`Semua`, `Ada Sesi`, `Tersedia`, `Tanpa GPS`) | `filterLaboratoryItems` test semua 4 mode | **PASS** |
| 13 | Sinkronisasi Klik Peta <-> Daftar Bawah | `SELECT_LAB` handler -> `setSelectedLabId` + `scrollToLabCard` | **VERIFIED IN CODE** (Device UI not run) |
| 14 | Sinkronisasi Klik Kartu Lab -> Fokus Pin & Detail | `handleSelectLab(lab, true)` -> `focusPoint` + `selectedItem` | **VERIFIED IN CODE** (Device UI not run) |
| 15 | Scroll list hingga item terakhir + Detail panel | Single `ScrollView` + `paddingBottom: 120` | **VERIFIED IN CODE** (Device UI not run) |
| 16 | Render Web Browser (`Platform.OS === 'web'`) | `<iframe srcDoc={mapHtml}>` + Metro Web Bundle (`1165 modules`) | **BUNDLE PASS** (Live browser visual check not run) |

---

## F. UI/UX Audit & Design Consistency Report

### Sebelum Audit
- Terdapat percampuran identitas warna LabSync 2.0 (Navy/Cobalt) dengan sisa palet hangat Sprint 1–3 (`#474329` mocha, `#FC75B4` pink pada peta, `#F0E5D6` sand, `#6A4F1D` & `#EEF6EF` di KPI Aslab).
- Tampilan terasa kurang seragam antar halaman Mahasiswa (`index.tsx`, `history.tsx`, `leave.tsx`, `payments.tsx`) dan modal (`ProfileModal.tsx`, `NotificationModal.tsx`, `LeaveStatusCard.tsx`).
- Kurangnya filter cepat pada halaman Riwayat Presensi, Pengajuan Izin (Mahasiswa maupun Asisten), dan kurangnya konteks lokasi pada Peta Lab.

### Sesudah Peningkatan (`studentTokens.ts` & Seluruh Komponen Terkait)
- **Palet Harmonis Kaya Warna namun Profesional:**
  - **Deep Navy (`#0F2744`)** — identitas merek, judul utama, pin posisi pengguna
  - **Cobalt Indigo (`#2563EB`)** — CTA utama (`SCAN QR PRESENSI`, `Dipilih` pada Peta & Tab aktif, tombol review)
  - **Teal & Cyan (`#0D9488`, `#0891B2`, soft `#F0FDFA`/`#ECFEFF`)** — aksen fitur jadwal, Peta Lab, badge jumlah lab, KPI Praktikan/Lab, kalender mingguan
  - **Emerald Green (`#059669`)** — status `ON_TIME`, `ACTIVE`, `PAID`, `APPROVED`, dan pendapatan lunas
  - **Amber Gold (`#D97706`)** — status `LATE`, `PENDING`, `Terjadwal`, peringatan tanpa GPS
  - **Coral Crimson (`#E11D48`)** — `UNPAID`, `REJECTED`, tunggakan, aksi hapus/logout
  - **Latar Off-White (`#F8FAFC`)** & **Kartu Putih/Slate Bersih (`#FFFFFF` / `#F1F5F9`)** menjaga keterbacaan WCAG AA+.
- **File UI/UX yang Diperbarui pada Audit Ini:**
  - `src/features/student/studentTokens.ts`
  - `src/features/maps/osmMapHtml.ts` & `src/features/maps/components/LaboratoryMapsView.tsx`
  - `app/student/_layout.tsx`, `app/student/index.tsx`, `app/student/history.tsx`, `app/student/leave.tsx`, `app/student/payments.tsx`
  - `src/components/Header.tsx`, `src/components/FeedbackToast.tsx`, `src/components/WeeklyCalendarStrip.tsx`, `src/components/ProfileModal.tsx`, `src/components/NotificationModal.tsx`
  - `src/features/student/studentUtils.ts`, `SessionCard.tsx`, `HistoryItem.tsx`, `StudentProfileCard.tsx`, `PaymentHistoryList.tsx`
  - `src/features/leave/components/LeaveStatusCard.tsx`, `AssistantLeaveSection.tsx`
  - `src/features/payment/MidtransCheckoutModal.tsx`, `src/features/aslab/components/AslabDashboardSection.tsx`, `src/screens/AssistantView.tsx`

---

## G. Actionable Recommendations (>= 10 High-Impact Improvements)

1. **Pull-to-Refresh (`RefreshControl`) pada Daftar Jadwal, Riwayat, & Denda:** Memberikan kontrol refresh manual selain listener `onSnapshot` ketika koneksi kampus tidak stabil.
2. **Dukungan Upload & Parsing `.xlsx` di Bulk Insert Aslab (`BulkInsertModal.tsx`):** Memenuhi 100% bunyi SRS-02 Sprint 4 (`CSV/XLSX`) menggunakan parser ringan berbasis JS atau instruksi ekspor Excel ke CSV UTF-8.
3. **Integrasi Klasifikasi AI Kategori Izin Real (`aiService.ts` -> Endpoint Fastify / Gemini / Model Kampus):** Mengembalikan prediksi `Sakit`, `Keperluan Keluarga`, `Kegiatan Akademik` dengan confidence score sesungguhnya alih-alih panjang kata komentar sentiment EDOM.
4. **Simulasi Firebase Emulator Suite dalam CI/CD:** Menambahkan script uji `firestore.rules` dan trigger backend agar keamanan aturan akses teruji otomatis pada setiap Pull Request.
5. **Hapus File Dead-Code (`paymentPlaceholder.ts`) & Bersihkan Sisa Token `mocha*`/`butterCream*` di Modal Form:** Menuntaskan kebersihan `AppModal.tsx`, `AttendanceModal.tsx`, `LeaveRequestModal.tsx`, `SessionFormModal.tsx` dari alias kompatibilitas Sprint 1 agar tim baru tidak memakainya lagi.
6. **Tombol "Arahkan ke Lab" (Deep Link Google Maps / Apple Maps) pada Detail Peta Lab:** Memudahkan praktikan baru mencari gedung praktikum (mis. Gedung E UNDIP) dengan 1 klik menuju aplikasi navigasi luar ruangan.
7. **Pencarian & Filter Kelas Cepat di `AssistantView` (Tab Praktikum):** Membantu Asprak dengan banyak sesi menyaring jadwal berstatus `ACTIVE` / `PENDING` / `CLOSED` secara instan.
8. **Offline Banner & Retry Queue Indikator di Root Layout:** Menampilkan bar non-intrusif bila koneksi internet terputus sebelum mahasiswa mencoba scan QR atau submit izin.
9. **Ekspor Rekap Kehadiran & Laporan Keuangan Aslab ke CSV:** Menambahkan tombol unduh rekap CSV di `AttendanceSummaryModal` dan `AslabDashboardSection` untuk arsip administrasi laboratorium.
10. **Peningkatan Aksesibilitas & Dynamic Font Scaling:** Menambahkan `accessibilityHint` pada tombol FAB Peta, Scanner, dan memastikan `allowFontScaling` aman pada kartu KPI sempit.
11. **Sinkronisasi Versi Paket SDK 58 (`npx expo install --check`):** Menyelaraskan 5 paket minor/patch yang dilaporkan `expo-doctor` pada jendela maintenance terkontrol agar EAS build selalu bersih (`20/20`).
12. **Uji Device End-to-End Berbasis Checklist Fisik:** Menjalankan skenario QR dynamic rotation, Midtrans Snap Sandbox payment callback webhook (`ngrok` / staging URL), dan push notif FCM di Android Dev Client.

---

## H. Verification & Test Execution Results (Post-Final Edit)

Seluruh pemeriksaan berikut dijalankan **setelah edit kode sumber terakhir** pada branch `feat/sprint1-4-qa-map-ui-polish`:

| Perintah Uji | Cakupan | Hasil Terobservasi | Catatan |
|---|---|---|---|
| `npx tsc --noEmit` | Seluruh kode TypeScript (`app/`, `src/`) | **PASS** (Exit 0, 0 error) | Berjalan bersih setelah semua perubahan UI & Peta |
| `npx expo lint` | ESLint + aturan Expo/React Hooks | **PASS** (Exit 0, 0 error/warning) | Dijalankan tanpa sandbox karena akses `.expo/state.json` |
| `npx expo-doctor` | 20 cek kesehatan proyek Expo | **19/20 PASS** (Exit 1, non-fatal warning) | 1 check gagal: 5 paket minor/patch SDK 58 tertinggal (`expo 58.0.26` vs `~58.1.0`, `expo-dev-client`, `expo-location`, `expo-notifications`, `expo-router`) |
| Compiled Frontend Unit Tests (`sprint4Aslab.test.ts`, `qrAttendanceClient.test.ts`, `mapFilterUtils.test.ts`) | Bulk CSV + Aslab Dashboard (5), QR Client Payload & Status (3), Map Validation/Clustering/Bounds/Filter/Sync (5) | **PASS 13/13** (`fail: 0`, `skipped: 0`) | Dikompilasi ketat (`--strict`) ke CommonJS dan dijalankan via `node --test` |
| `npm --prefix local-notification-backend test` | `attendanceQr.test.js` (8), `notificationLogic.test.js` (11), `sprint4PaymentAndLate.test.js` (10) | **PASS 29/29** (`fail: 0`, `skipped: 0`) | Seluruh logika QR security engine, rate limiting, grace period, Midtrans SHA-512 webhook, dan HTTP server lolos |
| `npx expo export --platform android --output-dir .expo-export-check` | Bundling penuh production Android Hermes (`index.js`) | **PASS** (Exit 0, **1572 modules**, bundle `6MB`) | Folder sementara `.expo-export-check` sudah dibersihkan setelah uji |
| `npx expo export --platform web --output-dir .expo-web-check` | Bundling penuh production Web (`index.js` + route chunks) | **PASS** (Exit 0, **1165 modules**, 23 web bundles) | Folder sementara `.expo-web-check` sudah dibersihkan setelah uji |

**Yang BELUM Dapat Diuji pada Environment Audit Ini (`NOT TESTED`):**
- Eksekusi interaktif pada emulator Android/iOS/HP nyata (kamera `expo-camera` scan QR, GPS luar ruangan `expo-location`, interaksi sentuh peta pada perangkat fisik, FCM/Expo Push delivery).
- Koneksi jaringan langsung ke project Firebase Production/Staging dan checkout live Midtrans Snap Sandbox melalui internet publik.

---

## I. Remaining Technical Debt & Known Gaps

1. **Klasifikasi AI (`src/services/aiService.ts`):** Perlu disepakati dengan PM apakah tetap memakai model sentiment lokal atau disambungkan ke endpoint LLM/NLP kategori izin yang sebenarnya.
2. **Parser XLSX (`BulkInsertModal.tsx`):** Saat ini `.xlsx` belum didukung, hanya `.csv`.
3. **Sisa Alias Token Lama:** Beberapa modal minor (`AppModal.tsx`, `AttendanceModal.tsx`, `LeaveRequestModal.tsx`, `SessionFormModal.tsx`, baris sekunder di `NotificationModal.tsx` & `PaymentHistoryList.tsx`) masih me-referensi `colors.mochaDark` (yang sudah di-alias ke `#0F2744` di `studentTokens.ts`), aman secara visual tetapi baiknya dibersihkan bertahap agar token hanya 1 standar.
4. **Dead File:** `src/features/student/paymentPlaceholder.ts` sebaiknya dihapus setelah konfirmasi PM bahwa tidak dibutuhkan sebagai fallback.
5. **Konsolidasi Halaman Aslab:** Tidak adanya `src/screens/AslabView.tsx` tidak menjadi bug fungsional karena sudah terintegrasi rapi di `AssistantView.tsx` (tab `Dashboard`), namun dokumentasi SRS Sprint 4 sebaiknya diperbarui agar cocok dengan arsitektur aktual.

---

## J. Final Production Readiness Verdict

**Verdict: CONDITIONAL READY FOR UAT / STAGING PILOT**

Seluruh fondasi arsitektur Sprint 1–4, mekanisme presensi QR Dinamis + 6 Digit (`LabSync 2.0`), perbaikan kritis fitur **Peta Laboratorium** (validasi koordinat, penyebaran marker bertumpuk, `fitBounds`, Web `iframe` + Mobile `WebView`, pencarian lintas kolom, filter + reset, dan daftar laboratorium bawah peta yang interaktif & dapat di-scroll), serta penyelarasan bahasa desain **Deep Navy · Cobalt · Teal/Cyan · Emerald · Amber · Coral** telah lulus verifikasi statis (`tsc`, `lint`), unit/integration test (`42/42` total test frontend+backend), serta bundling Android & Web (`1572` & `1165` modul).

Sebelum rilis produksi ke seluruh praktikan/asisten:
1. Jalankan 1 siklus **UAT fisik** pada perangkat Android/iOS memakai Development Build (`expo-dev-client` / EAS) terhubung ke `.env` Firebase, Backend URL, dan Midtrans Sandbox.
2. Verifikasi visual tampilan Web (`npm run web`) & Peta Leaflet dengan data Firestore laboratorium asli kampus.
3. Putuskan tindak lanjut PM untuk dukungan `.xlsx` dan endpoint AI kategori izin sebelum Sprint Review final.
