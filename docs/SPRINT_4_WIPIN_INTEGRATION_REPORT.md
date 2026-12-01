# Sprint 4 — Wipin Integration, Code Audit & QA Report

**Tanggal Integrasi:** 2026-12-01  
**Branch Integrasi:** `integration/sprint4-wipin-qa`  
**Target Branch:** `main` (`origin/main`)

---

## A. Executive Summary

Audit kode menyeluruh, validasi SRS-01 s.d. SRS-03, perbaikan bug integrasi & keamanan, pengujian otomatis, dan penggabungan pekerjaan **Wipin Saputra Poh** (`origin/feat/sprint4-wipin-aslab-management`) ke `main` telah selesai dilakukan.

- **Hasil Audit & Integrasi:** Pekerjaan Wipin sudah berbasis `origin/main` (`fa81b85`, yang telah berisi integrasi Naufal + Aron Sprint 4), sehingga terintegrasi bersih tanpa konflik Git dan kompatibel langsung dengan kontrak `useFines()`, `FineInvoice`, `PaymentTransaction`, serta pembatasan role `aslab` vs `asprak`.
- **Perbaikan Penting Selama QA:** Memperbaiki celah `firestore.rules` yang sebelumnya memblokir Aslab memperbarui `assignedLabIds` milik Asprak (`permission-denied`), memperketat validasi wajib dan anti-duplikasi batch pada `BulkInsertModal`, menambahkan dukungan `fineAmount` opsional dan kompatibilitas lab lama (tanpa `aslabId`) pada `laboratoryService.ts` & `LaboratoryManagementModal.tsx`, serta menambahkan unit test otomatis untuk validasi CSV & agregasi dashboard Aslab.
- **Status Merge:** Lolos pemeriksaan statis, TypeScript, Expo Lint, Expo Android Export, unit test Aslab (`5/5 PASS`), dan unit test backend (`21/21 PASS`); siap/digabungkan ke `main`.

---

## B. Programmer Information

- **Nama:** Wipin Saputra Poh (`stizzyy69` / `wipinsmg@gmail.com`)
- **SRS:** SRS-01 (Manajemen Laboratorium Aslab), SRS-02 (Single & Bulk Insert), SRS-03 (Dashboard Keberlangsungan Laboratorium)
- **Branch Sumber:** `origin/feat/sprint4-wipin-aslab-management`
- **Commit Wipin:** `87379ad` (`feat(aslab): implement lab management, bulk insert csv, and aslab dashboard`)
- **Commit Perbaikan QA:** `9155182` (`fix(aslab): harden bulk CSV validation, Firestore Asprak assignment rules, legacy lab ownership, and add unit tests`)

---

## C. Feature Review

