# Sprint 4 — Laporan Integrasi, Code Review & QA (Naufal + Aron)

**Tanggal Integrasi:** 2026-11-29  
**Branch Integrasi:** `integration/sprint4-aron-naufal-qa`  
**Target Branch:** `main` (`origin/main`)

---

## A. Executive Summary

Integrasi pekerjaan Sprint 4 dari **Naufal Dwi Yusmawan** (`feat/sprint4-naufal-fines-midtrans`, SRS-05 & SRS-06) dan **Aron Sorimuda Johanes Pasaribu** (`feat/sprint4-aron-asprak-payment-history`, SRS-04 & SRS-07) telah selesai diaudit, digabungkan secara berurutan ke branch `integration/sprint4-aron-naufal-qa`, diperbaiki pada titik integrasi dan keamanan, diuji secara otomatis, dan siap/diterapkan ke `main`.

- **Status Integrasi:** Berhasil tanpa kehilangan pekerjaan kedua programmer dan tanpa merusak fitur Sprint 1–3.
- **Catatan Dependency Wipin (`SRS-01`, `SRS-02`, `SRS-03`):** Branch Wipin tidak dimasukkan ke dalam merge ini sesuai batasan ruang lingkup. `origin/main` sudah memiliki `laboratoryService.ts` serta kontrak `Laboratory` dasar, dan `src/types/models.ts` telah diperluas secara *backward-compatible* dengan field opsional (`courseCode?`, `gracePeriodMinutes?`, `fineAmount?`, `assistantIds?`, `studentIds?`) sehingga modul Naufal dan Aron berjalan normal tanpa blocker. Namun, fitur UI manajemen lab/bulk insert/dashboard Aslab (`SRS-01`–`SRS-03`) belum termasuk dalam rilis merge ini.

---

## B. Programmer Review

| Programmer | SRS | Review | Merge | Catatan Utama |
| :--- | :--- | :--- | :--- | :--- |
| **Naufal Dwi Yusmawan** | SRS-05, SRS-06 | PASS | Merged (`462edbf`) | Late Detection Engine (`Asia/Jakarta`), idempotency `fineInvoices/${sessionId}_${studentId}`, Midtrans Sandbox Snap & SHA-512 webhook handler aman. Ditambahkan guard `latestOrderId` pada `paymentServer.js` agar webhook order lama tidak menimpa status invoice order baru. |
| **Aron Sorimuda Johanes Pasaribu** | SRS-04, SRS-07 | PASS (setelah wiring integrasi) | Merged (`efd93aa`) | Scoping Asprak pada `AssistantView.tsx`, status `EXCUSED`, navigasi `/student/payments` & deep link notifikasi. `app/student/payments.tsx`, `app/student/_layout.tsx`, dan `PaymentHistoryList.tsx` telah di-wiring dari placeholder ke `useFines()` dan `MidtransCheckoutModal` milik Naufal. |

---

## C. File Changes & Conflict Resolution

### 1. File Baru
- **Dari Naufal:**
  - `local-notification-backend/.env.example`
  - `local-notification-backend/lateDetectionEngine.js`
  - `local-notification-backend/paymentServer.js`
  - `local-notification-backend/test/sprint4PaymentAndLate.test.js`
  - `src/features/payment/MidtransCheckoutModal.tsx`
  - `src/features/payment/index.ts`
  - `src/hooks/useFines.ts`
  - `src/services/fineService.ts`
  - `src/services/paymentService.ts`
- **Dari Aron:**
  - `app/student/payments.tsx`
  - `src/features/student/components/PaymentHistoryList.tsx`
  - `src/features/student/paymentPlaceholder.ts` *(tidak lagi dipakai oleh halaman `payments.tsx` maupun `_layout.tsx` setelah wiring ke `useFines()`)*
- **Laporan Integrasi:**
  - `docs/SPRINT_4_INTEGRATION_REPORT.md`

### 2. File yang Diubah
- **Naufal:** `local-notification-backend/index.js`, `src/context/AppContext.tsx`, `src/services/practicumService.ts`
- **Aron:** `app/(auth)/register.tsx`, `app/_layout.tsx`, `app/student/_layout.tsx`, `src/components/NotificationModal.tsx`, `src/features/assistant/components/AttendanceSummaryModal.tsx`, `src/features/assistant/components/SessionControlModal.tsx`, `src/features/assistant/components/SessionFormModal.tsx`, `src/screens/AssistantView.tsx`, `src/services/notificationService.ts`

