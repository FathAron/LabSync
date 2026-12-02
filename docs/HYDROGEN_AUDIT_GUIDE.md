# LabSync — Actor-Based Audit Guide & Prompt (Gemini 4 Hydrogen High)

> **Target Model:** Gemini 4 Hydrogen (High)  
> **Pendekatan Audit:** *Actor-Driven End-to-End Verification* — menelusuri setiap alur pengguna secara menyeluruh dari UI -> State/Hook -> Service -> Backend/Security Rules, memverifikasi konsistensi penamaan/kontrak data, serta menguji kesehatan teknis repositori secara objektif.

---

## 1. Prompt Siap Pakai untuk Gemini 4 Hydrogen (High)

Salin dan gunakan prompt ini saat memulai sesi audit dengan **Gemini 4 Hydrogen (High)**:

```text
Lakukan audit teknis, fungsional, keamanan, dan konsistensi menyeluruh pada repositori LabSync berdasarkan panduan di `docs/HYDROGEN_AUDIT_GUIDE.md`.

Fokus & Cara Kerja:
1. Audit berbasis AKTOR (Guest/Auth, Praktikan, Asprak, Aslab, dan Sistem/Backend) — pastikan setiap fitur benar-benar berjalan end-to-end dari UI, hook/context, service, hingga backend/Firestore rules, bukan sekadar ada di file.
2. Audit KONSISTENSI PENAMAAN & KONTRAK — cek keselarasan istilah UI (Bahasa Indonesia), nama rute/komponen/fungsi, tipe TypeScript (`src/types/models.ts`), field Firestore/API, dan security rules.
3. Audit KUALITAS UMUM — verifikasi keamanan & otorisasi (UI vs rules vs backend), integritas data & konkurensi, penanganan error/edge case, UX/tema/responsivitas, dead code, serta jalankan seluruh pengecekan teknis (`npx tsc --noEmit`, `npx expo lint`, `npx expo-doctor`, unit test frontend & backend, dan export sanity check bila memungkinkan).
4. Evidence-First & Independent — jangan jadikan laporan audit lama di `docs/LABSYNC_*` sebagai kebenaran; verifikasi langsung dari kode aktual dan output tool yang kamu jalankan, lalu catat bila ada perbedaan/regresi terhadap laporan lama atau SRS Sprint 1–4 + `docs/ATTENDANCE_QR_FLOW.md`.
5. Mode Audit: Lakukan inspeksi read-only terlebih dahulu (jangan mengubah kode aplikasi sebelum diminta), lalu sajikan laporan sesuai struktur di Bagian 6 `docs/HYDROGEN_AUDIT_GUIDE.md`.
```

---

## 2. Prinsip Audit untuk Hydrogen (High)

Hydrogen (High) kuat dalam penalaran lintas-file dan sintesis arsitektur. Agar hasil audit tajam, dalam, dan bebas *false positive*:

1. **Trace End-to-End, Jangan Cuma Baca Daftar File:** Untuk setiap fitur aktor, telusuri rantai lengkapnya: `app/**` (screen/route) -> `src/features/**` & `src/hooks/**` -> `src/services/**` -> `firestore.rules` / `storage.rules` / `local-notification-backend/**` / `backend-ai/**`.
2. **Bedakan "Ada Kodenya" vs "Berfungsi Benar":** Cek apakah tombol benar-benar terhubung ke handler aktif, apakah modal/form memanggil service yang tepat, apakah state ter-update real-time, dan apakah error/loading/empty state ditangani tanpa pesan sukses palsu.
3. **Waspadai Drift Antar-Sprint:** Aplikasi ini berevolusi dari Sprint 1 (in-memory + role switcher) -> Sprint 2 (Firebase Auth + Leave + AI) -> Sprint 3 (GPS Geofence + Maps + Push Notif) -> Sprint 4 (Aslab/Asprak + Bulk CSV + Late/Fine + Midtrans) -> LabSync 2.0 (Dynamic QR + 6-Digit Attendance). Perhatikan sisa-sisa artefak lama, alias field kompatibilitas, atau perubahan terbaru (mis. `app.json`, tema palet warna, tab hiding di Expo Router, dan guard native modules).
4. **Pisahkan Fakta Terverifikasi vs Limitasi Environment:** Jika sebuah alur membutuhkan Firebase live, Midtrans Sandbox key aktif, atau perangkat fisik (kamera/GPS/push token), uji sebatas logika + unit test + kontrak kode, lalu tandai eksplisit sebagai `BLOCKED_LIVE_ENV` alih-alih menebak.