| Fitur | Status | Catatan |
| :--- | :--- | :--- |
| Laboratory Management | PASS | CRUD laboratorium (`courseCode`, `courseName`, `locationName`, `latitude`, `longitude`, `radiusMeters`, `gracePeriodMinutes`, `fineAmount` opsional) tersimpan di Firestore dan menjaga integritas saat lab masih dipakai sesi/anggota. |
| Student Distribution | PASS | Tambah, keluarkan, dan pindahkan praktikan antar-lab satu mata kuliah (`studentIds`), mencegah penugasan ganda per mata kuliah. |
| Assistant Distribution | PASS | Tambah, keluarkan, dan pindahkan Asprak (`assistantIds` + `users/{uid}.assignedLabIds`); `firestore.rules` diperbaiki agar Aslab dapat memperbarui `assignedLabIds` milik Asprak secara terbatas. |
| Single Insert | PASS | Tersedia pada `LaboratoryManagementModal.tsx` untuk Laboratorium (`Tambah Lab`), Praktikan (`Tambah Mahasiswa`), dan Asprak (`Tambah Asprak`). |
| Bulk Insert Laboratory | PASS | Menu dan template terpisah (`template_laboratory_labsync.csv`); validasi kolom wajib (`name`, `courseCode`, `courseName`, `locationName`, `latitude`, `longitude`, `radiusMeters`, `gracePeriodMinutes`) dan anti-duplikasi ditambahkan di `csvBulkUtils.ts`. |
| Bulk Insert Student | PASS | Menu dan template terpisah (`template_student_labsync.csv`); mencocokkan `nim`/`email`/`uid` student dan menolak duplikasi satu mata kuliah maupun duplikasi dalam batch CSV. |
| Bulk Insert Assistant | PASS | Menu dan template terpisah (`template_asprak_labsync.csv`); memastikan akun ber-role `assistant` dengan `assistantRole == 'asprak'` dan mencegah duplikasi penugasan. |
| Template Download | PASS | 3 template CSV terpisah (Web download via `Blob`, mobile via `Share.share`). Catatan: hanya format `.csv` yang didukung (bukan `.xlsx`). |
| Preview & Validation | PASS | Tidak menulis langsung ke Firestore saat unggah file; seluruh baris masuk daftar review *scrollable* dengan pesan error spesifik per baris dan edit inline. |
| Accept/Deny | PASS | Setiap baris memiliki tombol `Accept` (diblokir bila masih ada error validasi) dan `Deny`; hanya baris `accepted` yang disimpan saat menekan tombol simpan final. |
| Aslab Dashboard | PASS | Menampilkan metrik lab/praktikan/Asprak, status lab (`ACTIVE`/`UPCOMING`/`IDLE`), sesi berlangsung & berikutnya, riwayat sesi, serta filter periode Harian/Mingguan/Bulanan zona `Asia/Jakarta` (`dashboardUtils.ts`). |
| Financial History | PASS | Terintegrasi langsung dengan kontrak `useFines()` milik Naufal (`fineInvoices` & `paymentTransactions`), memisahkan nominal `PAID` vs tertunggak (`UNPAID`/`PENDING`/`FAILED`) serta status transaksi Midtrans. |

---

## D. Git Integration

- **Branch Sumber:** `origin/feat/sprint4-wipin-aslab-management` (`87379ad`)
- **Basis `origin/main` Sebelum Integrasi:** `fa81b85`
- **Branch Backup Lokal:** `backup/pm-main-before-wipin-integration`, `backup/pm-wipin-before-integration`
- **Branch Integrasi:** `integration/sprint4-wipin-qa`
- **File Baru:**
  - `src/features/aslab/components/AslabDashboardSection.tsx`
  - `src/features/aslab/utils/dashboardUtils.ts`
  - `src/features/aslab/utils/csvBulkUtils.ts` *(ekstraksi & penguatan validasi QA)*
  - `src/features/aslab/__tests__/sprint4Aslab.test.ts` *(unit test QA)*
  - `src/features/assistant/components/BulkInsertModal.tsx`
  - `docs/SPRINT_4_WIPIN_INTEGRATION_REPORT.md`
- **File Diubah:**
  - `src/services/laboratoryService.ts`
  - `src/hooks/useLaboratories.ts`
  - `src/features/assistant/components/LaboratoryManagementModal.tsx`
  - `src/screens/AssistantView.tsx`
  - `firestore.rules` *(perbaikan QA aturan update `assignedLabIds` Asprak)*
- **File Dihapus:** Tidak ada.
- **Conflict yang Ditemukan:** Tidak ada konflik Git saat merge `origin/feat/sprint4-wipin-aslab-management` ke `integration/sprint4-wipin-qa` karena Wipin sudah melakukan rebase/merge di atas `fa81b85`.

---

## E. Testing Report

