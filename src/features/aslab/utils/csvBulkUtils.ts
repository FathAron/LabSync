import type { Laboratory, UserProfile } from '../../../types/models';

export type ImportKind = 'laboratory' | 'student' | 'asprak';

export interface ReviewRow {
  id: string;
  values: Record<string, string>;
  accepted: boolean;
  denied: boolean;
  saved: boolean;
  saveError?: string;
}

export interface ValidationResult {
  errors: string[];
  matchedUser: UserProfile | null;
}

export const CSV_HEADERS: Record<ImportKind, string[]> = {
  laboratory: [
    'name',
    'courseCode',
    'courseName',
    'locationName',
    'latitude',
    'longitude',
    'radiusMeters',
    'gracePeriodMinutes',
    'fineAmount',
    'description',
  ],
  student: ['nim', 'email', 'uid'],
  asprak: ['nim', 'email', 'uid'],
};

/**
 * Menormalkan nama header kolom CSV ke kunci field standar yang dikenali sistem.
 * - Tugas: Menghapus BOM, spasi, pemisah, lalu memetakan alias bahasa Indonesia/Inggris ke field kanonik.
 * - Mengurus: String header CSV mentah dari file unggahan pengguna.
 * - Berkaitan dengan: `BulkInsertModal` dan `CSV_HEADERS`.
 */
export const normalizeCsvHeader = (header: string): string => {
  const value = header
    .replace(/^\uFEFF/, '')
    .trim()
    .toLowerCase()
    .replace(/[\s_-]/g, '');

  const aliases: Record<string, string> = {
    name: 'name',
    nama: 'name',
    namalab: 'name',
    namalaboratorium: 'name',

    coursecode: 'courseCode',
    kodematakuliah: 'courseCode',
    kodematkul: 'courseCode',

    coursename: 'courseName',
    namamatakuliah: 'courseName',
    matakuliah: 'courseName',

    locationname: 'locationName',
    lokasi: 'locationName',

    latitude: 'latitude',
    lat: 'latitude',

    longitude: 'longitude',
    long: 'longitude',
    lng: 'longitude',

    radiusmeters: 'radiusMeters',
    radius: 'radiusMeters',

    graceperiodminutes: 'gracePeriodMinutes',
    graceperiod: 'gracePeriodMinutes',

    fineamount: 'fineAmount',
    denda: 'fineAmount',
    nominaldenda: 'fineAmount',

    description: 'description',
    deskripsi: 'description',

    nim: 'nim',
    nimmahasiswa: 'nim',

    email: 'email',
    uid: 'uid',
  };

  return aliases[value] ?? value;
};

/**
 * Mem-parsing teks CSV mentah menjadi matriks baris dan kolom.
 * - Tugas: Menangani koma di dalam tanda kutip, escaped quote, CRLF, dan baris baru di dalam field.
 * - Mengurus: String konten CSV dan array dua dimensi hasil parsing record.
 * - Berkaitan dengan: `BulkInsertModal` pada proses unggah dan pratinjau data CSV.
 */
export const parseCsvRecords = (input: string): string[][] => {
  const records: string[][] = [];
  let currentRecord: string[] = [];
  let currentField = '';
  let insideQuotes = false;

  const text = input.replace(/^\uFEFF/, '');

  for (let i = 0; i < text.length; i++) {
    const character = text[i];

    if (character === '"') {
      if (insideQuotes && text[i + 1] === '"') {
        currentField += '"';
        i++;
      } else {
        insideQuotes = !insideQuotes;
      }
      continue;
    }

    if (character === ',' && !insideQuotes) {
      currentRecord.push(currentField.trim());
      currentField = '';
      continue;
    }

    if ((character === '\n' || character === '\r') && !insideQuotes) {
      if (character === '\r' && text[i + 1] === '\n') {
        i++;
      }

      currentRecord.push(currentField.trim());

      if (currentRecord.some((value) => value.length > 0)) {
        records.push(currentRecord);
      }

      currentRecord = [];
      currentField = '';
      continue;
    }

    currentField += character;
  }

  currentRecord.push(currentField.trim());

  if (currentRecord.some((value) => value.length > 0)) {
    records.push(currentRecord);
  }

  return records;
};