---

## 3. Lensa Audit Lintas Aktor

Setiap aktor pada Bagian 4 wajib dievaluasi melalui **3 lensa utama** berikut:

### Lensa A — Keberjalanan Fitur (*Functional & Flow Integrity*)
- Apakah alur utama aktor berjalan mulus dari awal sampai akhir?
- Bagaimana perilaku saat kondisi non-ideal: izin perangkat ditolak, GPS mati/tidak akurat, offline/timeout, input invalid, duplikasi aksi (double tap / double attendance / double fine), atau sesi `PENDING`/`CLOSED`?
- Apakah ada fitur dari SRS Sprint 1–4 atau `ATTENDANCE_QR_FLOW.md` yang masih setengah jadi, di-hardcode, atau terputus antar-komponen?

### Lensa B — Konsistensi Penamaan & Kontrak Data (*Naming & Schema Consistency*)
- **Terminologi UI:** Konsistensi istilah untuk pengguna (`Praktikan` vs `Mahasiswa`, `Asprak` vs `Asisten`, `Aslab`, status `Menunggu`/`Disetujui`/`Ditolak`, `Tepat Waktu`/`Terlambat`/`Izin`, `Belum Lunas`/`Lunas`), serta konsistensi bahasa (Indonesia vs Inggris bocor di UI).
- **Penamaan Kode & Rute:** Kesesuaian nama route di `app/`, nama screen/component di `src/`, nama hook/service, dan penamaan variabel/fungsi agar tidak menyesatkan.
- **Kontrak Schema & Alias:** Audit field yang memiliki banyak alias atau potensi mismatch antara `src/types/models.ts`, service frontend, backend Node.js, dan `firestore.rules`:
  - Contoh area kritis: `uid` vs `id`, `className` vs `class` vs `classCode` vs `targetClassCode` vs `targetClassName` vs `mainClass` vs `groupCode`, `assignedClasses` vs `assignedLabIds`, `assistantRole` (`aslab` | `asprak`), `laboratoryId`, `attendanceStatus` vs `status`.

### Lensa C — Audit Teknis, Keamanan & UX Umum (*Engineering Quality*)
- **Keamanan & Otorisasi:** Apakah pembatasan di UI juga ditegakkan di `firestore.rules`, `storage.rules`, dan endpoint backend? Cek risiko privilege escalation, IDOR, manipulasi timestamp/status dari client, kebocoran API key/secret, atau whitelist hardcoded.
- **Konkurensi & Integritas Data:** Idempotensi dokumen `${sessionId}_${studentId}`, transaksi atomik denda & presensi, replay webhook pembayaran, serta konsistensi zona waktu `Asia/Jakarta`.
- **UI/UX & Responsivitas:** Flexbox di mobile & web (`CONTENT_MAX_WIDTH`, `SafeAreaInsets`), konsistensi palet tema (`src/styles/theme.ts`, `src/features/student/studentTokens.ts`), kontras teks, serta tab bar/navigasi Expo Router.
- **Kebersihan Kode & Build:** Dead code / file yatim (mis. `App.js`, `paymentPlaceholder.ts`, atau komponen lama), duplikasi logika, error swallowing, serta hasil nyata `tsc`, `expo lint`, `expo-doctor`, unit tests, dan bundle export.

---

## 4. Ruang Lingkup Audit Per Aktor

### Aktor 0: Guest / Pengguna Belum Terautentikasi & App Shell
**Area Kode:** `app/_layout.tsx`, `app/index.tsx`, `app/+not-found.tsx`, `app/(auth)/*`, `src/context/AppContext.tsx`, `src/services/authService.ts`, `src/services/firebaseConfig.ts`, `src/utils/safeExpoModules.ts`, `src/components/Header.tsx`, `src/components/FeedbackToast.tsx`, `src/components/ProfileModal.tsx`.

**Yang Harus Diverifikasi:**
1. Alur startup, proteksi `safeExpoModules.ts` terhadap crash modul native opsional, dan loading state saat cek sesi Firebase Auth.
2. Alur `welcome` -> `login` -> `register` -> `forgot-password` -> redirect otomatis berdasarkan `role` (`student` ke `/student`, `assistant` ke `/assistant`).
3. Validasi input form auth, rollback jika pembuatan profil Firestore gagal setelah `createUserWithEmailAndPassword`, serta perilaku whitelist pendaftaran asisten di `firestore.rules` vs opsi role di UI register.
4. Konsistensi profil user & logout di `Header.tsx` / `ProfileModal.tsx` (termasuk tampilan role `Praktikan`, `Asprak`, dan `Aslab`).

