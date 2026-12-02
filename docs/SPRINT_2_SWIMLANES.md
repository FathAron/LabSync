# Swimlane Flowchart Fitur Sprint 2 — LabSync

Setiap lane (subgraph) mewakili satu aktor. Render dengan Mermaid (preview markdown atau https://mermaid.live), lalu ekspor sebagai gambar.

---

## Fitur 2 — Autentikasi & Akses Berbasis Peran

```mermaid
flowchart LR
    subgraph P["Pengguna"]
        direction TB
        P1([Mulai]) --> P2["Buka aplikasi / isi form Login atau Register"]
        P6["Gunakan fitur sesuai peran"] --> P7["Logout"]
    end
    subgraph S["Aplikasi LabSync"]
        direction TB
        S1{"Sudah login?"}
        S2{"Validasi input valid?"}
        S3["Arahkan ke Login"]
        S4["Tampilkan error input"]
        S5{"Peran?"}
        S6["Tampilan Asisten"]
        S7["Tampilan Praktikan"]
        S8["Tampilkan toast error"]
    end
    subgraph F["Firebase Auth & Firestore"]
        direction TB
        F1{"Autentikasi berhasil?"}
        F2["Simpan / ambil users/uid"]
        F3["signOut"]
    end
    P2 --> S1
    S1 -- Belum --> S3 --> S2
    S1 -- Sudah --> F2
    S2 -- Tidak --> S4 --> P2
    S2 -- Ya --> F1
    F1 -- Gagal --> S8 --> P2
    F1 -- Berhasil --> F2 --> S5
    S5 -- Asisten --> S6 --> P6
    S5 -- Praktikan --> S7 --> P6
    P7 --> F3 --> E([Selesai])
```

---

## Fitur 3 — Pengelolaan Data Praktikum (CRUD)

```mermaid
flowchart LR
    subgraph A["Asisten"]
        direction TB
        A1([Mulai]) --> A2["Pilih Tambah / Ubah / Hapus kelas, peserta, jadwal, sesi"]
        A2 --> A3["Isi form"]
    end
    subgraph S["Aplikasi LabSync"]
        direction TB
        S1{"Form valid?"}
        S2["Tampilkan error form"]
        S3{"Peran = asisten?"}
        S4["Akses ditolak"]
        S5["Toast error"]
    end
    subgraph F["Cloud Firestore"]
        direction TB
        F1["Simpan perubahan"]
        F2{"Berhasil?"}
        F3["onSnapshot kirim data terbaru"]
    end
    subgraph R["Praktikan"]
        direction TB
        R1["Jadwal & sesi kelasnya ter-update otomatis"]
    end
    A3 --> S1
    S1 -- Tidak --> S2 --> A3
    S1 -- Ya --> S3
    S3 -- Tidak --> S4
    S3 -- Ya --> F1 --> F2
    F2 -- Gagal --> S5
    F2 -- Berhasil --> F3 --> R1
    F3 --> A4["UI Asisten ter-update"] --> E([Selesai])
    R1 --> E
```

---

## Fitur 4 — Presensi, Buka/Tutup Sesi & Rekap Real-time

```mermaid
flowchart LR
    subgraph A["Asisten"]
        direction TB
        A1([Mulai]) --> A2["Buka sesi"]
        A5["Pantau rekap kehadiran"] --> A6["Tutup sesi"]
    end
    subgraph R["Praktikan"]
        direction TB
        R1["Lihat sesi aktif"] --> R2["Tekan Presensi"]
        R3["Lihat riwayat presensi"]
    end
    subgraph S["Aplikasi LabSync"]
        direction TB
        S1{"Sesi ACTIVE?"}
        S2["Tolak: sesi belum dibuka / sudah ditutup"]
        S3{"Dokumen sessionId_uid sudah ada?"}
        S4["Tolak: sudah presensi"]
        S5["Toast error koneksi"]
    end
    subgraph F["Cloud Firestore"]V
        direction TB
        F1["Set status sesi = ACTIVE"]
        F2["Simpan attendance sessionId_uid"]
        F3["Set status sesi = CLOSED"]
        F4["onSnapshot kirim data terbaru"]
    end
    A2 --> F1 --> R1
    R2 --> S1
    S1 -- Tidak --> S2
    S1 -- Ya --> S3
    S3 -- Ya --> S4
    S3 -- Tidak --> F2
    F2 -- Gagal --> S5
    F2 -- Berhasil --> F4
    F4 --> A5
    F4 --> R3
    A6 --> F3 --> E([Selesai])
```

---

## Fitur 5 — Pengajuan Izin & Klasifikasi AI

```mermaid
flowchart LR
    subgraph R["Praktikan"]
        direction TB
        R1([Mulai]) --> R2["Pilih sesi & isi alasan"]
        R3["Lihat status: Menunggu + kategori AI"]
    end
    subgraph S["Aplikasi LabSync"]
        direction TB
        S1{"Alasan valid & belum ada izin PENDING/APPROVED?"}
        S2["Tampilkan error"]
        S3["Kirim alasan ke API AI timeout 10 detik"]
        S4["Set AI = UNAVAILABLE"]
        S5["Toast error"]
    end
    subgraph AI["API Model AI"]
        direction TB
        AI1{"Merespons?"}
        AI2["Kembalikan kategori alasan"]
    end
    subgraph F["Cloud Firestore"]
        direction TB
        F1["Simpan leaveRequests, status PENDING + hasil AI"]
        F2["onSnapshot kirim data terbaru"]
    end
    R2 --> S1
    S1 -- Tidak --> S2 --> R2
    S1 -- Ya --> S3 --> AI1
    AI1 -- Ya --> AI2 --> F1
    AI1 -- "Tidak / error" --> S4 --> F1
    F1 -- Gagal --> S5
    F1 -- Berhasil --> F2 --> R3 --> E([Selesai])
```

---

## Fitur 6 — Pemeriksaan Izin oleh Asisten

```mermaid
flowchart LR
    subgraph A["Asisten"]
        direction TB
        A1([Mulai]) --> A2["Buka daftar pengajuan izin"]
        A2 --> A3["Baca alasan & prediksi AI (info pendukung)"]
        A3 --> A4["Isi catatan, pilih Terima / Tolak"]
    end
    subgraph S["Aplikasi LabSync"]
        direction TB
        S1{"Peran = asisten?"}
        S2["Akses ditolak"]
        S3["Toast error"]
    end
    subgraph F["Cloud Firestore"]
        direction TB
        F1["Update status, reviewedBy, reviewedAt, reviewNotes"]
        F2{"Berhasil?"}
        F3["onSnapshot kirim data terbaru"]
    end
    subgraph R["Praktikan"]
        direction TB
        R1["Lihat status Disetujui / Ditolak + catatan"]
    end
    A4 --> S1
    S1 -- Tidak --> S2
    S1 -- Ya --> F1 --> F2
    F2 -- Gagal --> S3
    F2 -- Berhasil --> F3 --> R1 --> E([Selesai])
```

---

## Fitur 7 — Validasi, Security Rules & Penanganan Error

```mermaid
flowchart LR
    subgraph U["Pengguna"]
        direction TB
        U1([Mulai]) --> U2["Aksi baca / tulis data"]
    end
    subgraph S["Aplikasi LabSync"]
        direction TB
        S1{"Sudah login?"}
        S2["Arahkan ke Login"]
        S3{"Input valid?"}
        S4["Tampilkan pesan validasi"]
        S5["Indikator koneksi & toast error"]
        S6["UI diperbarui"]
    end
    subgraph F["Firestore & Security Rules"]
        direction TB
        F1{"Peran & kepemilikan data sesuai?"}
        F2["Permintaan ditolak"]
        F3{"Koneksi normal?"}
        F4["Operasi berhasil"]
    end
    U2 --> S1
    S1 -- Tidak --> S2
    S1 -- Ya --> S3
    S3 -- Tidak --> S4
    S3 -- Ya --> F1
    F1 -- Tidak --> F2 --> S5
    F1 -- Ya --> F3
    F3 -- Tidak --> S5
    F3 -- Ya --> F4 --> S6 --> E([Selesai])
```
