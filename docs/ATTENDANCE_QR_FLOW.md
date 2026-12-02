# LabSync 2.0 — Root Cause Audit & QR Attendance Architecture

## 1. Audit Penyebab Masalah Sistem Presensi Sebelumnya

Berdasarkan evaluasi menyeluruh terhadap codebase (`app/student/attendance.tsx`, `src/services/practicumService.ts`, `src/services/locationService.ts`, `app/student/index.tsx`, `firestore.rules`, dan `local-notification-backend/`), ditemukan beberapa akar masalah yang menyebabkan presensi sebelumnya gagal dan tidak sinkron:

1. **Pemblokiran Ketat pada GPS & Geofencing Indoor**
   - `app/student/attendance.tsx` memblokir tombol presensi (`canAttemptAttendance`) apabila `laboratoryId` belum ada, lokasi belum terbaca, akurasi GPS lebih besar dari `150m`, atau koordinat berada di luar radius laboratorium.
   - Di gedung perkuliahan/laboratorium bertingkat, drift sinyal GPS sering melebihi 150 meter sehingga mahasiswa yang benar-benar hadir di dalam ruang tetap ditolak.
2. **Konflik Endpoint Backend (`EXPO_PUBLIC_ATTENDANCE_API_URL`)**
   - `submitAttendanceViaBackend()` di `src/services/practicumService.ts` otomatis mengalihkan presensi ke backend HTTP apabila env `EXPO_PUBLIC_ATTENDANCE_API_URL` diisi, padahal sebelumnya `local-notification-backend` hanya menyediakan endpoint `/api/payments/*` dan belum memiliki endpoint `/api/attendance/*`.
3. **Ketiadaan Validasi Kredensial Kehadiran & Otoritas Server Timestamp**
   - Penulisan dokumen `attendance/{sessionId}_{studentId}` sebelumnya dilakukan langsung dari client menggunakan jam perangkat (`new Date().toISOString()`).
   - Tidak ada mekanisme tantangan/verifikasi sesi (QR dinamis / kode 6 digit) dan client dapat menulis langsung ke koleksi `attendance`.
4. **Rute & Alur Notifikasi Kurang Terintegrasi**
   - Tap push notifikasi pada `app/student/index.tsx` membuka `AttendanceModal` lama alih-alih layar presensi khusus.

---

## 2. Arsitektur Baru: Dynamic QR Code + 6-Digit Manual Code

### Alur Asisten Praktikum (Asprak)

```text
Asprak buka Dashboard Praktikum
  └─> Pilih Sesi (PENDING) -> Klik "Buka Sesi"
        └─> sessions/{id}: PENDING -> ACTIVE, attendanceOpen: false (Mahasiswa belum bisa absen)
        └─> Listener watchSessions mengirim push notif sesi dibuka ke kelas target
  └─> Klik "Buka Presensi" / "Kelola QR & Kode" (/assistant/qr/[sessionId])
        └─> GET /api/attendance/challenge/:sessionId (cek status tanpa auto-open)
        └─> Klik "Buka Presensi (Terbitkan QR & Kode)" -> POST /api/attendance/challenge
              ├─> Transisi atomik sessions/{id}: attendanceOpen = true (startSession jika masih PENDING)
              ├─> Terbitkan QR Token kriptografis (TTL 60 detik + overlap 15 detik)
              └─> Terbitkan Kode Manual 6 Digit (TTL 5 menit)
        └─> Layar Proyektor / Monitoring Asprak (/assistant/qr/[sessionId])
              ├─> Render SVG QR Code resolusi tinggi pada quiet zone putih
              ├─> Auto-refresh QR setiap ~60 detik tanpa flicker
              ├─> Kode 6 digit + tombol Salin + Regenerate + countdown
              ├─> Monitoring real-time: Tepat Waktu, Terlambat, Izin, Belum Hadir
              ├─> Opsional: Klik "Kunci / Tutup Presensi" -> POST /api/attendance/challenge/close
              │     └─> attendanceOpen: false & challenge: PAUSED (sesi tetap ACTIVE)
              └─> Akhir sesi: Klik "Tutup Sesi Praktikum" -> POST /api/attendance/session/close
                    └─> status: CLOSED, attendanceOpen: false, token QR & kode manual langsung nonaktif
```

### Alur Praktikan (Student)