---

### Aktor 1: Praktikan (`role: 'student'`)
**Area Kode:** `app/student/_layout.tsx`, `app/student/index.tsx`, `app/student/scanner.tsx`, `app/student/attendance.tsx`, `app/student/history.tsx`, `app/student/leave.tsx`, `app/student/maps.tsx`, `app/student/payments.tsx`, `src/features/student/*`, `src/features/attendance/*`, `src/features/leave/*`, `src/features/maps/*`, `src/features/payment/*`, `src/hooks/*`, `src/services/*`.

**Yang Harus Diverifikasi:**
1. **Navigasi & Tab Bar (`app/student/_layout.tsx`):** Pastikan tab yang tersembunyi (`attendance`, `scanner`) benar-benar tidak muncul di tab bar namun tetap bisa diakses via navigasi/deep-link, serta badge jumlah tagihan belum lunas & izin pending akurat.
2. **Jadwal Praktikum (`index.tsx`):** Filter sesi spesifik sesuai kelas mahasiswa (`className`/`classCode` matching di `classUtils.ts` & `useStudentModule.ts`), status sesi real-time, kalender mingguan, dan penarikan data lab/asprak.
3. **Presensi QR & Kode 6 Digit (`scanner.tsx`, `attendance.tsx`, `attendanceQrService.ts`):**
   - Scan QR (`labsync://attendance?v=2&s=...&t=...`) dan input manual 6 digit (`verify -> confirm sheet -> submit`).
   - Sinkronisasi pengecekan lokasi/geofence (`locationService.ts`, `geofenceErrors.ts`), penolakan sesi `PENDING`/`CLOSED`, pencegahan presensi ganda, serta tampilan hasil (`ON_TIME`, `LATE`, `EXCUSED`).
   - Cek apakah `AttendanceModal.tsx` lama masih dipakai atau sudah tergantikan/konflik dengan flow baru.
4. **Riwayat Kehadiran (`history.tsx`):** Kesesuaian status (`Hadir`/`Tepat Waktu`, `Terlambat` + `lateMinutes`, `Izin`/`EXCUSED`), filter status, dan empty state.
5. **Pengajuan Izin (`leave.tsx`, `LeaveRequestModal.tsx`, `LeaveStatusCard.tsx`):** Validasi alasan, upload lampiran (PDF/JPG/PNG via `storageService.ts`), pemanggilan klasifikasi AI (`aiService.ts`) tanpa memblokir submit bila AI down, pencegahan izin ganda pada sesi sama, dan tampilan status + catatan asisten.
6. **Peta Laboratorium (`maps.tsx`, `LaboratoryMapsView.tsx`, `osmMapHtml.ts`, `mapFilterUtils.ts`, `labActivityUtils.ts`):** Render peta di Mobile (`WebView`) dan Web (`iframe`), marker lab & posisi user, penanganan koordinat kosong/bertumpuk, filter/pencarian, dan akurasi aktivitas lab (*sedang berlangsung* & *berikutnya*).
7. **Denda & Pembayaran (`payments.tsx`, `MidtransCheckoutModal.tsx`, `PaymentHistoryList.tsx`, `useFines.ts`):** Daftar tagihan `UNPAID`/`PENDING`/`PAID`, inisiasi checkout Midtrans Sandbox, pembaruan status pasca pembayaran, riwayat pembayaran persisten, dan badge.

---

### Aktor 2: Asisten Praktikum (`role: 'assistant'`, `assistantRole: 'asprak'`)
**Area Kode:** `app/assistant/_layout.tsx`, `app/assistant/index.tsx`, `app/assistant/qr/[sessionId].tsx`, `src/screens/AssistantView.tsx`, `src/features/assistant/components/*`, `src/features/attendance/components/AssistantQrSessionView.tsx`, `src/features/leave/components/AssistantLeaveSection.tsx`, `LeaveReviewModal.tsx`.