### 3. File Overlap & Resolusi Konflik
| File | Penyebab Overlap | Resolusi Semantik |
| :--- | :--- | :--- |
| `src/types/models.ts` | Naufal menambah kontrak `FineInvoice`, `PaymentTransaction`, `UseFinesResult`, `assistantRole`, `assignedLabIds`; Aron menambah `assignedClasses`. | Menggabungkan seluruh kontrak Naufal dan `assignedClasses?: string[]` milik Aron pada `UserProfile`. |
| `src/services/authService.ts` | Naufal menambah `resolveAssistantSubRole`, `assignedLabIds`, `managedCourseCodes`; Aron menambah `assignedClasses` dan rollback Auth jika `setDoc` gagal. | Menggabungkan normalisasi `assistantRole`, `assignedLabIds`, `managedCourseCodes`, `assignedClasses`, serta mempertahankan rollback Auth saat `setDoc` gagal. |
| `firestore.rules` | Naufal menambah `isAslab()`, `isAsprak()`, aturan `fineInvoices` & `paymentTransactions`, serta `laboratories` write hanya `isAslab()`. Aron melonggarkan `users` create untuk `assistantRole == 'asprak'`. | Mengembalikan `isAllowedAssistantEmail()` wajib untuk registrasi `assistant` (mencegah eskalasi hak akses publik) dan mengunci `assistantRole` pada `users` self-update agar Asprak tidak dapat mengubah dirinya menjadi Aslab. |

---

## D. Testing Report

| Pengujian | Hasil | Catatan |
| :--- | :--- | :--- |
| **TypeScript (`npx tsc --noEmit`)** | PASS | 0 error setelah resolusi konflik dan wiring `useFines()` + `MidtransCheckoutModal`. |
| **Expo Lint (`npx expo lint`)** | PASS | 0 error dan 0 warning pada seluruh proyek Expo. |
| **Expo Doctor (`npx expo-doctor`)** | WARN (19/20 PASS) | 1 check gagal karena versi minor/patch `expo` (`58.0.26` vs `~58.1.0`) dan 4 package Expo bawaan `origin/main` (tidak diubah agar tidak mengubah lockfile secara sepihak). |
| **Expo Export (`npx expo export --platform android`)** | PASS | Bundle Android berhasil dibuat (`1380 modules`, output di `dist/`). |
| **Backend Tests (`npm --prefix local-notification-backend test`)** | PASS (21/21) | 17 test bawaan + 4 unit/HTTP test tambahan (idempotency denda, waiver izin `APPROVED`, stale order webhook guard, auth/ownership/409/signature 403) lulus dengan in-memory Firestore mock. |
| **Firebase Rules** | STATIC REVIEW PASS / EMULATOR NOT TESTED | Pemeriksaan statis `firestore.rules` lulus setelah perbaikan celah self-update `assistantRole` dan registrasi `assistant`. Firebase Emulator tidak dijalankan di environment ini. |
| **Fine Calculation (SRS-05)** | PASS (Unit Test) | `parseJakartaSessionStartMs`, boundary `<= toleranceDeadlineMs` (`ON_TIME`), `+1s` (`LATE`), `APPROVED` leave (`EXCUSED`/`WAIVED`), dan anti-duplikasi `${sessionId}_${studentId}` terverifikasi via unit test. |
| **Midtrans & Webhook (SRS-06)** | PASS (Mocked Unit Test) / LIVE SANDBOX NOT TESTED | Verifikasi SHA-512 (`403` jika invalid), mapping status (`settlement`/`capture`/`pending`/`expire`), idempotency transaksi, validasi `studentId === auth.uid`, dan `409` untuk invoice `PAID` lulus pada HTTP server test lokal dengan mock Firestore/Auth. Transaksi ke server Midtrans Sandbox live belum dijalankan karena tidak ada kredensial runtime di repo. |
| **Notification (SRS-07)** | PASS (Static + Unit Test) | Dispatch `PAYMENT_SUCCESS` / `PAYMENT_FAILED` teruji idempoten pada `applyTransactionUpdateIdempotent`; routing deep link `/student/payments` terverifikasi di `app/_layout.tsx` dan `notificationService.ts`. Pengiriman push ke perangkat fisik tidak diuji di environment ini. |
| **Payment History (`app/student/payments.tsx`)** | PASS (Static & Typecheck) / DEVICE UI NOT TESTED | Sudah terhubung ke `useFines()` dan `MidtransCheckoutModal` (menggantikan `paymentPlaceholder`). Verifikasi visual di emulator/perangkat fisik belum dilakukan. |
| **Asprak Session (`AssistantView.tsx`)** | PASS (Static & Typecheck) / DEVICE UI NOT TESTED | Scoping berdasarkan `assignedLabIds` / `assignedClasses` / `assistantId`, status `PENDING -> ACTIVE -> CLOSED`, dan pembatasan menu lab untuk Asprak terverifikasi di kode. |
| **Regression Sprint 1–3** | PASS (Static & Backend Unit Test) | Seluruh 11 unit test logika notifikasi Sprint 3 lulus; `practicumService.ts` mempertahankan validasi lokasi/radius GPS Sprint 3 dan `notificationService.ts` mempertahankan handler Sprint 3. |

