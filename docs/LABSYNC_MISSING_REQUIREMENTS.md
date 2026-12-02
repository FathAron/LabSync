# LABSYNC — MISSING & PARTIAL REQUIREMENTS REPORT (UPDATED `b9db99a`)

> **Tanggal Pembaruan:** 2 Desember 2026 (`HEAD` `b9db99a`)  
> **Acuan:** `docs/SRS_SPRINT_1.md`, `docs/SPRINT_2_MODELS_API_AND_AUTH.md`, `docs/SPRINT_2_TASK_DIVISION.md`, `docs/SRS_SPRINT_3.md`, `docs/SRS_SPRINT_4.md`, `docs/ATTENDANCE_QR_FLOW.md`

---

## Ringkasan Gap terhadap Spesifikasi Resmi

Tidak ada fitur inti utama yang hilang total (`0 NOT IMPLEMENTED`). Namun, pada audit Hydrogen terhadap `main` (`b9db99a`) ditemukan **6 kesenjangan implementasi / keamanan parsial (`PARTIAL`)** dan **1 penyesuaian arsitektur struktural** dibanding dokumen SRS awal, serta beberapa skenario live hardware/cloud yang masih `BLOCKED_LIVE_ENV`:

| ID | Sprint & SRS | Requirement Resmi | Kondisi Aktual di Codebase (`b9db99a`) | Dampak | Rekomendasi Tindak Lanjut |
|---|---|---|---|---|---|
| **GAP-01** | **Sprint 2 — SRS-11** (`SPRINT_2_MODELS_API_AND_AUTH.md` Sec 3B) | Integrasi API AI eksternal (`POST EXPO_PUBLIC_AI_API_URL`) untuk memprediksi kategori alasan izin (`Sakit`, `Keperluan Keluarga`, `Kegiatan Akademik`, confidence `0.0 - 1.0`). | `aiService.ts` kini memanggil `EXPO_PUBLIC_AI_API_URL` dengan Bearer Firebase ID token & timeout 4,5 detik serta otomatis fallback mulus ke `leaveAiClassifier.ts` (`Sakit / Kesehatan`, `Keperluan Keluarga`, `Kegiatan Akademik / Dinas`, `Kendala Transportasi / Teknis`) + `model-edom`. Tersisa `backend-ai/server.js` yang belum memverifikasi Bearer token (`firebase-admin` belum terpasang di `backend-ai/package.json`). | Kategori & fallback klien berfungsi penuh; endpoint `backend-ai/server.js` masih terbuka jika dipublikasikan langsung ke internet. | Tambahkan middleware verifikasi token `firebase-admin` di `backend-ai/server.js` sebelum deploy publik. |
| **GAP-02** | **Sprint 4 — SRS-02** (`SRS_SPRINT_4.md` & `SPRINT_4_TASK_DIVISION.md`) | Single Insert & 3 Bulk Insert mendukung unggah file format **CSV atau XLSX** untuk Laboratorium, Praktikan, dan Asprak. | `BulkInsertModal.tsx` + `csvBulkUtils.ts` mendukung unggah & 3 template **`.csv` saja** dengan review list Edit/Accept/Deny. File `.xlsx` biner belum diparsing, dan Single Insert anggota di `LaboratoryManagementModal.tsx` hanya memilih akun yang sudah terdaftar di `users`. | Aslab yang mengunggah `.xlsx` langsung harus menyimpannya ke `.csv` terlebih dahulu, dan pembuatan akun baru tetap melalui registrasi. | Tambahkan parser XLSX ringan atau sahkan format `.csv` UTF-8 + alur Single Insert di SRS final. |
| **GAP-03** | **Sprint 2 & 4 — Auth Rules & Scoping** (`SPRINT_4_RULES_AND_BOUNDARIES.md` & `SRS-04`) | Pembatasan akses per peran & kelas/lab (`Asprak` hanya mengelola kelas/lab tugasnya; user tidak bisa menaikkan hak akses sendiri). | **FIXED:** `firestore.rules` kini mengunci `isSelf` dengan `affectedKeys().hasOnly(['name', 'avatar', 'updatedAt'])`, membatasi write `classes`/`sessions`/`leaveRequests` per Aslab/Asprak, & melarang pembuatan dokumen `users` menyetel field asisten pada role student; `storage.rules` membuka baca lampiran untuk `isAssistantInFirestore()`; di UI, `AssistantLeaveSection` & `AssistantView` membatasi scope Asprak serta mengunci `ClassManagementModal` khusus Aslab. | Terpenuhi di level code & security rules (terverifikasi lewat `QA-SEC-01`, menunggu uji live Firebase Emulator). | Deploy `firestore.rules` & `storage.rules` terbaru ke project Firebase lalu verifikasi lewat `TC-E2E-02`. |
| **GAP-04** | **Sprint 4 — Arsitektur Layar** (`SPRINT_4_TASK_DIVISION.md`) | Penamaan file komponen Aslab terpisah di `src/screens/AslabView.tsx`. | Seluruh fitur Dashboard, Manajemen Lab, dan Bulk Insert Aslab digabungkan dalam `src/screens/AssistantView.tsx` + `AslabDashboardSection.tsx` (hanya dirender bila `assistantRole === 'aslab'`). | Tidak berdampak ke fungsi pengguna akhir; dokumentasi perencanaan saja yang berbeda. | Perbarui `SPRINT_4_TASK_DIVISION.md` agar mereferensikan `AssistantView.tsx`. |
| **GAP-05** | **Sprint 2 — Role Register UX vs Whitelist** (`firestore.rules` lines 15–23 & `app/(auth)/register.tsx`) | Registrasi role Asisten/Praktikan secara aman. | `register.tsx` memperjelas label & teks bantuan syarat whitelist email asisten; `firestore.rules` tetap memakai 5 email whitelist (`isAllowedAssistantEmail()`) hingga mekanisme undangan / Custom Claims diterapkan. | Calon Asprak baru di luar 5 email whitelist perlu didaftarkan manual oleh admin Firebase / aturan whitelist. | Ganti whitelist hardcoded menjadi mekanisme undangan / approval oleh Aslab atau Custom Claims pada iterasi berikutnya. |
| **GAP-06** | **Sprint 4 — Penempatan Lab vs Jadwal & Monitoring** (`SRS_SPRINT_4.md` SRS-01) | Pemindahan praktikan antar-lab pada mata kuliah yang sama oleh Aslab memindahkan keanggotaan lab secara konsisten. | **FIXED:** `laboratoryService.ts` menyinkronkan `users/{uid}.assignedLabIds` saat assign/remove/move anggota lab & `AssistantQrSessionView` memprioritaskan `linkedLab.studentIds` untuk daftar `BELUM HADIR`. | Pemindahan lab oleh Aslab kini konsisten dengan daftar kehadiran sesi QR/Kode 6 Digit. | Lakukan uji E2E sinkronisasi lintas akun pada Pilot UAT (`TC-E2E-09`). |

