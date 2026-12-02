# LabSync 2.0 — UI/UX Redesign Report

## 1. Masalah Desain Sebelumnya

Evaluasi visual terhadap versi sebelumnya menunjukkan pola template generik:
- Palet warna didominasi kombinasi merah muda (*watermelon pink*), coklat, dan krem yang kurang merepresentasikan identitas perangkat lunak manajemen akademik/laboratorium profesional.
- Pengalaman pengguna belum diawali alur onboarding yang bersih untuk pengguna yang belum masuk.
- Tampilan Asisten menumpuk fungsionalitas manajemen lab, sesi, dan kontrol di dalam struktur navigasi dan kartu yang seragam bobot visualnya.
- Alur presensi memunculkan form GPS yang membingungkan alih-alih aksi cepat berbasis kamera dan kode verifikasi.

---

## 2. Sistem Desain LabSync 2.0 (`src/styles/theme.ts` & `src/features/student/studentTokens.ts`)

| Kategori | Token | Nilai | Fungsi |
| --- | --- | --- | --- |
| Brand Primary | `colors.primary` | `#0F2744` | Deep Navy untuk tombol primer, emblem brand, dan aksen otoritatif |
| Interactive Accent | `colors.accent` | `#2563EB` | Cobalt Blue untuk highlight fokus input, scan bar, dan badge informasi |
| Canvas | `colors.background` | `#F8FAFC` | Off-white canvas berdaya baca tinggi (light-first) |
| Elevated Surface | `colors.surface` | `#FFFFFF` | Kartu dan sheet bersih dengan border 1px `#E2E8F0` |
| Typography | `colors.text` / `textSecondary` | `#0F172A` / `#475569` | Hierarki teks slate kontras tinggi tanpa ketergantungan teks serba tebal |
| Semantic Status | `success` / `warning` / `danger` | `#059669` / `#D97706` / `#DC2626` | Pemetaan konsisten untuk status `ON_TIME`/`ACTIVE`, `LATE`/`PENDING`, dan `UNPAID`/`REJECTED` |

Seluruh komponen reusable baru disimpan di `src/components/ui/`:
- `AppButton` (varian `primary`, `accent`, `secondary`, `danger`, `success`, `ghost` dengan ukuran `sm`/`md`/`lg` dan status loading).
- `AppCard` (kartu bertepi 1px dengan elevasi halus).
- `AppInput` (input 48px+ dengan border fokus dinamis, ikon kiri/kanan, dan teks validasi).
- `SkeletonBlock` (shimmer loading yang menghormati pengaturan `AccessibilityInfo.isReduceMotionEnabled()`).
- `SuccessCheckmark` (ikon sukses vektor SVG dengan spring animation dan dukungan reduced motion).

---

## 3. Perubahan Alur & Pengalaman Per Peran

1. **Splash & Welcome (`app/index.tsx` & `app/(auth)/welcome.tsx`)**
   - Pengguna yang belum login diarahkan ke halaman pembuka profesional *"One Platform. Better Practicum."* dengan ringkasan tiga kapabilitas inti dan CTA *Masuk* / *Daftar Akun Baru*.
   - Pengguna yang sudah login langsung dialihkan ke `/student` atau `/assistant` tanpa menampilkan landing page.
2. **Autentikasi (`app/(auth)/login.tsx`, `register.tsx`, `forgot-password.tsx`)**
   - Formulir login, registrasi multi-peran (Praktikan kelas A-F, Asprak kelas penugasan, dan Aslab), serta alur pemulihan kata sandi nyata berbasis `sendPasswordResetEmail`.
3. **Dashboard Praktikan (`app/student/index.tsx`, `scanner.tsx`, `attendance.tsx`, `history.tsx`)**
   - Hero card presensi dengan tombol primer **SCAN QR PRESENSI** dan alternatif **Masukkan Kode Presensi 6 Digit**.
   - Ringkasan metrik ringkas (Total Hadir, Kelas, Tagihan Denda) yang dapat diketuk langsung menuju halaman terkait.
   - Navigasi Expo Router bersih: menyembunyikan layar `scanner` dan `attendance` dari bottom tab bar (`href: null`) serta menyembunyikan global header pada layar kamera penuh agar tidak mengganggu pemindaian QR.
4. **Dashboard Asprak & Aslab (`app/assistant/index.tsx`, `app/assistant/qr/[sessionId].tsx`, `src/screens/AssistantView.tsx`)**
   - Pemisahan jalur rute `assistant` yang sejajar di root `<Stack>` menggantikan rendering bertumpuk dengan `display: 'none'`.
   - Aslab otomatis mendarat di tab Ringkasan Lab dengan palet status konsisten, sementara Asprak fokus pada sesi praktikum penugasannya.
   - Banner cepat sesi aktif dan tombol **Mulai Praktikum** mengarahkan Asprak langsung ke layar proyeksi QR & Monitoring Real-Time (`/assistant/qr/[sessionId]`).