---

## E. Security Report

1. **Credential Exposure:** Lulus. `git grep` pada `app/` dan `src/` memastikan tidak ada `MIDTRANS_SERVER_KEY`, `SB-Mid-server`, atau private key yang masuk ke kode client maupun Git.
2. **Firestore Rules (`firestore.rules`):**
   - `fineInvoices`: hanya bisa dibaca pemilik (`studentId == request.auth.uid`) atau asisten; `allow create, update, delete: if false;` untuk client.
   - `paymentTransactions`: hanya bisa dibaca pemilik atau `isAslab()`; Asprak dan client dilarang menulis (`allow create, update, delete: if false;`).
   - `laboratories`: operasi tulis dibatasi hanya untuk `isAslab()`.
   - **Perbaikan Keamanan Integrasi:** Menghapus celah yang mengizinkan siapa saja mendaftar sebagai `assistant` dengan `assistantRole == 'asprak'` tanpa `isAllowedAssistantEmail()`, serta mengunci `assistantRole` pada `users/{userId}` `allow update` agar tidak dapat diubah sendiri oleh user.
3. **Payment & Webhook Security (`paymentServer.js`):**
   - `MIDTRANS_IS_PRODUCTION=false` ditegakkan (`assertSandboxMode()`).
   - `POST /api/payments/create-transaction` memverifikasi Firebase ID Token, kepemilikan invoice (`invoice.studentId === decoded.uid`), dan menolak invoice `PAID`/`WAIVED` dengan HTTP `409`.
   - `POST /api/payments/midtrans-webhook` memverifikasi signature `SHA-512` menggunakan `crypto.timingSafeEqual`, menolak signature palsu dengan HTTP `403`, dan berjalan idempoten di dalam `db.runTransaction()`.

---

## F. Remaining Issues & Next Steps

1. **Integrasi Wipin (`SRS-01`, `SRS-02`, `SRS-03`):** Dashboard Aslab dan Bulk Insert belum termasuk dalam merge ini dan perlu diintegrasikan setelah branch Wipin siap.
2. **UAT Live Environment:** Pengujian end-to-end dengan Firebase Emulator, Midtrans Sandbox API live (dengan `MIDTRANS_SERVER_KEY` di `.env` backend dan tunnel HTTPS), serta perangkat fisik Android/iOS untuk push notification dan WebView Snap masih perlu dijalankan pada tahap UAT.
3. **Expo SDK Patch Alignment:** `npx expo-doctor` mencatat 5 package Expo dengan selisih versi patch/minor bawaan `origin/main` yang dapat diperbarui pada PR pemeliharaan terpisah jika diinginkan.

---

## G. Final Git Information

- **Basis `origin/main` Awal:** `32b7cef`
- **Commit Hash Naufal (`origin/feat/sprint4-naufal-fines-midtrans`):** `462edbf`
- **Commit Hash Aron (`origin/feat/sprint4-aron-asprak-payment-history`):** `efd93aa`
- **Commit Hash Perbaikan Integrasi:** `d967fb2`
- **Backup Branches Lokal:** `backup/pm-main-before-integration`, `backup/pm-naufal-before-integration`, `backup/pm-aron-before-integration`
- **Git Stash PM:** Tetap dipertahankan (`stash@{0}`, `stash@{1}`, `stash@{2}`).