---

## Pembaruan Fitur dari Pull Terbaru (`b9db99a`)
1. **Gerbang Presensi Terkontrol Asprak (`cea61ae`):** Membuka sesi (`Buka Sesi`: `PENDING -> ACTIVE`, `attendanceOpen: false`) kini terpisah dari membuka presensi (`Buka Presensi`: `attendanceOpen: true`, menerbitkan QR & kode 6 digit) dan mendukung penguncian sementara (`Kunci / Tutup Presensi`: `PAUSED`).
2. **Pembatasan Custom Course untuk Aslab (`ade35c6`):** Opsi `+ Input Mata Praktikum Baru (Manual)` di `SessionFormModal.tsx` kini hanya tampil bila `allowCustomCourse={isAslab}`.
3. **Klasifikasi Domain Izin & Fallback Upload (`4aeac25`):** Menambahkan `leaveAiClassifier.ts` dan endpoint fallback `/api/attendance/leave-attachments` di `attendanceServer.js` saat Firebase Storage belum aktif. *(Catatan audit: URL fallback `local-leave` masih menyimpan host `baseUrl` lokal pengunggah ke Firestore).*
4. **Midtrans `order_id` & `resolveDefaultFineAmount` (`d214e31`):** Memastikan `order_id` selalu `<= 50` karakter (`LS-<hash>-<ts>-<rand>`) dan mencegah crash saat `fineAmount` lab tidak disetel.

---

## Fitur yang Belum Dapat Diuji secara Live (`BLOCKED_LIVE_ENV`)
1. **Live Firebase Auth / Firestore / Storage** (memerlukan kredensial Firebase aktif / Emulator Suite).
2. **Live Kamera Scanner (`expo-camera`) & GPS Outdoor (`expo-location`)** (memerlukan perangkat fisik / emulator Android/iOS).
3. **Live Push Notification (FCM / Expo Push API)** (memerlukan EAS Development Build fisik & service account Firebase Admin aktif).
4. **Live Midtrans Sandbox Snap Checkout & Callback Webhook Publik** (memerlukan `MIDTRANS_SERVER_KEY` aktif & tunnel/domain publik).