**Yang Harus Diverifikasi:**
1. **Scoping Penugasan (`assignedClasses` / `assignedLabIds`):** Apakah Asprak hanya melihat & mengelola sesi/kelas/izin yang menjadi tanggung jawabnya? Apakah ada kebocoran data lintas kelas di UI atau celah mutasi di `firestore.rules`?
2. **Pembatasan Kewenangan vs Aslab:** Pastikan Asprak **tidak dapat** mengakses CRUD laboratorium global, single/bulk insert praktikan/asprak/lab, pemindahan anggota antar lab, maupun dashboard keuangan Aslab (baik di UI maupun di `firestore.rules`).
3. **Siklus Sesi & Proyektor QR (`AssistantView.tsx`, `SessionControlModal.tsx`, `qr/[sessionId].tsx`):**
   - Buka sesi (`PENDING -> ACTIVE`), tampilkan QR dinamis (auto-refresh ~60s) + kode manual 6 digit + countdown + regenerate.
   - Rekap kehadiran real-time (Tepat Waktu, Terlambat, Izin, Belum Hadir) dan tutup sesi (`ACTIVE -> CLOSED`) yang langsung merevokasi token QR/kode manual.
4. **Keputusan Pengajuan Izin (`AssistantLeaveSection.tsx`, `LeaveReviewModal.tsx`):** Tampilan hasil prediksi AI sebagai informasi pendukung, input catatan review, tombol Terima/Tolak, serta integrasi status `APPROVED` menjadi `EXCUSED` (bebas denda keterlambatan).

---

### Aktor 3: Asisten Laboratorium (`role: 'assistant'`, `assistantRole: 'aslab'`)
**Area Kode:** `src/screens/AssistantView.tsx`, `AslabDashboardSection.tsx`, `dashboardUtils.ts`, `LaboratoryManagementModal.tsx`, `LabGeofenceMapPreview.tsx`, `BulkInsertModal.tsx`, `csvBulkUtils.ts`, `ClassManagementModal.tsx`.

**Yang Harus Diverifikasi:**
1. **Manajemen Laboratorium (`LaboratoryManagementModal.tsx`, `laboratoryService.ts`):** CRUD laboratorium (multi-lab per `courseCode`), validasi koordinat `latitude`/`longitude`, `radiusMeters > 0`, `gracePeriodMinutes >= 0`, `fineAmount`, serta proteksi integritas saat menghapus lab yang masih terhubung ke sesi.
2. **Distribusi & Pemindahan Anggota:** Tambah dan pindah Praktikan maupun Asprak antar-laboratorium tanpa memindahkan jadwal sesi; pastikan perubahan sinkron antara dokumen `laboratories` dan `users` (`assignedLabIds`/`assignedClasses`).
3. **Single Insert & 3 Bulk Insert (`BulkInsertModal.tsx`, `csvBulkUtils.ts`):**
   - Verifikasi 3 alur & template unduhan terpisah (Laboratorium, Praktikan, Asprak).
   - Verifikasi tahap *review list* scrollable: penandaan error per baris, edit inline, Accept/Deny sebelum simpan ke Firestore.
   - Cek dukungan format `.csv` vs `.xlsx` terhadap spesifikasi SRS Sprint 4.
4. **Dashboard Keberlangsungan Lab (`AslabDashboardSection.tsx`, `dashboardUtils.ts`):** Akurasi metrik total lab/praktikan/asprak, status aktivitas lab, filter **Harian / Mingguan / Bulanan** dengan zona waktu `Asia/Jakarta`, dan konsistensi ringkasan keuangan denda terhadap `fineInvoices` (`PAID`).

---

### Aktor 4: Sistem, Backend Services & Infrastruktur
**Area Kode:** `firestore.rules`, `storage.rules`, `local-notification-backend/*`, `backend-ai/*`, `model-edom/*`, `package.json`, `app.json`, `eas.json`, `.env.example`, `src/utils/backendUrl.ts`, `src/utils/urlRewrite.ts`, `src/utils/contextualError.ts`.

**Yang Harus Diverifikasi:**
1. **Security Rules (`firestore.rules`, `storage.rules`):**
   - Koleksi sensitif (`attendance`, `attendanceChallenges`, `fineInvoices`, `paymentTransactions`): pastikan client tidak bisa memalsukan status kehadiran, nominal denda, atau status `PAID`.
   - Cek aturan update `users/{userId}` oleh `isSelf(userId)` — pastikan user tidak bisa memodifikasi field otorisasi miliknya sendiri (mis. `assignedClasses`, `assignedLabIds`, `className` jika tidak semestinya) atau eskalasi role.
   - Cek scoping Asprak pada koleksi `sessions`, `classes`, `leaveRequests`.
