import {
  addDoc,
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';

import type {
  ApiErrorCode,
  ApiResponse,
  CreateLaboratoryInput,
  Laboratory,
  UserProfile,
} from '../types/models';

import { db, isFirebaseConfigured } from './firebaseConfig';

// ==========================================
// RESPONSE & ERROR HELPER
// ==========================================

/**
 * - Tugas: Membentuk objek `ApiResponse` berhasil dengan pesan dan payload data opsional.
 * - Mengurus: Format respons sukses standar pada seluruh operasi manajemen laboratorium.
 * - Berkaitan dengan: Seluruh fungsi CRUD dan penugasan di `laboratoryService`.
 */
const makeSuccess = <T>(
  message: string,
  data?: T
): ApiResponse<T> => ({
  ok: true,
  success: true,
  message,
  data,
});

/**
 * - Tugas: Membentuk objek `ApiResponse` gagal dengan pesan dan kode error terstandar.
 * - Mengurus: Format respons error pada seluruh operasi manajemen laboratorium.
 * - Berkaitan dengan: `mapError` dan seluruh fungsi CRUD/penugasan di `laboratoryService`.
 */
const makeError = <T = never>(
  message: string,
  errorCode: ApiErrorCode
): ApiResponse<T> => ({
  ok: false,
  success: false,
  message,
  errorCode,
});

class LaboratoryError extends Error {
  errorCode: ApiErrorCode;

  /**
   * - Tugas: Menginisialisasi instance `LaboratoryError` dengan pesan dan kode error API.
   * - Mengurus: Penyimpanan `errorCode` (`ApiErrorCode`) untuk kebutuhan penanganan error internal.
   * - Berkaitan dengan: `requireFirebase`, `requireAssistant`, dan `mapError`.
   */
  constructor(message: string, errorCode: ApiErrorCode) {
    super(message);
    this.name = 'LaboratoryError';
    this.errorCode = errorCode;
  }
}

/**
 * - Tugas: Memetakan error `LaboratoryError` maupun error Firestore menjadi `ApiResponse<never>` yang terstruktur.
 * - Mengurus: Translasi kode error Firestore (`unauthenticated`, `permission-denied`, `unavailable`, `not-found`) ke pesan Bahasa Indonesia.
 * - Berkaitan dengan: `LaboratoryError`, `makeError`, dan seluruh blok `catch` di `laboratoryService`.
 */
const mapError = (
  error: unknown,
  fallback: string
): ApiResponse<never> => {
  if (error instanceof LaboratoryError) {
    return makeError(error.message, error.errorCode);
  }

  const code =
    typeof error === 'object' &&
    error !== null &&
    'code' in error
      ? String((error as { code?: unknown }).code ?? '')
      : '';

  if (code === 'unauthenticated') {
    return makeError(
      'Sesi login tidak valid. Silakan login kembali.',
      'UNAUTHENTICATED'
    );
  }

  if (code === 'permission-denied') {
    return makeError(
      'Anda tidak memiliki izin untuk mengelola data laboratorium.',
      'FORBIDDEN'
    );
  }

  if (
    code === 'unavailable' ||
    code === 'deadline-exceeded' ||
    code === 'network-request-failed'
  ) {
    return makeError(
      'Koneksi ke Firestore bermasalah. Periksa internet lalu coba lagi.',
      'NETWORK_ERROR'
    );
  }

  if (code === 'not-found') {
    return makeError(
      'Data laboratorium tidak ditemukan.',
      'NOT_FOUND'
    );
  }

  console.warn(
    '[laboratoryService] Firestore error:',
    code,
    error
  );

  return makeError(fallback, 'INTERNAL_ERROR');
};

/**
 * - Tugas: Memastikan konfigurasi Firebase telah aktif sebelum operasi Firestore dijalankan.
 * - Mengurus: Pengecekan flag `isFirebaseConfigured` dan pelemparan `LaboratoryError` jika belum siap.
 * - Berkaitan dengan: `firebaseConfig` (`isFirebaseConfigured`), `LaboratoryError`, dan seluruh fungsi async `laboratoryService`.
 */
const requireFirebase = (): void => {
  if (!isFirebaseConfigured) {
    throw new LaboratoryError(
      'Konfigurasi Firebase belum tersedia. Lengkapi file .env terlebih dahulu.',
      'INTERNAL_ERROR'
    );
  }
};

/**
 * - Tugas: Memverifikasi bahwa pengguna saat ini sudah login dan memiliki sub-peran asisten `'aslab'`.
 * - Mengurus: Validasi otorisasi peran pada operasi pembuatan, pengubahan, penghapusan, dan penugasan laboratorium.
 * - Berkaitan dengan: `LaboratoryError`, tipe `UserProfile`, dan seluruh fungsi mutasi di `laboratoryService`.
 */
const requireAssistant = (
  user: UserProfile | null
): UserProfile => {
  if (!user) {
    throw new LaboratoryError(
      'Silakan login terlebih dahulu.',
      'UNAUTHENTICATED'
    );
  }

  if (
    user.role !== 'assistant' ||
    user.assistantRole?.toLowerCase().trim() !== 'aslab'
  ) {
    throw new LaboratoryError(
      'Hanya Aslab yang dapat mengelola data laboratorium.',
      'FORBIDDEN'
    );
  }

  return user;
};

// ==========================================
// NORMALIZATION & VALIDATION
// ==========================================

/**
 * - Tugas: Mengonversi nilai bertipe `unknown` menjadi string dengan nilai default jika bukan string.
 * - Mengurus: Sanitasi field teks dari dokumen Firestore laboratorium.
 * - Berkaitan dengan: `normalizeLaboratory`, `createLaboratory`, dan `updateLaboratory`.
 */
const asString = (value: unknown, fallback = ''): string =>
  typeof value === 'string' ? value : fallback;

/**
 * - Tugas: Mengonversi nilai bertipe `unknown` menjadi angka finite dengan nilai default jika tidak valid.
 * - Mengurus: Sanitasi field koordinat dan radius geofence laboratorium dari Firestore.
 * - Berkaitan dengan: `normalizeLaboratory`.
 */
const asNumber = (value: unknown, fallback = 0): number =>
  typeof value === 'number' && Number.isFinite(value)
    ? value
    : fallback;

/**
 * - Tugas: Menormalkan dokumen mentah laboratorium dari Firestore menjadi objek `Laboratory` yang lengkap dan aman.
 * - Mengurus: Sanitasi nama, kode/nama mata kuliah, lokasi geofence, `gracePeriodMinutes`, `fineAmount`, serta daftar `assistantIds` dan `studentIds`.
 * - Berkaitan dengan: `asString`, `asNumber`, `subscribeLaboratories`, dan seluruh fungsi mutasi laboratorium.
 */
export const normalizeLaboratory = (
  raw: Record<string, unknown>,
  id: string
): Laboratory => {
  const description = asString(raw.description).trim();
  const courseCode = asString(raw.courseCode).trim();
  const courseName = asString(raw.courseName).trim();
  const locationName = asString(raw.locationName).trim();
  const aslabId = asString(raw.aslabId).trim();

  const assistantIds = Array.isArray(raw.assistantIds)
    ? raw.assistantIds.filter(
        (item): item is string =>
          typeof item === 'string' && item.trim().length > 0
      )
    : [];

  const studentIds = Array.isArray(raw.studentIds)
    ? raw.studentIds.filter(
        (item): item is string =>
          typeof item === 'string' && item.trim().length > 0
      )
    : [];

  return {
    id,
    name: asString(raw.name).trim(),

    ...(courseCode ? { courseCode } : {}),
    ...(courseName ? { courseName } : {}),
    ...(locationName ? { locationName } : {}),
    ...(aslabId ? { aslabId } : {}),

    latitude: asNumber(raw.latitude),
    longitude: asNumber(raw.longitude),
    radiusMeters: asNumber(raw.radiusMeters, 50),

    ...(typeof raw.gracePeriodMinutes === 'number' &&
    Number.isFinite(raw.gracePeriodMinutes)
      ? { gracePeriodMinutes: raw.gracePeriodMinutes }
      : {}),

    ...(typeof raw.fineAmount === 'number' &&
    Number.isFinite(raw.fineAmount)
      ? { fineAmount: raw.fineAmount }
      : {}),

    assistantIds,
    studentIds,

    ...(description ? { description } : {}),

    createdAt: asString(raw.createdAt),
    updatedAt: asString(raw.updatedAt),
  };
};

export const MIN_LAB_RADIUS_METERS = 10;
export const MAX_LAB_RADIUS_METERS = 5000;

/**
 * - Tugas: Memvalidasi data input laboratorium (nama, latitude, longitude, dan radius geofence).
 * - Mengurus: Pemeriksaan batas nilai koordinat geografis dan rentang `MIN_LAB_RADIUS_METERS`–`MAX_LAB_RADIUS_METERS`.
 * - Berkaitan dengan: `createLaboratory`, `updateLaboratory`, serta form tambah/edit laboratorium.
 */
export const validateLaboratoryInput = (
  input: CreateLaboratoryInput
): string | null => {
  const name = input.name.trim();

  if (name.length < 2) {
    return 'Nama laboratorium minimal terdiri dari 2 karakter.';
  }

  if (
    !Number.isFinite(input.latitude) ||
    input.latitude < -90 ||
    input.latitude > 90
  ) {
    return 'Latitude harus berupa angka valid antara -90 sampai 90.';
  }

  if (
    !Number.isFinite(input.longitude) ||
    input.longitude < -180 ||
    input.longitude > 180
  ) {
    return 'Longitude harus berupa angka valid antara -180 sampai 180.';
  }

  if (
    !Number.isFinite(input.radiusMeters) ||
    input.radiusMeters < MIN_LAB_RADIUS_METERS ||
    input.radiusMeters > MAX_LAB_RADIUS_METERS
  ) {
    return `Radius presensi harus antara ${MIN_LAB_RADIUS_METERS} sampai ${MAX_LAB_RADIUS_METERS} meter.`;
  }

  return null;
};

/**
 * - Tugas: Menghasilkan timestamp waktu saat ini dalam format string ISO 8601.
 * - Mengurus: Penanda waktu `createdAt` dan `updatedAt` pada dokumen Firestore.
 * - Berkaitan dengan: Seluruh fungsi penulisan dan pembaruan di `laboratoryService`.
 */
const nowIso = (): string => new Date().toISOString();

/**
 * - Tugas: Memeriksa hak kepemilikan atau kelayakan pengelolaan laboratorium oleh asisten (saat ini mengizinkan semua Aslab terotorisasi).
 * - Mengurus: Guard kepemilikan/legacy pada operasi ubah, hapus, dan penugasan anggota laboratorium.
 * - Berkaitan dengan: `updateLaboratory`, `deleteLaboratory`, serta fungsi assign/remove/move anggota lab.
 */
const isLabOwnerOrLegacy = (_lab: Laboratory, _assistantUid: string): boolean => true;

// ==========================================
// REAL-TIME LISTENER
// ==========================================

/**
 * - Tugas: Membuka listener real-time Firestore untuk memantau seluruh data laboratorium beserta urutannya.
 * - Mengurus: Langganan koleksi `laboratories`, normalisasi dokumen, pengurutan terbaru/alfabetis, dan callback error.
 * - Berkaitan dengan: `firebaseConfig` (`db`), `normalizeLaboratory`, dan screen/hook daftar laboratorium.
 */
export const subscribeLaboratories = (
  onData: (laboratories: Laboratory[]) => void,
  onError: (message: string) => void
): (() => void) => {
  if (!isFirebaseConfigured) {
    onError(
      'Konfigurasi Firebase belum tersedia. Data laboratorium belum dapat dimuat.'
    );
    return () => undefined;
  }

  return onSnapshot(
    collection(db, 'laboratories'),
    (snapshot) => {
      const items = snapshot.docs
        .map((item) =>
          normalizeLaboratory(
            item.data() as Record<string, unknown>,
            item.id
          )
        )
        .sort((a, b) => {
          const timeA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
          const timeB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
          if (timeB !== timeA) {
            return timeB - timeA;
          }
          return a.name.localeCompare(b.name, 'id-ID');
        });

      onData(items);
    },
    (error) => {
      onError(
        error.message ||
          'Gagal memuat data laboratorium dari Firestore.'
      );
    }
  );
};

/**
 * - Tugas: Membuka listener real-time Firestore untuk memantau daftar pengguna asisten dengan peran Asprak.
 * - Mengurus: Query koleksi `users` (`role == 'assistant'`), pemfilteran non-Aslab, dan callback data/error.
 * - Berkaitan dengan: `firebaseConfig` (`db`), tipe `UserProfile`, dan fitur penugasan Asprak ke laboratorium.
 */
export const subscribeAsprakUsers = (
  onData: (users: UserProfile[]) => void,
  onError: (message: string) => void
): (() => void) => {
  if (!isFirebaseConfigured) {
    onError(
      'Konfigurasi Firebase belum tersedia. Data Asprak belum dapat dimuat.'
    );
    return () => undefined;
  }

  const assistantsQuery = query(
    collection(db, 'users'),
    where('role', '==', 'assistant')
  );

  return onSnapshot(
    assistantsQuery,
    (snapshot) => {
      const asprakUsers: UserProfile[] = snapshot.docs
        .map((item) => ({
          ...item.data(),
          uid: item.id,
          id: item.id,
        } as UserProfile))
        .filter(
          (user) =>
            user.assistantRole?.toLowerCase().trim() !== 'aslab'
        );

      onData(asprakUsers);
    },
    (error) => {
      onError(
        error.message ||
          'Gagal memuat daftar Asprak dari Firestore.'
      );
    }
  );
};

// ==========================================
// LABORATORY CRUD
// ==========================================

/**
 * - Tugas: Membuat dokumen laboratorium baru di Firestore setelah memvalidasi input dan duplikasi nama per mata kuliah.
 * - Mengurus: Otorisasi Aslab, validasi field/koordinat/denda, pengecekan duplikat, dan penyimpanan ke koleksi `laboratories`.
 * - Berkaitan dengan: `requireFirebase`, `requireAssistant`, `validateLaboratoryInput`, `normalizeLaboratory`, dan fitur tambah lab.
 */
export const createLaboratory = async (
  input: CreateLaboratoryInput,
  currentUser: UserProfile | null
): Promise<ApiResponse<Laboratory>> => {
  try {
    requireFirebase();
    const assistant = requireAssistant(currentUser);

    const normalizedInput: CreateLaboratoryInput = {
      name: input.name.trim(),
      courseCode: input.courseCode?.trim() ?? '',
      courseName: input.courseName?.trim() ?? '',
      locationName: input.locationName?.trim() ?? '',
      latitude: Number(input.latitude),
      longitude: Number(input.longitude),
      radiusMeters: Math.round(Number(input.radiusMeters)),
      gracePeriodMinutes: input.gracePeriodMinutes ?? 15,
      ...(input.fineAmount !== undefined
        ? { fineAmount: Math.round(Number(input.fineAmount)) }
        : {}),
      aslabId: assistant.uid,
      assistantIds: [],
      studentIds: [],
      description: input.description?.trim() ?? '',
    };

    if (!normalizedInput.courseCode || !normalizedInput.courseName) {
      return makeError(
        'Kode dan nama mata kuliah wajib diisi.',
        'VALIDATION_ERROR'
      );
    }

    if (!normalizedInput.locationName) {
      return makeError(
        'Lokasi laboratorium wajib diisi.',
        'VALIDATION_ERROR'
      );
    }

    const validation = validateLaboratoryInput(normalizedInput);

    if (validation) {
      return makeError(validation, 'VALIDATION_ERROR');
    }

    if (
      !Number.isInteger(normalizedInput.gracePeriodMinutes) ||
      normalizedInput.gracePeriodMinutes! < 0
    ) {
      return makeError(
        'Grace period harus berupa bilangan bulat minimal 0 menit.',
        'VALIDATION_ERROR'
      );
    }

    if (
      input.fineAmount !== undefined &&
      (!Number.isFinite(Number(input.fineAmount)) ||
        Number(input.fineAmount) <= 0)
    ) {
      return makeError(
        'Nominal denda harus berupa angka lebih besar dari 0.',
        'VALIDATION_ERROR'
      );
    }

    const existingSnap = await getDocs(
      collection(db, 'laboratories')
    );

    const duplicate = existingSnap.docs.some((item) => {
      const data = item.data();

      return (
        asString(data.courseCode).trim().toLowerCase() ===
          normalizedInput.courseCode!.toLowerCase() &&
        asString(data.name).trim().toLowerCase() ===
          normalizedInput.name.toLowerCase()
      );
    });

    if (duplicate) {
      return makeError(
        'Nama laboratorium tersebut sudah digunakan pada mata kuliah ini.',
        'ALREADY_EXISTS'
      );
    }

    const createdAt = nowIso();

    const payload: Record<string, unknown> = {
      ...normalizedInput,
      createdAt,
      updatedAt: createdAt,
    };

    const ref = await addDoc(
      collection(db, 'laboratories'),
      payload
    );

    return makeSuccess(
      'Data laboratorium berhasil ditambahkan.',
      normalizeLaboratory(payload, ref.id)
    );
  } catch (error) {
    return mapError(
      error,
      'Data laboratorium gagal ditambahkan.'
    );
  }
};

/**
 * - Tugas: Memperbarui data laboratorium yang sudah ada di Firestore termasuk opsi menghapus nominal denda (`null`).
 * - Mengurus: Otorisasi Aslab, penggabungan patch dengan data lama, validasi duplikasi, dan `updateDoc` pada `laboratories/{id}`.
 * - Berkaitan dengan: `requireFirebase`, `requireAssistant`, `validateLaboratoryInput`, `normalizeLaboratory`, dan fitur edit lab.
 */
export const updateLaboratory = async (
  laboratoryId: string,
  patch: Partial<CreateLaboratoryInput>,
  currentUser: UserProfile | null
): Promise<ApiResponse<void>> => {
  try {
    requireFirebase();
    const assistant = requireAssistant(currentUser);

    const ref = doc(db, 'laboratories', laboratoryId);
    const snap = await getDoc(ref);

    if (!snap.exists()) {
      return makeError(
        'Data laboratorium tidak ditemukan.',
        'NOT_FOUND'
      );
    }

    const current = normalizeLaboratory(
      snap.data() as Record<string, unknown>,
      snap.id
    );

    if (!isLabOwnerOrLegacy(current, assistant.uid)) {
      return makeError(
        'Anda hanya dapat mengubah laboratorium milik Anda.',
        'FORBIDDEN'
      );
    }

    const clearFineAmount = patch.fineAmount === null;
    const nextFineAmount = clearFineAmount
      ? undefined
      : patch.fineAmount !== undefined
      ? patch.fineAmount
      : current.fineAmount;

    if (
      patch.fineAmount !== undefined &&
      patch.fineAmount !== null &&
      (!Number.isFinite(Number(patch.fineAmount)) ||
        Number(patch.fineAmount) <= 0)
    ) {
      return makeError(
        'Nominal denda harus berupa angka lebih besar dari 0.',
        'VALIDATION_ERROR'
      );
    }

    const nextInput: CreateLaboratoryInput = {
      name: (patch.name ?? current.name).trim(),
      courseCode: (
        patch.courseCode ?? current.courseCode ?? ''
      ).trim(),
      courseName: (
        patch.courseName ?? current.courseName ?? ''
      ).trim(),
      locationName: (
        patch.locationName ?? current.locationName ?? ''
      ).trim(),
      latitude:
        patch.latitude !== undefined
          ? Number(patch.latitude)
          : current.latitude,
      longitude:
        patch.longitude !== undefined
          ? Number(patch.longitude)
          : current.longitude,
      radiusMeters:
        patch.radiusMeters !== undefined
          ? Math.round(Number(patch.radiusMeters))
          : current.radiusMeters,
      gracePeriodMinutes:
        patch.gracePeriodMinutes ??
        current.gracePeriodMinutes ??
        15,
      ...(nextFineAmount !== undefined
        ? { fineAmount: Math.round(Number(nextFineAmount)) }
        : {}),
      description:
        patch.description !== undefined
          ? patch.description.trim()
          : (current.description ?? ''),
    };

    if (!nextInput.courseCode || !nextInput.courseName) {
      return makeError(
        'Kode dan nama mata kuliah wajib diisi.',
        'VALIDATION_ERROR'
      );
    }

    if (!nextInput.locationName) {
      return makeError(
        'Lokasi laboratorium wajib diisi.',
        'VALIDATION_ERROR'
      );
    }

    const validation = validateLaboratoryInput(nextInput);

    if (validation) {
      return makeError(validation, 'VALIDATION_ERROR');
    }

    if (
      !Number.isInteger(nextInput.gracePeriodMinutes) ||
      nextInput.gracePeriodMinutes! < 0
    ) {
      return makeError(
        'Grace period harus berupa bilangan bulat minimal 0 menit.',
        'VALIDATION_ERROR'
      );
    }

    const existingSnap = await getDocs(
      collection(db, 'laboratories')
    );

    const duplicate = existingSnap.docs.some((item) => {
      if (item.id === laboratoryId) return false;

      const data = item.data();

      return (
        asString(data.courseCode).trim().toLowerCase() ===
          nextInput.courseCode!.toLowerCase() &&
        asString(data.name).trim().toLowerCase() ===
          nextInput.name.toLowerCase()
      );
    });

    if (duplicate) {
      return makeError(
        'Nama laboratorium tersebut sudah digunakan pada mata kuliah ini.',
        'ALREADY_EXISTS'
      );
    }

    await updateDoc(ref, {
      name: nextInput.name,
      courseCode: nextInput.courseCode,
      courseName: nextInput.courseName,
      locationName: nextInput.locationName,
      aslabId: current.aslabId || assistant.uid,
      latitude: nextInput.latitude,
      longitude: nextInput.longitude,
      radiusMeters: nextInput.radiusMeters,
      gracePeriodMinutes: nextInput.gracePeriodMinutes,
      ...(clearFineAmount
        ? { fineAmount: deleteField() }
        : nextInput.fineAmount !== undefined
        ? { fineAmount: nextInput.fineAmount }
        : {}),
      description: nextInput.description ?? '',
      updatedAt: nowIso(),
    });

    return makeSuccess(
      'Data laboratorium berhasil diperbarui.'
    );
  } catch (error) {
    return mapError(
      error,
      'Data laboratorium gagal diperbarui.'
    );
  }
};

/**
 * - Tugas: Menghapus dokumen laboratorium dari Firestore jika sudah tidak memiliki anggota maupun sesi praktikum terkait.
 * - Mengurus: Otorisasi Aslab, pengecekan `studentIds`/`assistantIds`, pengecekan koleksi `sessions`, dan `deleteDoc`.
 * - Berkaitan dengan: `requireFirebase`, `requireAssistant`, `normalizeLaboratory`, dan fitur hapus laboratorium.
 */
export const deleteLaboratory = async (
  laboratoryId: string,
  currentUser: UserProfile | null
): Promise<ApiResponse<void>> => {
  try {
    requireFirebase();
    const assistant = requireAssistant(currentUser);

    const ref = doc(db, 'laboratories', laboratoryId);
    const snap = await getDoc(ref);

    if (!snap.exists()) {
      return makeError(
        'Data laboratorium tidak ditemukan.',
        'NOT_FOUND'
      );
    }

    const current = normalizeLaboratory(
      snap.data() as Record<string, unknown>,
      snap.id
    );

    if (!isLabOwnerOrLegacy(current, assistant.uid)) {
      return makeError(
        'Anda hanya dapat menghapus laboratorium milik Anda.',
        'FORBIDDEN'
      );
    }

    if (
      (current.studentIds?.length ?? 0) > 0 ||
      (current.assistantIds?.length ?? 0) > 0
    ) {
      return makeError(
        'Laboratorium tidak dapat dihapus karena masih memiliki praktikan atau Asprak.',
        'FORBIDDEN'
      );
    }

    const linkedSessions = await getDocs(
      query(
        collection(db, 'sessions'),
        where('laboratoryId', '==', laboratoryId)
      )
    );

    if (!linkedSessions.empty) {
      return makeError(
        'Laboratorium tidak dapat dihapus karena masih digunakan oleh sesi praktikum.',
        'FORBIDDEN'
      );
    }

    await deleteDoc(ref);

    return makeSuccess(
      'Data laboratorium berhasil dihapus.'
    );
  } catch (error) {
    return mapError(
      error,
      'Data laboratorium gagal dihapus.'
    );
  }
};

/**
 * - Tugas: Menempatkan seorang praktikan ke dalam suatu laboratorium sekaligus memperbarui daftar lab pada profil praktikan.
 * - Mengurus: Validasi akun praktikan, pengecekan duplikasi pada mata kuliah yang sama, dan `writeBatch` ke `laboratories` dan `users`.
 * - Berkaitan dengan: `requireFirebase`, `requireAssistant`, `normalizeLaboratory`, dan fitur kelola praktikan lab.
 */
export const assignStudentToLaboratory = async (
  laboratoryId: string,
  studentUid: string,
  currentUser: UserProfile | null
): Promise<ApiResponse<void>> => {
  try {
    requireFirebase();
    const assistant = requireAssistant(currentUser);

    const normalizedUid = studentUid.trim();

    if (!normalizedUid) {
      return makeError(
        'UID praktikan wajib diisi.',
        'VALIDATION_ERROR'
      );
    }

    const labRef = doc(db, 'laboratories', laboratoryId);
    const studentRef = doc(db, 'users', normalizedUid);

    const [labSnap, studentSnap] = await Promise.all([
      getDoc(labRef),
      getDoc(studentRef),
    ]);

    if (!labSnap.exists()) {
      return makeError(
        'Laboratorium tidak ditemukan.',
        'NOT_FOUND'
      );
    }

    if (!studentSnap.exists()) {
      return makeError(
        'Akun praktikan tidak ditemukan.',
        'NOT_FOUND'
      );
    }

    const laboratory = normalizeLaboratory(
      labSnap.data() as Record<string, unknown>,
      labSnap.id
    );

    if (!isLabOwnerOrLegacy(laboratory, assistant.uid)) {
      return makeError(
        'Anda bukan penanggung jawab laboratorium ini.',
        'FORBIDDEN'
      );
    }

    const studentData = studentSnap.data();

    if (studentData.role !== 'student') {
      return makeError(
        'Akun yang dipilih bukan akun praktikan.',
        'VALIDATION_ERROR'
      );
    }

    if (!laboratory.courseCode) {
      return makeError(
        'Kode mata kuliah laboratorium belum tersedia.',
        'VALIDATION_ERROR'
      );
    }

    if (laboratory.studentIds?.includes(normalizedUid)) {
      return makeError(
        'Praktikan sudah terdaftar di laboratorium ini.',
        'ALREADY_EXISTS'
      );
    }

    const courseLabs = await getDocs(
      query(
        collection(db, 'laboratories'),
        where('courseCode', '==', laboratory.courseCode)
      )
    );

    const alreadyAssigned = courseLabs.docs.some((item) => {
      if (item.id === laboratoryId) return false;

      const assignedStudents = item.data().studentIds;

      return (
        Array.isArray(assignedStudents) &&
        assignedStudents.includes(normalizedUid)
      );
    });

    if (alreadyAssigned) {
      return makeError(
        'Praktikan sudah ditempatkan di laboratorium lain untuk mata kuliah ini.',
        'ALREADY_EXISTS'
      );
    }

    const batch = writeBatch(db);
    const updatedAt = nowIso();
    batch.update(labRef, {
      studentIds: arrayUnion(normalizedUid),
      updatedAt,
    });
    batch.update(studentRef, {
      assignedLabIds: arrayUnion(laboratoryId),
      updatedAt,
    });
    await batch.commit();

    return makeSuccess(
      'Praktikan berhasil ditambahkan ke laboratorium.'
    );
  } catch (error) {
    return mapError(
      error,
      'Gagal menambahkan praktikan ke laboratorium.'
    );
  }
};

/**
 * - Tugas: Mengeluarkan seorang praktikan dari laboratorium dan menghapus ID laboratorium dari profil praktikan tersebut.
 * - Mengurus: Validasi keberadaan lab/praktikan, pengecekan keanggotaan, dan `writeBatch` `arrayRemove` pada `laboratories` dan `users`.
 * - Berkaitan dengan: `requireFirebase`, `requireAssistant`, `normalizeLaboratory`, dan fitur kelola praktikan lab.
 */
export const removeStudentFromLaboratory = async (
  laboratoryId: string,
  studentUid: string,
  currentUser: UserProfile | null
): Promise<ApiResponse<void>> => {
  try {
    requireFirebase();
    const aslab = requireAssistant(currentUser);

    const normalizedUid = studentUid.trim();

    if (!normalizedUid) {
      return makeError(
        'UID praktikan wajib diisi.',
        'VALIDATION_ERROR'
      );
    }

    const labRef = doc(db, 'laboratories', laboratoryId);
    const studentRef = doc(db, 'users', normalizedUid);

    const [labSnap, studentSnap] = await Promise.all([
      getDoc(labRef),
      getDoc(studentRef),
    ]);

    if (!labSnap.exists()) {
      return makeError(
        'Laboratorium tidak ditemukan.',
        'NOT_FOUND'
      );
    }

    if (!studentSnap.exists()) {
      return makeError(
        'Akun praktikan tidak ditemukan.',
        'NOT_FOUND'
      );
    }

    const laboratory = normalizeLaboratory(
      labSnap.data() as Record<string, unknown>,
      labSnap.id
    );

    if (!isLabOwnerOrLegacy(laboratory, aslab.uid)) {
      return makeError(
        'Anda bukan penanggung jawab laboratorium ini.',
        'FORBIDDEN'
      );
    }

    if (studentSnap.data().role !== 'student') {
      return makeError(
        'Pengguna yang dipilih bukan akun praktikan.',
        'VALIDATION_ERROR'
      );
    }

    if (!(laboratory.studentIds ?? []).includes(normalizedUid)) {
      return makeError(
        'Praktikan tidak terdaftar di laboratorium ini.',
        'NOT_FOUND'
      );
    }

    const batch = writeBatch(db);
    const updatedAt = nowIso();
    batch.update(labRef, {
      studentIds: arrayRemove(normalizedUid),
      updatedAt,
    });
    batch.update(studentRef, {
      assignedLabIds: arrayRemove(laboratoryId),
      updatedAt,
    });
    await batch.commit();

    return makeSuccess(
      'Praktikan berhasil dikeluarkan dari laboratorium.'
    );
  } catch (error) {
    return mapError(
      error,
      'Gagal mengeluarkan praktikan dari laboratorium.'
    );
  }
};

/**
 * - Tugas: Memindahkan praktikan dari satu laboratorium ke laboratorium tujuan lain dalam mata kuliah yang sama.
 * - Mengurus: Validasi kecocokan `courseCode`, status keanggotaan asal/tujuan, serta pembaruan atomik `studentIds` dan `assignedLabIds`.
 * - Berkaitan dengan: `requireFirebase`, `requireAssistant`, `normalizeLaboratory`, dan fitur pindah laboratorium praktikan.
 */
export const moveStudentBetweenLaboratories = async (
  sourceLaboratoryId: string,
  destinationLaboratoryId: string,
  studentUid: string,
  currentUser: UserProfile | null
): Promise<ApiResponse<void>> => {
  try {
    requireFirebase();
    const aslab = requireAssistant(currentUser);

    const normalizedUid = studentUid.trim();

    if (!normalizedUid) {
      return makeError(
        'UID praktikan wajib diisi.',
        'VALIDATION_ERROR'
      );
    }

    if (sourceLaboratoryId === destinationLaboratoryId) {
      return makeError(
        'Laboratorium asal dan tujuan tidak boleh sama.',
        'VALIDATION_ERROR'
      );
    }

    const sourceRef = doc(
      db,
      'laboratories',
      sourceLaboratoryId
    );

    const destinationRef = doc(
      db,
      'laboratories',
      destinationLaboratoryId
    );

    const studentRef = doc(db, 'users', normalizedUid);

    const [sourceSnap, destinationSnap, studentSnap] =
      await Promise.all([
        getDoc(sourceRef),
        getDoc(destinationRef),
        getDoc(studentRef),
      ]);

    if (!sourceSnap.exists() || !destinationSnap.exists()) {
      return makeError(
        'Laboratorium asal atau tujuan tidak ditemukan.',
        'NOT_FOUND'
      );
    }

    if (!studentSnap.exists()) {
      return makeError(
        'Akun praktikan tidak ditemukan.',
        'NOT_FOUND'
      );
    }

    const sourceLab = normalizeLaboratory(
      sourceSnap.data() as Record<string, unknown>,
      sourceSnap.id
    );

    const destinationLab = normalizeLaboratory(
      destinationSnap.data() as Record<string, unknown>,
      destinationSnap.id
    );

    if (
      !isLabOwnerOrLegacy(sourceLab, aslab.uid) ||
      !isLabOwnerOrLegacy(destinationLab, aslab.uid)
    ) {
      return makeError(
        'Kedua laboratorium harus menjadi tanggung jawab Anda.',
        'FORBIDDEN'
      );
    }

    if (
      !sourceLab.courseCode ||
      sourceLab.courseCode !== destinationLab.courseCode
    ) {
      return makeError(
        'Praktikan hanya dapat dipindahkan ke laboratorium dengan mata kuliah yang sama.',
        'VALIDATION_ERROR'
      );
    }

    if (studentSnap.data().role !== 'student') {
      return makeError(
        'Pengguna yang dipilih bukan akun praktikan.',
        'VALIDATION_ERROR'
      );
    }

    const sourceStudents = sourceLab.studentIds ?? [];
    const destinationStudents = destinationLab.studentIds ?? [];

    if (!sourceStudents.includes(normalizedUid)) {
      return makeError(
        'Praktikan tidak terdaftar di laboratorium asal.',
        'NOT_FOUND'
      );
    }

    if (destinationStudents.includes(normalizedUid)) {
      return makeError(
        'Praktikan sudah terdaftar di laboratorium tujuan.',
        'ALREADY_EXISTS'
      );
    }

    const batch = writeBatch(db);
    const updatedAt = nowIso();

    batch.update(sourceRef, {
      studentIds: arrayRemove(normalizedUid),
      updatedAt,
    });

    batch.update(destinationRef, {
      studentIds: arrayUnion(normalizedUid),
      updatedAt,
    });

    batch.update(studentRef, {
      assignedLabIds: arrayRemove(sourceLaboratoryId),
      updatedAt,
    });

    await batch.commit();

    await updateDoc(studentRef, {
      assignedLabIds: arrayUnion(destinationLaboratoryId),
      updatedAt: nowIso(),
    });

    return makeSuccess(
      'Praktikan berhasil dipindahkan ke laboratorium tujuan.'
    );
  } catch (error) {
    return mapError(
      error,
      'Gagal memindahkan praktikan.'
    );
  }
};

/**
 * - Tugas: Menugaskan seorang Asprak ke laboratorium dan menyinkronkan `assignedLabIds` pada profil Asprak tersebut.
 * - Mengurus: Validasi peran Asprak, pengecekan status penugasan ganda, dan `writeBatch` `arrayUnion` ke `laboratories` dan `users`.
 * - Berkaitan dengan: `requireFirebase`, `requireAssistant`, `normalizeLaboratory`, dan fitur penugasan Asprak.
 */
export const assignAssistantToLaboratory = async (
  laboratoryId: string,
  assistantUid: string,
  currentUser: UserProfile | null
): Promise<ApiResponse<void>> => {
  try {
    requireFirebase();
    const aslab = requireAssistant(currentUser);

    const normalizedUid = assistantUid.trim();

    if (!normalizedUid) {
      return makeError(
        'UID Asprak wajib diisi.',
        'VALIDATION_ERROR'
      );
    }

    const labRef = doc(db, 'laboratories', laboratoryId);
    const assistantRef = doc(db, 'users', normalizedUid);

    const [labSnap, assistantSnap] = await Promise.all([
      getDoc(labRef),
      getDoc(assistantRef),
    ]);

    if (!labSnap.exists()) {
      return makeError(
        'Laboratorium tidak ditemukan.',
        'NOT_FOUND'
      );
    }

    if (!assistantSnap.exists()) {
      return makeError(
        'Akun Asprak tidak ditemukan.',
        'NOT_FOUND'
      );
    }

    const laboratory = normalizeLaboratory(
      labSnap.data() as Record<string, unknown>,
      labSnap.id
    );

    if (!isLabOwnerOrLegacy(laboratory, aslab.uid)) {
      return makeError(
        'Anda bukan penanggung jawab laboratorium ini.',
        'FORBIDDEN'
      );
    }

    if (!laboratory.courseCode) {
      return makeError(
        'Kode mata kuliah laboratorium belum tersedia.',
        'VALIDATION_ERROR'
      );
    }

    const assistantData = assistantSnap.data();

    if (assistantData.role !== 'assistant') {
      return makeError(
        'Pengguna yang dipilih bukan akun asisten.',
        'VALIDATION_ERROR'
      );
    }

    const assistantRole =
      typeof assistantData.assistantRole === 'string'
        ? assistantData.assistantRole.trim().toLowerCase()
        : 'asprak';

    if (assistantRole !== 'asprak') {
      return makeError(
        'Pengguna yang dipilih bukan Asprak.',
        'VALIDATION_ERROR'
      );
    }

    const currentAssistantIds = laboratory.assistantIds ?? [];

    const currentAssignedLabIds = Array.isArray(
      assistantData.assignedLabIds
    )
      ? assistantData.assignedLabIds.filter(
          (item): item is string => typeof item === 'string'
        )
      : [];

    const alreadyAssigned =
      currentAssistantIds.includes(normalizedUid) &&
      currentAssignedLabIds.includes(laboratoryId);

    if (alreadyAssigned) {
      return makeError(
        'Asprak sudah ditugaskan di laboratorium ini.',
        'ALREADY_EXISTS'
      );
    }

    const batch = writeBatch(db);
    const updatedAt = nowIso();

    batch.update(labRef, {
      assistantIds: arrayUnion(normalizedUid),
      updatedAt,
    });

    batch.update(assistantRef, {
      assignedLabIds: arrayUnion(laboratoryId),
      updatedAt,
    });

    await batch.commit();

    return makeSuccess(
      'Asprak berhasil ditugaskan ke laboratorium.'
    );
  } catch (error) {
    return mapError(
      error,
      'Gagal menugaskan Asprak ke laboratorium.'
    );
  }
};

/**
 * - Tugas: Menghapus penugasan seorang Asprak dari suatu laboratorium beserta referensi lab di profilnya.
 * - Mengurus: Validasi peran Asprak, pengecekan keterkaitan saat ini, dan `writeBatch` `arrayRemove` pada `laboratories` dan `users`.
 * - Berkaitan dengan: `requireFirebase`, `requireAssistant`, `normalizeLaboratory`, dan fitur kelola Asprak lab.
 */
export const removeAssistantFromLaboratory = async (
  laboratoryId: string,
  assistantUid: string,
  currentUser: UserProfile | null
): Promise<ApiResponse<void>> => {
  try {
    requireFirebase();
    const aslab = requireAssistant(currentUser);

    const normalizedUid = assistantUid.trim();

    if (!normalizedUid) {
      return makeError(
        'UID Asprak wajib diisi.',
        'VALIDATION_ERROR'
      );
    }

    const labRef = doc(db, 'laboratories', laboratoryId);
    const assistantRef = doc(db, 'users', normalizedUid);

    const [labSnap, assistantSnap] = await Promise.all([
      getDoc(labRef),
      getDoc(assistantRef),
    ]);

    if (!labSnap.exists() || !assistantSnap.exists()) {
      return makeError(
        'Laboratorium atau akun Asprak tidak ditemukan.',
        'NOT_FOUND'
      );
    }

    const laboratory = normalizeLaboratory(
      labSnap.data() as Record<string, unknown>,
      labSnap.id
    );

    if (!isLabOwnerOrLegacy(laboratory, aslab.uid)) {
      return makeError(
        'Anda bukan penanggung jawab laboratorium ini.',
        'FORBIDDEN'
      );
    }

    const assistantData = assistantSnap.data();

    const assistantRole =
      typeof assistantData.assistantRole === 'string'
        ? assistantData.assistantRole.trim().toLowerCase()
        : 'asprak';

    if (
      assistantData.role !== 'assistant' ||
      assistantRole !== 'asprak'
    ) {
      return makeError(
        'Pengguna yang dipilih bukan Asprak.',
        'VALIDATION_ERROR'
      );
    }

    const isAssigned =
      (laboratory.assistantIds ?? []).includes(normalizedUid);

    const assignedLabIds: string[] = Array.isArray(
      assistantData.assignedLabIds
    )
      ? assistantData.assignedLabIds.filter(
          (item): item is string => typeof item === 'string'
        )
      : [];

    const isLinked = assignedLabIds.includes(laboratoryId);

    if (!isAssigned && !isLinked) {
      return makeError(
        'Asprak tidak terdaftar pada laboratorium ini.',
        'NOT_FOUND'
      );
    }

    const batch = writeBatch(db);
    const updatedAt = nowIso();

    batch.update(labRef, {
      assistantIds: arrayRemove(normalizedUid),
      updatedAt,
    });

    batch.update(assistantRef, {
      assignedLabIds: arrayRemove(laboratoryId),
      updatedAt,
    });

    await batch.commit();

    return makeSuccess(
      'Penugasan Asprak berhasil dihapus.'
    );
  } catch (error) {
    return mapError(
      error,
      'Gagal menghapus penugasan Asprak.'
    );
  }
};

/**
 * - Tugas: Memindahkan penugasan seorang Asprak dari laboratorium asal ke laboratorium tujuan.
 * - Mengurus: Validasi lab asal/tujuan dan peran Asprak, serta pembaruan `assistantIds` dan `assignedLabIds` melalui `writeBatch`.
 * - Berkaitan dengan: `requireFirebase`, `requireAssistant`, `normalizeLaboratory`, dan fitur pindah Asprak antar lab.
 */
export const moveAssistantBetweenLaboratories = async (
  sourceLaboratoryId: string,
  destinationLaboratoryId: string,
  assistantUid: string,
  currentUser: UserProfile | null
): Promise<ApiResponse<void>> => {
  try {
    requireFirebase();
    const aslab = requireAssistant(currentUser);

    const normalizedUid = assistantUid.trim();

    if (!normalizedUid) {
      return makeError(
        'UID Asprak wajib diisi.',
        'VALIDATION_ERROR'
      );
    }

    if (sourceLaboratoryId === destinationLaboratoryId) {
      return makeError(
        'Laboratorium asal dan tujuan tidak boleh sama.',
        'VALIDATION_ERROR'
      );
    }

    const sourceRef = doc(
      db,
      'laboratories',
      sourceLaboratoryId
    );

    const destinationRef = doc(
      db,
      'laboratories',
      destinationLaboratoryId
    );

    const assistantRef = doc(db, 'users', normalizedUid);

    const [sourceSnap, destinationSnap, assistantSnap] =
      await Promise.all([
        getDoc(sourceRef),
        getDoc(destinationRef),
        getDoc(assistantRef),
      ]);

    if (!sourceSnap.exists() || !destinationSnap.exists()) {
      return makeError(
        'Laboratorium asal atau tujuan tidak ditemukan.',
        'NOT_FOUND'
      );
    }

    if (!assistantSnap.exists()) {
      return makeError(
        'Akun Asprak tidak ditemukan.',
        'NOT_FOUND'
      );
    }

    const sourceLab = normalizeLaboratory(
      sourceSnap.data() as Record<string, unknown>,
      sourceSnap.id
    );

    const destinationLab = normalizeLaboratory(
      destinationSnap.data() as Record<string, unknown>,
      destinationSnap.id
    );

    if (
      !isLabOwnerOrLegacy(sourceLab, aslab.uid) ||
      !isLabOwnerOrLegacy(destinationLab, aslab.uid)
    ) {
      return makeError(
        'Kedua laboratorium harus menjadi tanggung jawab Anda.',
        'FORBIDDEN'
      );
    }

    const assistantData = assistantSnap.data();

    const assistantRole =
      typeof assistantData.assistantRole === 'string'
        ? assistantData.assistantRole.trim().toLowerCase()
        : 'asprak';

    if (
      assistantData.role !== 'assistant' ||
      assistantRole !== 'asprak'
    ) {
      return makeError(
        'Pengguna yang dipilih bukan Asprak.',
        'VALIDATION_ERROR'
      );
    }

    const sourceAssistantIds = sourceLab.assistantIds ?? [];
    const destinationAssistantIds =
      destinationLab.assistantIds ?? [];

    const assignedLabIds: string[] = Array.isArray(
      assistantData.assignedLabIds
    )
      ? assistantData.assignedLabIds.filter(
          (item): item is string => typeof item === 'string'
        )
      : [];

    if (!sourceAssistantIds.includes(normalizedUid)) {
      return makeError(
        'Asprak tidak terdaftar di laboratorium asal.',
        'NOT_FOUND'
      );
    }

    if (
      destinationAssistantIds.includes(normalizedUid) ||
      assignedLabIds.includes(destinationLaboratoryId)
    ) {
      return makeError(
        'Asprak sudah ditugaskan di laboratorium tujuan.',
        'ALREADY_EXISTS'
      );
    }

    const batch = writeBatch(db);
    const updatedAt = nowIso();

    batch.update(sourceRef, {
      assistantIds: arrayRemove(normalizedUid),
      updatedAt,
    });

    batch.update(destinationRef, {
      assistantIds: arrayUnion(normalizedUid),
      updatedAt,
    });

    const nextAssignedLabIds = [
      ...assignedLabIds.filter(
        (id) => id !== sourceLaboratoryId
      ),
      destinationLaboratoryId,
    ];

    batch.update(assistantRef, {
      assignedLabIds: nextAssignedLabIds,
      updatedAt,
    });

    await batch.commit();

    return makeSuccess(
      'Asprak berhasil dipindahkan ke laboratorium tujuan.'
    );
  } catch (error) {
    return mapError(
      error,
      'Gagal memindahkan Asprak.'
    );
  }
};