```text
Praktikan buka Beranda (/student)
  ├─> Jika status ACTIVE namun attendanceOpen !== true: tombol tetap nonaktif ("Menunggu QR / Kode Dibuka")
  ├─> Jika status ACTIVE & attendanceOpen === true:
  │     ├─> Klik "SCAN QR PRESENSI" (/student/scanner)
  │     │     └─> Expo CameraView (barcodeTypes: ['qr']) + flash + animasi scan line
  │     │     └─> Validasi format `labsync://attendance?v=2&s=...&t=...`
  │     └─> ATAU Klik "Masukkan Kode Presensi 6 Digit" (/student/attendance)
  │           └─> Input 6 kotak angka (auto-focus, auto-advance, paste-aware)
  └─> Ambil GPS akurat + POST /api/attendance/verify
        └─> Backend cek token/kode, masa berlaku, status ACTIVE & attendanceOpen === true, geofence, kelas/lab, duplikasi
        └─> Tampilkan Confirm Sheet (mata kuliah, lab, asprak, estimasi ON_TIME / LATE / EXCUSED)
              └─> Klik "Konfirmasi Hadir" -> Re-validasi GPS + POST /api/attendance/submit
                    └─> Transaksi atomik: attendance/${sessionId}_${uid} + fineInvoices jika LATE
                    └─> Layar Sukses dengan animasi checkmark, rincian, dan tombol Dashboard / Riwayat
```

---

## 3. Kontrak API Backend (`local-notification-backend/attendanceServer.js`)

| Method & Path | Role | Deskripsi |
| --- | --- | --- |
| `GET /api/attendance/health` | Public | Health check server presensi (`{ ok: true, service: 'labsync-attendance', status: 'UP' }`). |
| `POST /api/attendance/challenge` | Assistant (assigned) | Membuka gerbang presensi (`attendanceOpen: true`, opsional `startSession` `PENDING -> ACTIVE`), menerbitkan/memutar QR token & kode manual. |
| `GET /api/attendance/challenge/:sessionId` | Assistant (assigned) | Mengambil status gerbang presensi (`attendanceOpen`), tantangan aktif (atau `null` jika terkunci), serta statistik kehadiran sesi. |
| `POST /api/attendance/challenge/close` | Assistant (assigned) | Mengunci gerbang presensi sementara (`attendanceOpen: false`, challenge `PAUSED`) tanpa menutup sesi `ACTIVE`. |
| `POST /api/attendance/session/close` | Assistant (assigned) | Menutup sesi (`CLOSED`) dan langsung menonaktifkan challenge QR maupun kode manual. |
| `POST /api/attendance/verify` | Student (eligible) | Memvalidasi QR payload atau kode 6 digit + GPS geofence sebelum konfirmasi final praktikan (menolak `409 ATTENDANCE_NOT_OPEN` jika terkunci). |
| `POST /api/attendance/submit` | Student (eligible) | Re-validasi & menyimpan `attendance/${sessionId}_${uid}` secara atomik dengan server timestamp dan evaluasi keterlambatan/denda. |
| `POST /api/attendance/leave-attachments` | Signed-in User | Fallback upload lampiran izin (PDF/JPG/PNG/WEBP <= 10 MB) ke penyimpanan lokal backend saat Firebase Storage gagal/belum aktif. |
| `GET /api/attendance/leave-attachments/file/:fileId?token=...` | Token-scoped | Mengunduh lampiran fallback menggunakan `readToken` per-file. |
| `DELETE /api/attendance/leave-attachments/:fileId` | Owner (`ownerUid`) | Menghapus lampiran orphan milik pengunggah. |

---

## 4. Mekanisme Keamanan yang Diterapkan

- **Cryptographic Token & Zero PII**: Token QR dibuat memakai `crypto.randomBytes(24).toString('base64url')` dan tidak pernah menyimpan UID atau data pribadi.
- **Session Binding & Expiry**: Payload QR (`labsync://attendance?v=2&s=<sessionId>&t=<token>`) terikat ketat pada `sessionId` dengan TTL 60 detik, plus toleransi rotasi 15 detik (`previousQrToken`) agar pemindaian in-flight tidak gagal.
- **Instant Revocation on Close**: Saat sesi ditutup (`CLOSED`), challenge langsung berstatus `CLOSED` dan kedaluwarsa.
- **Idempotency & Concurrency Safe**: Dokumen presensi menggunakan deterministic ID `${sessionId}_${studentId}` dan transaksi atomik Firestore (`db.runTransaction`). Satu QR tetap dapat dipindai oleh banyak mahasiswa yang berhak dalam kelas tersebut, namun satu mahasiswa hanya tercatat satu kali per sesi.
- **Brute-Force Protection**: Kode manual 6 digit dilindungi rate-limiter (`MAX_INVALID_ATTEMPTS = 5` dalam jendela 2 menit -> HTTP 429).
- **Firestore Rules Hardening**: Koleksi `attendanceChallenges` sepenuhnya tertutup (`allow read, write: if false;`) dan koleksi `attendance` hanya dapat ditulis oleh backend melalui Firebase Admin SDK (`allow create, update, delete: if false;`).
- **Sinkronisasi Engine Denda & Izin Sprint 4**: Apabila presensi tercatat melewati `gracePeriodMinutes`, dokumen `fineInvoices/${sessionId}_${studentId}` dibuat atomik di transaksi yang sama sementara `lateDetectionEngine.js` menjaga agar tidak terjadi duplikasi invoice dan tetap mengecualikan status `EXCUSED` bagi mahasiswa berizin `APPROVED`.
