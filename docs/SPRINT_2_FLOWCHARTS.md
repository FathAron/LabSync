# Flowchart Fitur Sprint 2 — LabSync

Flowchart untuk Fitur 2–7 pada bagian 2.2 laporan. Render di editor yang mendukung Mermaid (atau https://mermaid.live), lalu ekspor sebagai gambar untuk ditempel ke laporan.

---

## Fitur 2 — Autentikasi Pengguna & Akses Berbasis Peran

```mermaid
flowchart TD
    A([Mulai]) --> B[Buka aplikasi]
    B --> C{Sudah login?}
    C -- Belum --> D[Halaman Login / Register]
    D --> E[Input email, password, nama, NIM, kelas, peran]
    E --> F{Validasi lokal valid?}
    F -- Tidak --> G[Tampilkan pesan error input] --> E
    F -- Ya --> H[Firebase Authentication]
    H --> I{Auth berhasil?}
    I -- Tidak --> J[Toast error autentikasi] --> E
    I -- Ya --> K[Ambil / simpan users/uid di Firestore]
    C -- Sudah --> K
    K --> L{Peran pengguna?}
    L -- Asisten --> M[Tampilan Asisten]
    L -- Praktikan --> N[Tampilan Praktikan]
    M --> O[Logout]
    N --> O
    O --> P[signOut, kembali ke Login]
    P --> Q([Selesai])
```

---

## Fitur 3 — Pengelolaan Data Praktikum (CRUD)

```mermaid
flowchart TD
    A([Mulai]) --> B[Asisten buka tab Kelas / Sesi]
    B --> C{Pilih aksi}
    C -- Tambah --> D[Isi form]
    C -- Ubah --> D
    C -- Hapus --> H
    D --> E{Validasi form valid?}
    E -- Tidak --> F[Tampilkan error form] --> D
    E -- Ya --> H{Peran = asisten?}
    H -- Tidak --> I[Akses ditolak]
    H -- Ya --> J[Tulis ke Cloud Firestore]
    J --> K{Berhasil?}
    K -- Tidak --> L[Toast error Firestore]
    K -- Ya --> M[Listener onSnapshot memperbarui data]
    M --> N[UI Asisten ter-update]
    M --> O[Jadwal Praktikan ter-update sesuai kelas]
    N --> P([Selesai])
    O --> P
    I --> P
    L --> P
```

---

## Fitur 4 — Presensi, Buka/Tutup Sesi & Rekap Real-time

```mermaid
flowchart TD
    A([Mulai]) --> B[Asisten membuka sesi: status ACTIVE]
    B --> C[Praktikan melihat sesi aktif secara real-time]
    C --> D[Praktikan menekan tombol Presensi]
    D --> E{Sesi berstatus ACTIVE?}
    E -- Tidak --> F[Tolak: sesi belum dibuka / sudah ditutup]
    E -- Ya --> G{Dokumen sessionId_uid sudah ada?}
    G -- Ya --> H[Tolak: ALREADY_EXISTS, sudah presensi]
    G -- Tidak --> I[Simpan kehadiran ke Firestore]
    I --> J{Berhasil?}
    J -- Tidak --> K[Toast error koneksi]
    J -- Ya --> L[Rekap kehadiran asisten ter-update real-time]
    L --> M[Riwayat presensi praktikan ter-update]
    M --> N[Asisten menutup sesi: status CLOSED]
    N --> O([Selesai])
    F --> O
    H --> O
    K --> O
```

---

## Fitur 5 — Pengajuan Izin Praktikan & Klasifikasi AI

```mermaid
flowchart TD
    A([Mulai]) --> B[Praktikan buka tab Pengajuan Izin]
    B --> C[Pilih sesi dan isi alasan]
    C --> D{Alasan valid dan belum ada izin PENDING/APPROVED untuk sesi ini?}
    D -- Tidak --> E[Tampilkan pesan error] --> C
    D -- Ya --> F[Kirim alasan ke API AI, timeout 10 detik]
    F --> G{AI merespons?}
    G -- Ya --> H[Ambil kategori hasil klasifikasi]
    G -- Tidak / error --> I[Set status AI = UNAVAILABLE dan tampilkan notifikasi]
    H --> J[Simpan pengajuan ke Firestore dengan status PENDING]
    I --> J
    J --> K{Berhasil?}
    K -- Tidak --> L[Toast error Firestore]
    K -- Ya --> M[Pengajuan tampil di riwayat: Menunggu + kategori AI]
    M --> N([Selesai])
    L --> N
```

---

## Fitur 6 — Pemeriksaan Izin oleh Asisten

```mermaid
flowchart TD
    A([Mulai]) --> B[Asisten buka tab Pengajuan Izin]
    B --> C[Daftar pengajuan real-time: alasan, kategori AI, status]
    C --> D[Pilih satu pengajuan]
    D --> E["Lihat alasan dan prediksi AI (hanya informasi pendukung)"]
    E --> F[Isi catatan asisten]
    F --> G{Keputusan}
    G -- Terima --> H{Peran = asisten?}
    G -- Tolak --> H
    H -- Tidak --> I[Akses ditolak]
    H -- Ya --> J[Update Firestore: status, reviewedBy, reviewedAt, reviewNotes]
    J --> K{Berhasil?}
    K -- Tidak --> L[Toast error Firestore]
    K -- Ya --> M[Praktikan melihat status Disetujui / Ditolak dan catatan secara real-time]
    M --> N([Selesai])
    I --> N
    L --> N
```

---

## Fitur 7 — Validasi, Security Rules & Penanganan Error

```mermaid
flowchart TD
    A([Mulai]) --> B[Pengguna melakukan aksi baca / tulis data]
    B --> C{Sudah login?}
    C -- Tidak --> D[Arahkan ke halaman Login]
    C -- Ya --> E{Input valid?}
    E -- Tidak --> F[Tampilkan pesan validasi]
    E -- Ya --> G[Kirim permintaan ke Firestore]
    G --> H{Security Rules: peran dan kepemilikan data sesuai?}
    H -- Tidak --> I[Permintaan ditolak, toast error izin]
    H -- Ya --> J{Koneksi / layanan normal?}
    J -- Tidak --> K[Indikator koneksi dan toast error]
    J -- Ya --> L[Operasi berhasil, UI diperbarui]
    D --> M([Selesai])
    F --> M
    I --> M
    K --> M
    L --> M
```
