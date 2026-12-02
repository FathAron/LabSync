# LabSync 2.0 — Verification & Test Report

**Tanggal Uji:** 2026-12-01  
**Branch:** `feat/attendance-qr-ui-redesign`  
**Base Commit:** `c7dd8e4` (`origin/main`)

---

## 1. Ringkasan Hasil Pemeriksaan Otomatis

| Pemeriksaan | Perintah | Status | Detail Hasil Observasi |
| --- | --- | --- | --- |
| TypeScript Type Check | `npx tsc --noEmit` | **PASS** | Exit code 0 (0 error). |
| Expo ESLint | `npx expo lint` | **PASS** | Exit code 0 (0 error, 0 warning, termasuk React 19 `react-hooks/refs` dan `set-state-in-effect`). |
| Metro Production Bundle (Android) | `npx expo export --platform android` | **PASS** | Bundling berhasil (`1571 modules`, `6MB` `.hbc`, 45 aset). |
| Backend QR & Sprint 1–4 Tests | `npm --prefix local-notification-backend test` | **PASS (29/29)** | Seluruh 29 unit & HTTP integration tests lulus (`attendanceQr.test.js` 8/8, `notificationLogic.test.js` 11/11, `sprint4PaymentAndLate.test.js` 10/10). |
| Frontend TS Unit Tests | `node --test` (`sprint4Aslab` + `qrAttendanceClient`) | **PASS (8/8)** | 5 test CSV/Dashboard Aslab + 3 test parser QR & status keterlambatan client. |
| Expo Dependency Check | `npx expo-doctor` | **WARN (19/20)** | Paket baru (`expo-camera`, `expo-clipboard`, `expo-haptics`, `react-native-svg`) sesuai SDK 58; 5 package bawaan `origin/main` berbeda versi patch (`expo 58.0.26` vs `~58.1.0`), dipertahankan agar lockfile dasar tetap stabil. |

---

## 2. Skenario Keamanan & Fungsional yang Teruji Secara Otomatis (`attendanceQr.test.js`)

1. **QR Payload Validation & Zero-PII Check (`PASS`)**: Payload berformat `labsync://attendance?v=2&s=...&t=...` tidak mengandung UID atau data pribadi dan menolak URL/QR eksternal (`https://...`, format acak).
2. **Session Activation & Multi-Student Shareable Dynamic QR (`PASS`)**: Asprak memulai sesi `PENDING -> ACTIVE`, menghasilkan QR dinamis & kode 6 digit; beberapa praktikan dalam satu kelas sah dapat menggunakan QR yang sama sebelum rotasi.
3. **Idempotency per Mahasiswa per Sesi (`PASS`)**: Percobaan presensi kedua (baik QR maupun kode 6 digit) oleh mahasiswa yang sama pada sesi yang sama ditolak (`409 ALREADY_ATTENDED`).
4. **Role & Ownership Enforcement (`PASS`)**: Praktikan dan Asprak lain yang tidak ditugaskan ditolak membuat QR (`403 FORBIDDEN`); praktikan berbeda kelas (`Kelas A` memindai sesi `Kelas C`) ditolak (`403 FORBIDDEN`).
5. **QR Expiry & Grace Overlap (`PASS`)**: Token QR ditolak setelah TTL 60 detik (`410 TOKEN_EXPIRED`), sementara token tepat sebelum rotasi tetap diberi jendela overlap 15 detik (`previousQrToken`) sebelum akhirnya kadaluarsa.
6. **Instant Session Close Invalidation (`PASS`)**: Setelah `POST /api/attendance/session/close`, QR maupun kode 6 digit langsung ditolak (`409 SESSION_CLOSED`).
7. **Server Punctuality, Late Fine & Excused Exemption (`PASS`)**: Presensi setelah `gracePeriodMinutes` otomatis menghasilkan `attendanceStatus: 'LATE'` + `fineInvoices/${sessionId}_${uid}` secara atomik dalam transaksi, dan praktikan berizin `APPROVED` mendapat status `EXCUSED` tanpa denda.
8. **Brute-Force Rate Limiting (`PASS`)**: Percobaan kode manual 6 digit yang salah berulang dibatasi oleh rate limiter dan ditolak (`429 RATE_LIMITED`).
9. **End-to-End HTTP API Server (`PASS`)**: Pengujian HTTP nyata melalui `attachAttendanceRoutes` memverifikasi passthrough route non-presensi (`/health`), `POST /api/attendance/challenge`, `POST /api/attendance/verify`, dan `POST /api/attendance/submit`.

---

## 3. Batasan Pengujian & Pekerjaan Lanjutan Sebelum Release Production

Item berikut **belum dijalankan secara langsung** karena keterbatasan lingkungan CLI tanpa perangkat fisik/emulator Android & Firebase Emulator Live:

- **Uji Kamera Fisik Expo CameraView & Torch Flash (`NOT RUN — REQUIRES PHYSICAL DEVICE / DEV BUILD`)**: Dibutuhkan pengujian pemindaian nyata QR dari layar proyektor/laptop ke perangkat Android/iOS (`npx expo run:android` / EAS Development Build karena `expo-camera` memerlukan native module rebuild bila sebelumnya hanya memakai APK lama).
- **Deploy Firestore Rules (`NOT RUN IN CLI`)**: `firestore.rules` telah diperbarui (`attendance` write hanya dari Admin SDK backend dan `attendanceChallenges` tertutup untuk client); wajib di-deploy via `firebase deploy --only firestore:rules` sebelum pengujian tim live.
- **Menjalankan Backend Server saat Uji Tim**: Fitur QR/kode manual mewajibkan `local-notification-backend` berjalan dengan URL disetel di `EXPO_PUBLIC_PAYMENT_API_URL` (atau `EXPO_PUBLIC_ATTENDANCE_API_URL`).
