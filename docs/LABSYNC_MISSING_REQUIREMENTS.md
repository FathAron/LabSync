# LABSYNC — MISSING & PARTIAL REQUIREMENTS REPORT (SPRINT 1–4)

> **Tanggal:** 2 Desember 2026  
> **Acuan:** `docs/SRS_SPRINT_1.md`, `docs/SPRINT_2_MODELS_API_AND_AUTH.md`, `docs/SPRINT_2_TASK_DIVISION.md`, `docs/SRS_SPRINT_3.md`, `docs/SRS_SPRINT_4.md`, `docs/ATTENDANCE_QR_FLOW.md`

---

## Ringkasan Gap terhadap Spesifikasi Resmi

Tidak ditemukan fitur inti utama yang hilang total (`0 NOT IMPLEMENTED`). Namun, terdapat **4 kesenjangan implementasi parsial (`PARTIAL`)** dan **1 perubahan arsitektur struktural** dibanding dokumen SRS awal, serta beberapa skenario live hardware/cloud yang belum dapat diuji di environment lokal.

| ID | Sprint & SRS | Requirement Resmi | Kondisi Aktual di Codebase | Dampak | Rekomendasi Tindak Lanjut |
|---|---|---|---|---|---|
| **GAP-01** | **Sprint 2 — SRS-11** (`SPRINT_2_MODELS_API_AND_AUTH.md` Sec 3B) | Integrasi API AI eksternal (`POST EXPO_PUBLIC_AI_API_URL`) untuk memprediksi kategori alasan izin (`Sakit`, `Keperluan Keluarga`, `Kegiatan Akademik`, confidence `0.0 - 1.0`). | `src/services/aiService.ts` memakai klasifikasi offline lokal (`model-edom/sentiment.js` + `model-edom/model-edom.json`) yang mengembalikan sentimen `positif` / `netral` / `negatif` dengan `confidence: null` dan `status: 'SUCCESS'` atau `'FAILED'`. | Asisten tidak melihat kategori perizinan (`Sakit`/`Keluarga`/`Akademik`), melainkan label sentimen komentar, meski keputusan tetap aman di tangan Asisten. | Hubungkan `aiService.ts` ke endpoint HTTP NLP/LLM kategori izin (`POST EXPO_PUBLIC_AI_API_URL`) dengan fallback ke aturan kata kunci lokal jika offline. |
| **GAP-02** | **Sprint 4 — SRS-02** (`SRS_SPRINT_4.md` & `SPRINT_4_TASK_DIVISION.md`) | Bulk Insert mendukung unggah file format **CSV atau XLSX** untuk Laboratorium, Praktikan, dan Asprak. | `BulkInsertModal.tsx` + `csvBulkUtils.ts` mendukung unggah & template **`.csv` saja** (sudah terpisah 3 template lengkap dan ada review Edit/Accept/Deny). File `.xlsx` biner belum di-parse. | Aslab yang langsung mengunggah `.xlsx` dari Excel tanpa mengekspornya ke `.csv` terlebih dahulu tidak dapat memproses batch tersebut. | Tambahkan parser XLSX ringan (`xlsx` / `read-excel-file`) atau konfirmasi PM untuk memperjelas di SRS bahwa format resmi impor adalah `.csv` UTF-8. |
| **GAP-03** | **Sprint 4 — Auth Rules** (`SPRINT_4_RULES_AND_BOUNDARIES.md` & `SRS-04`) | Asprak hanya mengelola sesi kelas yang ditugaskan (`assignedClasses`), tidak hanya di UI tetapi juga aman secara otorisasi data. | Di UI (`AssistantView.tsx`, `SessionFormModal.tsx`) dan Backend QR (`attendanceEngine.js`), pembatasan kelas Asprak berjalan ketat. Namun di `firestore.rules` (lines 186–199), rule `sessions` dan `classes` masih memberi `if isAssistant()`. | Klien modifikasi langsung (bypass UI) berpotensi mengubah dokumen `sessions` milik kelas lain apabila token akun Asprak disalahgunakan. | Tambahkan field kanonik terindeks & validasi `assignedClasses` di `firestore.rules` / Cloud Function saat mutasi sesi. |
| **GAP-04** | **Sprint 4 — Arsitektur Layar** (`SPRINT_4_TASK_DIVISION.md`) | Penamaan file komponen Aslab terpisah di `src/screens/AslabView.tsx`. | Seluruh fitur Dashboard, Manajemen Lab, dan Bulk Insert Aslab digabungkan rapi ke dalam `src/screens/AssistantView.tsx` (tab `Dashboard` + tombol modal khusus `isAslab`). | Tidak berdampak ke fungsi pengguna akhir, namun dokumentasi struktur folder perlu disinkronkan dengan kode aktual. | Perbarui `SPRINT_4_TASK_DIVISION.md` agar mereferensikan `AssistantView.tsx` + `AslabDashboardSection.tsx`. |
| **GAP-05** | **Sprint 2 — Role Register UX vs Whitelist** (`firestore.rules` lines 15–23 & `app/(auth)/register.tsx`) | Registrasi role Asisten/Praktikan. | UI Register menampilkan pilihan role Asisten (`asprak`/`aslab`), sementara `firestore.rules` membatasi pembuatan dokumen `role: 'assistant'` hanya pada 5 email whitelist (`isAllowedAssistantEmail()`). `authService.ts` sudah me-rollback Auth jika ditolak. | Calon Asprak baru di luar 5 email whitelist tidak bisa mendaftar mandiri sebelum emailnya ditambahkan oleh admin/PM ke `firestore.rules`. | Sediakan mekanisme undangan / approval Asisten dari akun Aslab atau admin Firebase Auth Custom Claims alih-alih whitelist email hardcoded. |

---

## Fitur yang Belum Dapat Diuji secara Live (`BLOCKED` akibat Environment)

Fitur-fitur berikut **sudah memiliki kode implementasi lengkap**, namun belum dapat diverifikasi langsung terhadap infrastruktur eksternal di workspace ini:
1. **Live Firebase Auth / Firestore / Storage** (`.env` kredensial proyek Firebase dan `firebase` CLI Emulator tidak tersedia di mesin audit).
2. **Live Kamera Scanner (`expo-camera`) & GPS Outdoor (`expo-location`)** (tidak ada `adb` / Android Emulator / perangkat fisik iOS/Android terhubung).
3. **Live Push Notification (FCM / Expo Push API)** (memerlukan Development Build / perangkat fisik dan FCM server credentials).
4. **Live Midtrans Sandbox Snap Checkout & Webhook Internet Publik** (`MIDTRANS_SERVER_KEY` dan `.env` backend server aktif tidak dikonfigurasi di worktree; logika webhook & HTTP server telah terverifikasi pada lingkungan uji HTTP lokal mock Firestore).