2. **Backend Presensi (`attendanceServer.js`, `attendanceEngine.js`):**
   - Token QR kriptografis tanpa PII, TTL 60s + overlap 15s (`previousQrToken`), revokasi saat `CLOSED`.
   - Rate limiting brute-force pada kode 6 digit.
   - Transaksi atomik `${sessionId}_${uid}` + pembuatan `fineInvoices` atomik jika `LATE`.
3. **Late Detection & Payment (`lateDetectionEngine.js`, `paymentServer.js`):**
   - Perhitungan batas *grace period* di `Asia/Jakarta`, pengecualian `APPROVED` leave (`EXCUSED`), anti-duplikasi invoice.
   - Pembuatan transaksi Midtrans Sandbox dan verifikasi signature SHA-512 webhook yang idempoten.
4. **Push Notification (`local-notification-backend/index.js`, `notificationLogic.js`, `notificationService.ts`):** Trigger saat sesi dibuka, jadwal berubah, izin diputuskan, dan tagihan/pembayaran; non-blocking jika notif gagal; deep-link handling saat notif ditekan.
5. **AI Classification (`src/services/aiService.ts` vs `backend-ai/server.js` vs `model-edom/sentiment.js`):** Cek implementasi aktual mana yang aktif dipakai, kesesuaian format request/response (`EXPO_PUBLIC_AI_API_URL`), keamanan API key, dan perilaku fallback.
6. **Konfigurasi Expo & Kebersihan Repo:** Cek `app.json` (termasuk perubahan lokal yang belum di-commit), permissions Android/iOS, `backendUrl.ts` / `.env.example` (apakah aman untuk perangkat fisik / emulator / web), serta keberadaan dead code.

---

## 5. Dokumen Referensi Utama di Repositori
Gunakan dokumen berikut sebagai pembanding (*baseline*), bukan asumsi kebenaran:
- **Spesifikasi Sprint:** `docs/SRS_SPRINT_1.md`, `docs/SPRINT_2_TASK_DIVISION.md`, `docs/SPRINT_2_MODELS_API_AND_AUTH.md`, `docs/SPRINT_2_RULES_AND_BOUNDARIES.md`, `docs/SRS_SPRINT_3.md`, `docs/SPRINT_3_MODELS_AND_INTEGRATION.md`, `docs/SRS_SPRINT_4.md`, `docs/SPRINT_4_MODELS_API_AND_PAYMENT.md`, `docs/SPRINT_4_RULES_AND_BOUNDARIES.md`, `docs/SPRINT_4_ACCEPTANCE_TEST.md`, `docs/ATTENDANCE_QR_FLOW.md`.
- **Audit Sebelumnya (untuk cek delta/regresi):** `docs/LABSYNC_SPRINT_1_4_FULL_AUDIT_REPORT.md`, `docs/LABSYNC_MISSING_REQUIREMENTS.md`, `docs/LABSYNC_DEFECT_REGISTER.md`, `docs/LABSYNC_FINAL_READINESS.md`.

---

## 6. Format Laporan Akhir Audit

Sajikan laporan akhir dalam struktur yang ringkas, tajam, dan berbasis bukti:

1. **Executive Verdict & Skor Kesiapan** — Status (`READY` / `CONDITIONAL READY` / `NOT READY`) + ringkasan kondisi per aktor & infrastruktur.
2. **Hasil Eksekusi Check & Test** — Output aktual `npx tsc --noEmit`, `npx expo lint`, `npx expo-doctor`, unit test frontend & backend, serta export bundle (bila dijalankan).
3. **Laporan Audit Per Aktor** — Untuk setiap aktor (`Guest/Auth`, `Praktikan`, `Asprak`, `Aslab`, `Sistem/Backend`):
   - Ringkasan keberjalanan fitur (alur mana yang solid, parsial, atau rusak/terblokir env).
   - Temuan spesifik (bug, celah keamanan, edge case) dengan `file:line`.
4. **Audit Konsistensi Penamaan & Kontrak** — Tabel temuan mismatch penamaan UI, simbol kode, tipe data, atau field Firestore/API beserta dampaknya.
5. **Daftar Temuan Terprioritas (`CRITICAL` / `HIGH` / `MEDIUM` / `LOW`)** — Akar masalah, dampak, dan rekomendasi perbaikan konkret (termasuk perubahan/regresi dibanding audit sebelumnya).
6. **Rencana Tindak Lanjut** — Kelompokkan menjadi *Must-Fix Now*, *Should-Fix Before Demo/UAT*, dan *Live Device Verification Checklist*.