| Test | Status | Catatan |
| :--- | :--- | :--- |
| `npm ci` | PASS | Dependensi root & `local-notification-backend` sudah terpasang konsisten dengan `package-lock.json`. |
| TypeScript (`npx tsc --noEmit`) | PASS | 0 error setelah seluruh perbaikan QA dan penambahan unit test. |
| Expo Lint (`npx expo lint`) | PASS | 0 error, 0 warning. |
| Expo Doctor (`npx expo-doctor`) | WARN (19/20 PASS) | 1 check gagal karena selisih versi minor/patch pada 5 package Expo bawaan `origin/main` (`expo` `58.0.26` vs `~58.1.0`), tidak diubah agar lockfile tetap stabil. |
| Expo Export (`npx expo export --platform android`) | PASS | Bundling Android berhasil (`1402 modules`). |
| Unit Test (Aslab & Backend) | PASS (5/5 + 21/21) | 5 unit test `sprint4Aslab.test.ts` (template CSV, parser BOM/CRLF/quotes, validasi lab/student/asprak, anti-duplikasi batch, agregasi dashboard & keuangan WIB) + 21 unit test backend lulus. |
| Firebase Rules | STATIC AUDIT PASS / EMULATOR NOT TESTED | Aturan `laboratories` (`isAslab()`) dan `users` (`assignedLabIds` hanya untuk Aslab terhadap Asprak) diverifikasi secara statis; Firebase Emulator tidak tersedia di environment ini. |
| CRUD Laboratory | PASS (Code & Validation Audit) | Validasi input, duplikasi, dan relasi sesi/anggota diverifikasi di kode; uji UI live Firestore memerlukan perangkat/emulator. |
| Student Assignment | PASS (Code & Validation Audit) | Satu lab per mata kuliah (`courseCode`) dan pemindahan batch diverifikasi di `laboratoryService.ts` & `LaboratoryManagementModal.tsx`. |
| Assistant Assignment | PASS (Code & Rules Fix) | Perbaikan `firestore.rules` memastikan `writeBatch` ke `laboratories.assistantIds` & `users.assignedLabIds` konsisten. |
| Bulk Import | PASS (Unit Test + Static Audit) | Parser CSV, 3 template terpisah, review list, edit inline, Accept/Deny, dan deteksi duplikasi teruji lewat unit test `csvBulkUtils`. |
| Dashboard | PASS (Unit Test + Static Audit) | Filter Harian/Mingguan/Bulanan `Asia/Jakarta` & status lab teruji via `sprint4Aslab.test.ts`. |
| Financial History | PASS (Unit Test + Static Audit) | Terhubung ke `useFines()` tanpa sumber keuangan duplikat; pemisahan `PAID`/`UNPAID`/`PENDING`/`FAILED`/`WAIVED` teruji. |
| Role Authorization | PASS (Static Audit) | Tab Dashboard, Kelola Lab, dan Bulk Insert disembunyikan untuk Asprak/Student di `AssistantView.tsx` & dibatasi di `firestore.rules` (`isAslab()`). |
| Regression Test | PASS (Typecheck, Lint, Bundle & Backend Tests) | Sprint 1–3 (`authService`, `practicumService`, `leaveService`, `notificationService`, `maps`) tetap kompatibel dan lolos build/lint/backend tests. |
| Security Audit | PASS | Tidak ada secret/Server Key di client; `users` update oleh Aslab dikunci hanya boleh mengubah `assignedLabIds` & `updatedAt` pada akun `asprak`. |
| UI/UX | PASS (Code Review) / DEVICE NOT TESTED | Layout overflow pada header filter `AslabDashboardSection` sudah diperbaiki (`flex: 1`); pengujian visual di emulator/perangkat fisik belum dijalankan. |

---

## F. Remaining Issues

1. **Pengujian Runtime Perangkat & Firebase Emulator:** Pengujian UI interaktif pada perangkat Android/iOS (termasuk `DocumentPicker` CSV di perangkat fisik, `Share.share` template, dan Firebase Emulator Rules Unit Test) belum dijalankan pada sesi ini.
2. **Dukungan Format File `.xlsx`:** Sesuai implementasi Wipin, `BulkInsertModal.tsx` mendukung format `.csv` (template CSV). Jika tim mewajibkan impor `.xlsx` di rilis mendatang, diperlukan penambahan parser spreadsheet (misal `xlsx`).
3. **Expo SDK Patch Alignment:** 5 package Expo bawaan `origin/main` masih di versi patch sebelumnya (tercatat oleh `expo-doctor`).

---

## G. Final Status

**PASS WITH LIMITATIONS** — Seluruh kode SRS-01, SRS-02, dan SRS-03 dari Wipin telah diaudit, diperbaiki pada celah keamanan/validasi kritis, lolos TypeScript, Expo Lint, Expo Export Android, dan seluruh unit test (`5/5` Aslab + `21/21` backend), dengan keterbatasan pengujian visual/emulator live yang belum dijalankan di environment ini.
