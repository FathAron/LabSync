# LABSYNC — FINAL RELEASE READINESS ASSESSMENT

> **Tanggal Penilaian:** 2 Desember 2026  
> **Branch Audit:** `qa/full-sprint-1-4-audit`  
> **Penilaian Akhir:** **READY WITH LIMITATIONS**

---

## Ringkasan Pengujian Eksekusi Nyata

| Metrik Pengujian | Jumlah |
|---|---:|
| **Total Test Cases Didefinisikan** | **75** |
| **Executed & Applicable** (`PASS + FAIL`) | **65** |
| **PASS** | **62** |
| **FAIL** | **3** (`TC-TECH-05` expo-doctor minor drift, `TC-GAP-01` aiService model, `TC-GAP-02` .xlsx import) |
| **BLOCKED** (lingkungan cloud/emulator/hardware absen) | **8** |
| **NOT TESTED** (walkthrough visual emulator/device) | **1** |
| **NOT APPLICABLE** (`SRS-F07` demo switcher Sprint 1) | **1** |
| **Pass Rate (dari 65 Test Executed & Applicable)** | **95.38%** (`62 / 65`) |

> **Catatan Kejujuran QA:** Nilai 95.38% dihitung ketat hanya dari test yang benar-benar dijalankan dan berlaku (`62 / 65`). Delapan test `BLOCKED` dan satu test `NOT TESTED` **tidak** dimasukkan sebagai `PASS`.

---

## Mengapa Verdict = `READY WITH LIMITATIONS` (Bukan `NOT READY` atau Full `READY`)

1. **Alasan Layak Staging / Pilot UAT (`READY` pada logika inti & keamanan):**
   - Seluruh jalur logika bisnis kritikal Sprint 1–4 & LabSync 2.0 QR Attendance telah teruji otomatis: **29/29** test frontend (`mapFilterUtils`, `sprint4Aslab`, `qrAttendanceClient`, `sprint1to4Audit`) dan **29/29** test backend (`attendanceQr`, `notificationLogic`, `sprint4PaymentAndLate`).
   - Kerentanan kritis pada **Peta Laboratorium** (crash koordinat kosong, marker tertumpuk, tidak ada list vertikal scrollable, tidak adanya sinkronisasi filter, placeholder web) serta **kebocoran isolasi kelas saat `className` kosong** di `useStudentModule.ts` telah **diperbaiki dan lolos uji regresi**.
   - Arsitektur keamanan backend-authoritative di `firestore.rules`, `attendanceEngine.js`, dan `paymentServer.js` (SHA-512 webhook idempotent, rate-limit brute force kode 6 digit, penolakan tulis langsung client untuk `attendance`/`fineInvoices`/`paymentTransactions`) tervalidasi utuh tanpa kebocoran kunci rahasia.
   - Kompilasi TypeScript (`tsc --noEmit`), Lint (`expo lint`), serta Production Bundle Export untuk Android (`1572` modul) dan Web (`1165` modul) seluruhnya bersih dengan **0 error**.

2. **Batasan / Syarat Sebelum Rilis Produksi Penuh (`LIMITATIONS` / Release Blockers):**
   - **Belum ada uji perangkat fisik & emulator Firebase:** Keberadaan `adb`, Android Emulator, `firebase` CLI, serta `.env` aktif diperlukan untuk memverifikasi kamera QR (`expo-camera`), GPS lapangan (`expo-location`), upload Firebase Storage, push notification FCM di Development Build, dan checkout live Midtrans Sandbox.
   - **2 Kesenjangan SRS Minor–Menengah:** Ketidaksesuaian `aiService.ts` (memakai sentiment lokal alih-alih klasifikasi kategori izin HTTP) dan ketiadaan parser `.xlsx` pada `BulkInsertModal` perlu diputuskan oleh PM apakah disesuaikan di backlog pasca-pilot atau disahkan di SRS final.
   - **Peringatan `expo-doctor` (19/20):** 5 paket SDK 58 perlu diselaraskan versi minor/patch-nya sebelum build rilis toko aplikasi.
   - **Hardening Lanjutan Firestore Rules Sesi:** Rules `sessions` & `classes` sebaiknya ditambah pengecekan `assignedClasses` di sisi server agar pembatasan Asprak tidak hanya di UI & endpoint QR.

---

## Checklist Go-Live Wajib Tim Sebelum Deploy Produksi

1. Jalankan UAT end-to-end selama 1 siklus praktikum di **staging Firebase + Midtrans Sandbox + Development Build** minimal pada 1 akun **Aslab**, 1 **Asprak**, dan 2 **Praktikan beda kelas**.
2. Konfirmasikan seluruh 8 test `BLOCKED` (`TC-E2E-01` s.d. `TC-E2E-09`) dan 1 test visual (`TC-E2E-08`) berubah menjadi `PASS`.
3. Sinkronkan dependensi SDK 58 (`npx expo install --check`) hingga `npx expo-doctor` mencapai `20/20`.
4. Putuskan kebijakan PM untuk `GAP-01` (AI endpoint), `GAP-02` (`.xlsx` vs `.csv`), dan `BUG-08` (Firestore Rules class scoping Asprak).
