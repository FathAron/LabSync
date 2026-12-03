/**
 * LABSYNC FIREBASE & FALLBACK STORAGE SERVICE
 *
 * Mengelola upload dan penghapusan dokumen pendukung izin praktikum.
 * Mencoba Firebase Storage terlebih dahulu, lalu otomatis fallback ke backend LabSync
 * apabila Firebase Storage bucket belum diaktifkan di Firebase Console.
 */

import {
  deleteObject,
  getDownloadURL,
  ref,
  uploadBytes,
} from 'firebase/storage';
import {
  resolveAttendanceApiBaseUrl,
  resolveAttendanceApiBaseUrlCandidates,
} from './attendanceQrService';
import { auth, storage } from './firebaseConfig';
import type { ApiResponse, LeaveAttachmentMeta } from '../types/models';

/**
 * - Tugas: Menyelesaikan URL unduhan lampiran izin secara dinamis agar file fallback (`local-leave/`) tetap dapat dibuka lintas perangkat (Web, Emulator, maupun HP fisik di Wi-Fi yang sama).
 * - Mengurus: Metadata lampiran (`storagePath`, `downloadUrl`) dan base URL backend presensi.
 * - Berkaitan dengan: `attendanceQrService.resolveAttendanceApiBaseUrl` serta komponen penampil lampiran izin.
 */
export const resolveLeaveAttachmentUrl = (
  att?: Pick<LeaveAttachmentMeta, 'storagePath' | 'downloadUrl'> | null
): string => {
  if (!att) return '';
  const storagePath = String(att.storagePath || '').trim();
  const rawUrl = String(att.downloadUrl || '').trim();
  const baseUrl = resolveAttendanceApiBaseUrl();

  if (storagePath.startsWith('local-leave/') || rawUrl.includes('/api/attendance/leave-attachments/file/')) {
    const marker = '/api/attendance/leave-attachments/file/';
    const idx = rawUrl.indexOf(marker);
    if (idx !== -1 && baseUrl) {
      return `${baseUrl}${rawUrl.slice(idx)}`;
    }
  }

  return rawUrl;
};

const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB

const ALLOWED_MIME_TYPES = [
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/jpg',
  'image/webp',
];

export interface UploadAttachmentInput {
  uri: string;
  name: string;
  size?: number;
  mimeType?: string;
  userId: string;
}

/**
 * - Tugas: Mengonversi objek `Blob` menjadi string Base64 tanpa prefix data URL.
 * - Mengurus: Pembacaan file biner melalui `FileReader`.
 * - Berkaitan dengan: `uploadViaBackendFallback`.
 */
const blobToBase64 = (blob: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const base64 = result.includes(',') ? result.split(',')[1] : result;
      if (!base64) {
        reject(new Error('EMPTY_BASE64'));
        return;
      }
      resolve(base64);
    };
    reader.onerror = () => reject(reader.error || new Error('READER_ERROR'));
    reader.readAsDataURL(blob);
  });

/**
 * - Tugas: Mengunggah file lampiran izin ke endpoint backend LabSync sebagai mekanisme cadangan ketika Firebase Storage gagal/belum aktif.
 * - Mengurus: Token autentikasi Firebase, konversi Base64, request HTTP POST dengan timeout ke kandidat URL backend, dan metadata `LeaveAttachmentMeta`.
 * - Berkaitan dengan: `blobToBase64`, `attendanceQrService.resolveAttendanceApiBaseUrlCandidates`, `firebaseConfig.auth`, dan `uploadLeaveAttachment`.
 */
const uploadViaBackendFallback = async ({
  blob,
  name,
  mimeType,
}: {
  blob: Blob;
  name: string;
  mimeType: string;
}): Promise<ApiResponse<LeaveAttachmentMeta>> => {
  const candidates = resolveAttendanceApiBaseUrlCandidates();
  const currentUser = auth?.currentUser;

  if (candidates.length === 0 || !currentUser) {
    return {
      ok: false,
      success: false,
      message:
        'Firebase Storage belum aktif di Firebase Console dan backend LabSync tidak tersedia.',
      errorCode: 'INTERNAL_ERROR',
    };
  }

  let idToken = '';
  try {
    idToken = await currentUser.getIdToken();
  } catch {
    return {
      ok: false,
      success: false,
      message: 'Sesi login gagal diverifikasi saat mengunggah lampiran.',
      errorCode: 'UNAUTHENTICATED',
    };
  }

  const base64Data = await blobToBase64(blob);

  for (const baseUrl of candidates) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15_000);
    try {
      const res = await fetch(`${baseUrl}/api/attendance/leave-attachments`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${idToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          fileName: name,
          mimeType,
          base64Data,
        }),
        signal: controller.signal,
      });

      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        message?: string;
        data?: {
          storagePath: string;
          fileName: string;
          fileSize: number;
          mimeType: string;
          downloadPath: string;
          uploadedAt: string;
        };
      };

      if (!res.ok || json.ok === false || !json.data) {
        return {
          ok: false,
          success: false,
          message: json.error || json.message || 'Gagal mengunggah dokumen pendukung ke server.',
          errorCode: res.status === 400 ? 'VALIDATION_ERROR' : 'INTERNAL_ERROR',
        };
      }

      const d = json.data;
      return {
        ok: true,
        success: true,
        message: 'Dokumen pendukung berhasil diunggah.',
        data: {
          id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          fileName: d.fileName,
          fileSize: d.fileSize,
          mimeType: d.mimeType,
          storagePath: d.storagePath,
          downloadUrl: `${baseUrl}${d.downloadPath}`,
          uploadedAt: d.uploadedAt,
        },
      };
    } catch {
      // Coba kandidat URL berikutnya
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    ok: false,
    success: false,
    message:
      'Firebase Storage belum diaktifkan dan backend LabSync belum menyala. Pastikan server backend berjalan (`npm start`).',
    errorCode: 'NETWORK_ERROR',
  };
};