/**
 * Membuat string baris header template CSV sesuai jenis impor.
 * - Tugas: Menggabungkan daftar header pada `CSV_HEADERS` menjadi format CSV dipisah koma.
 * - Mengurus: Struktur kolom template untuk mode `laboratory`, `student`, atau `asprak`.
 * - Berkaitan dengan: `BulkInsertModal` saat mengunduh atau membagikan template CSV.
 */
export const createCsvTemplate = (kind: ImportKind): string => {
  return CSV_HEADERS[kind].join(',');
};

/**
 * Memvalidasi satu baris hasil impor CSV sebelum diterima dan disimpan.
 * - Tugas: Mengecek kelengkapan field, rentang angka koordinat/radius/denda, kecocokan akun, serta duplikasi terhadap database dan batch.
 * - Mengurus: Data `ReviewRow`, daftar `Laboratory`, pool `UserProfile`, dan menghasilkan `ValidationResult`.
 * - Berkaitan dengan: `BulkInsertModal` dan model `Laboratory` / `UserProfile`.
 */
export const validateBulkImportRow = (params: {
  row: ReviewRow;
  kind: ImportKind;
  selectedLab: Laboratory | null;
  laboratories: Laboratory[];
  userPool: UserProfile[];
  allRows: ReviewRow[];
}): ValidationResult => {
  const { row, kind, selectedLab, laboratories, userPool, allRows } = params;
  const errors: string[] = [];

  if (kind === 'laboratory') {
    const name = row.values.name?.trim() ?? '';
    const courseCode = row.values.courseCode?.trim() ?? '';
    const courseName = row.values.courseName?.trim() ?? '';
    const locationName = row.values.locationName?.trim() ?? '';
    const latitude = row.values.latitude?.trim() ?? '';
    const longitude = row.values.longitude?.trim() ?? '';

    if (name.length < 2) {
      errors.push('Nama laboratorium minimal 2 karakter.');
    }

    if (!courseCode) {
      errors.push('Kode mata kuliah wajib diisi.');
    }

    if (!courseName) {
      errors.push('Nama mata kuliah wajib diisi.');
    }

    if (!locationName) {
      errors.push('Lokasi laboratorium wajib diisi.');
    }

    if (!latitude) {
      errors.push('Latitude wajib diisi.');
    } else if (
      !Number.isFinite(Number(latitude)) ||
      Number(latitude) < -90 ||
      Number(latitude) > 90
    ) {
      errors.push('Latitude harus berupa angka antara -90 dan 90.');
    }

    if (!longitude) {
      errors.push('Longitude wajib diisi.');
    } else if (
      !Number.isFinite(Number(longitude)) ||
      Number(longitude) < -180 ||
      Number(longitude) > 180
    ) {
      errors.push('Longitude harus berupa angka antara -180 dan 180.');
    }

    const radius = row.values.radiusMeters?.trim();
    if (radius) {
      const parsedRadius = Number(radius);
      if (
        !Number.isFinite(parsedRadius) ||
        parsedRadius < 10 ||
        parsedRadius > 5000
      ) {
        errors.push('Radius harus antara 10 sampai 5000 meter.');
      }
    }

    const gracePeriod = row.values.gracePeriodMinutes?.trim();
    if (gracePeriod) {
      const parsedGrace = Number(gracePeriod);
      if (!Number.isInteger(parsedGrace) || parsedGrace < 0) {
        errors.push('Grace period harus bilangan bulat >= 0 menit.');
      }
    }

    const fineAmount = row.values.fineAmount?.trim();
    if (fineAmount) {
      const parsedFine = Number(fineAmount);
      if (!Number.isFinite(parsedFine) || parsedFine <= 0) {
        errors.push('Nominal denda harus lebih besar dari 0.');
      }
    }

    if (name && courseCode) {
      const duplicateInDb = laboratories.some(
        (lab) =>
          (lab.courseCode ?? '').trim().toLowerCase() ===
            courseCode.toLowerCase() &&
          lab.name.trim().toLowerCase() === name.toLowerCase()
      );
      if (duplicateInDb) {
        errors.push(
          'Laboratorium dengan nama tersebut sudah ada pada mata kuliah ini.'
        );
      }

      const duplicateInBatch = allRows.some(
        (other) =>
          other.id !== row.id &&
          !other.denied &&
          (other.accepted || other.saved) &&
          (other.values.courseCode ?? '').trim().toLowerCase() ===
            courseCode.toLowerCase() &&
          (other.values.name ?? '').trim().toLowerCase() ===
            name.toLowerCase()
      );
      if (duplicateInBatch) {
        errors.push('Duplikat laboratorium dengan baris lain yang sudah diterima.');
      }
    }

    return { errors, matchedUser: null };
  }

  if (!selectedLab) {
    errors.push('Pilih laboratorium tujuan terlebih dahulu.');
    return { errors, matchedUser: null };
  }

  const nim = row.values.nim?.trim() ?? '';
  const email = row.values.email?.trim().toLowerCase() ?? '';
  const uid = row.values.uid?.trim() ?? '';

  if (!nim && !email && !uid) {
    errors.push('Isi minimal salah satu: NIM, email, atau UID.');
    return { errors, matchedUser: null };
  }

  const matches = userPool.filter((user) => {
    const nimMatches = !nim || user.nim?.trim() === nim;
    const emailMatches =
      !email || user.email?.trim().toLowerCase() === email;
    const uidMatches = !uid || user.uid === uid;

    return nimMatches && emailMatches && uidMatches;
  });

  if (matches.length === 0) {
    errors.push(
      `Akun ${kind === 'student' ? 'mahasiswa' : 'Asprak'} tidak ditemukan. Periksa NIM, email, atau UID.`
    );
    return { errors, matchedUser: null };
  }

  if (matches.length > 1) {
    errors.push('Data cocok dengan lebih dari satu akun.');
    return { errors, matchedUser: null };
  }

  const matchedUser = matches[0];

  if (kind === 'student') {
    if (matchedUser.role !== 'student') {
      errors.push('Akun tersebut bukan akun mahasiswa.');
    }

    if ((selectedLab.studentIds ?? []).includes(matchedUser.uid)) {
      errors.push('Mahasiswa tersebut sudah berada di laboratorium ini.');
    }

    const existingLab = laboratories.find(
      (lab) =>
        lab.id !== selectedLab.id &&
        Boolean(selectedLab.courseCode) &&
        lab.courseCode === selectedLab.courseCode &&
        (lab.studentIds ?? []).includes(matchedUser.uid)
    );

    if (existingLab) {
      errors.push(
        `Mahasiswa sudah ditempatkan di laboratorium ${existingLab.name} untuk mata kuliah yang sama.`
      );
    }
  } else {
    if (
      matchedUser.role !== 'assistant' ||
      matchedUser.assistantRole?.toLowerCase().trim() !== 'asprak'
    ) {
      errors.push('Akun tersebut bukan akun Asprak yang valid.');
    }

    if ((selectedLab.assistantIds ?? []).includes(matchedUser.uid)) {
      errors.push('Asprak tersebut sudah ditugaskan di laboratorium ini.');
    }
  }

  const duplicateUserInBatch = allRows.some((other) => {
    if (other.id === row.id || other.denied || (!other.accepted && !other.saved)) {
      return false;
    }
    const oNim = other.values.nim?.trim() ?? '';
    const oEmail = other.values.email?.trim().toLowerCase() ?? '';
    const oUid = other.values.uid?.trim() ?? '';
    if (!oNim && !oEmail && !oUid) return false;
    const matchNim = !oNim || matchedUser.nim?.trim() === oNim;
    const matchEmail =
      !oEmail || matchedUser.email?.trim().toLowerCase() === oEmail;
    const matchUid = !oUid || matchedUser.uid === oUid;
    return matchNim && matchEmail && matchUid;
  });

  if (duplicateUserInBatch) {
    errors.push('Pengguna yang sama sudah diterima pada baris lain.');
  }

  return { errors, matchedUser };
};