/**
 * - Tugas: Memvalidasi dan mengunggah dokumen pendukung izin praktikum ke Firebase Storage, dengan fallback otomatis ke backend LabSync jika gagal.
 * - Mengurus: Validasi autentikasi, ukuran maksimal (10 MB), tipe MIME yang diizinkan, konversi URI ke Blob, dan penyimpanan file.
 * - Berkaitan dengan: `firebaseConfig.storage`, `uploadViaBackendFallback`, dan fitur pengajuan izin (`leaveService` / layar izin).
 */
export const uploadLeaveAttachment = async ({
  uri,
  name,
  size,
  mimeType,
  userId,
}: UploadAttachmentInput): Promise<ApiResponse<LeaveAttachmentMeta>> => {
  try {
    if (!userId) {
      return {
        ok: false,
        success: false,
        message: 'Pengguna belum terautentikasi.',
        errorCode: 'UNAUTHENTICATED',
      };
    }

    if (size && size > MAX_FILE_SIZE_BYTES) {
      return {
        ok: false,
        success: false,
        message: 'Ukuran file melebihi batas maksimal 10 MB.',
        errorCode: 'VALIDATION_ERROR',
      };
    }

    const detectedMime =
      mimeType ||
      (name.toLowerCase().endsWith('.pdf')
        ? 'application/pdf'
        : name.toLowerCase().endsWith('.png')
        ? 'image/png'
        : 'image/jpeg');

    if (!ALLOWED_MIME_TYPES.includes(detectedMime.toLowerCase())) {
      return {
        ok: false,
        success: false,
        message: 'Format file tidak didukung. Harap unggah file PDF, JPG, PNG, atau WEBP.',
        errorCode: 'VALIDATION_ERROR',
      };
    }

    // Ubah file URI lokal menjadi Blob
    const response = await fetch(uri);
    const blob = await response.blob();

    if (blob.size > MAX_FILE_SIZE_BYTES) {
      return {
        ok: false,
        success: false,
        message: 'Ukuran file melebihi batas maksimal 10 MB.',
        errorCode: 'VALIDATION_ERROR',
      };
    }

    // 1. Coba Firebase Storage lebih dulu jika bucket dikonfigurasi & aktif
    try {
      const sanitizedName = name.replace(/[^a-zA-Z0-9._-]/g, '_');
      const storagePath = `leaveAttachments/${userId}/${Date.now()}_${sanitizedName}`;
      const storageRef = ref(storage, storagePath);

      const snapshot = await uploadBytes(storageRef, blob, {
        contentType: detectedMime,
        customMetadata: {
          originalName: name,
          uploadedBy: userId,
        },
      });

      let downloadUrl: string | undefined;
      try {
        downloadUrl = await getDownloadURL(snapshot.ref);
      } catch {
        downloadUrl = undefined;
      }

      return {
        ok: true,
        success: true,
        message: 'File berhasil diunggah ke penyimpanan cloud.',
        data: {
          id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          fileName: name,
          fileSize: blob.size || size || 0,
          mimeType: detectedMime,
          storagePath,
          downloadUrl,
          uploadedAt: new Date().toISOString(),
        },
      };
    } catch (firebaseErr: unknown) {
      console.warn('[StorageService] Firebase Storage gagal, beralih ke fallback backend:', firebaseErr);
      // 2. Fallback ke server lokal backend agar upload tetap bekerja saat Firebase Storage Console belum aktif
      return await uploadViaBackendFallback({
        blob,
        name,
        mimeType: detectedMime,
      });
    }
  } catch (error: unknown) {
    console.warn('[StorageService] Gagal mengunggah lampiran:', error);
    return {
      ok: false,
      success: false,
      message: 'Gagal membaca atau mengunggah dokumen pendukung. Coba pilih ulang file.',
      errorCode: 'INTERNAL_ERROR',
    };
  }
};

/**
 * - Tugas: Menghapus file lampiran yang telanjur diunggah (orphan file) dari Firebase Storage atau backend lokal apabila penyimpanan data izin di Firestore gagal.
 * - Mengurus: Penghapusan objek di `firebase/storage` atau endpoint DELETE pada backend LabSync.
 * - Berkaitan dengan: `firebaseConfig.storage`, `firebaseConfig.auth`, `attendanceQrService.resolveAttendanceApiBaseUrlCandidates`, dan alur rollback pengajuan izin.
 */
export const deleteLeaveAttachmentFile = async (
  storagePath: string
): Promise<void> => {
  if (!storagePath) return;

  if (storagePath.startsWith('local-leave/')) {
    const fileId = storagePath.slice('local-leave/'.length);
    const candidates = resolveAttendanceApiBaseUrlCandidates();
    const token = await auth?.currentUser?.getIdToken().catch(() => '');
    if (!fileId || !token || candidates.length === 0) return;
    for (const baseUrl of candidates) {
      try {
        const res = await fetch(`${baseUrl}/api/attendance/leave-attachments/${encodeURIComponent(fileId)}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.ok || res.status === 404) {
          return;
        }
      } catch {
        // Lanjut ke kandidat berikutnya
      }
    }
    return;
  }

  try {
    const storageRef = ref(storage, storagePath);
    await deleteObject(storageRef);
  } catch (err) {
    console.warn('[StorageService] Gagal menghapus file orphan:', err);
  }
};
