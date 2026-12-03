import type { AIClassificationResult, ApiResponse } from '../types/models';
import { classifyLeaveDomainReason } from '../utils/leaveAiClassifier';
import { auth } from './firebaseConfig';

type AIErrorReporter = (source: 'ai', message: string) => void;
type SentimentLabel = 'positif' | 'netral' | 'negatif';
type SentimentPrediction = {
  label: SentimentLabel | null;
  status: 'predicted' | 'unknown_vocabulary' | 'empty_input';
  scores: number[] | null;
  scoreType: string;
  experimental: boolean;
};
type SentimentModule = {
  createSentimentClassifier: (model: unknown) => (text: string) => SentimentPrediction;
};

let aiErrorReporter: AIErrorReporter | null = null;

/**
 * - Tugas: Mendaftarkan atau menghapus callback pelapor error layanan AI.
 * - Mengurus: Referensi global `aiErrorReporter` untuk pencatatan error non-fatal.
 * - Berkaitan dengan: `reportAIError`, konteks/hook pelaporan error, serta fitur pengajuan izin.
 */
export const setAIErrorReporter = (reporter: AIErrorReporter | null): void => {
  aiErrorReporter = reporter;
};

// eslint-disable-next-line @typescript-eslint/no-require-imports
const sentimentModule = require('../../model-edom/sentiment.js') as SentimentModule;
const sentimentModel = require('../../model-edom/model-edom.json') as unknown;
const predictSentiment = sentimentModule.createSentimentClassifier(sentimentModel);

/**
 * - Tugas: Mengirim pesan error AI ke reporter terdaftar secara aman tanpa melempar exception.
 * - Mengurus: Pemanggilan `aiErrorReporter` dengan sumber `'ai'`.
 * - Berkaitan dengan: `setAIErrorReporter` dan `failedResponse`.
 */
const reportAIError = (message: string): void => {
  try {
    aiErrorReporter?.('ai', message);
  } catch {
    // Kegagalan pelaporan tidak boleh menggagalkan pengajuan izin.
  }
};

/**
 * - Tugas: Membentuk objek `ApiResponse<AIClassificationResult>` gagal sekaligus melaporkan error AI.
 * - Mengurus: Format respons error standar, kode error (`INTERNAL_ERROR` / `AI_UNAVAILABLE`), dan data fallback.
 * - Berkaitan dengan: `reportAIError`, `classifyLeaveReason`, serta tipe `AIClassificationResult`.
 */
const failedResponse = (
  message: string,
  status: 'FAILED' | 'UNAVAILABLE' = 'FAILED'
): ApiResponse<AIClassificationResult> => {
  reportAIError(message);
  return {
    ok: false,
    success: false,
    message,
    errorCode: status === 'FAILED' ? 'INTERNAL_ERROR' : 'AI_UNAVAILABLE',
    data: {
      category: 'Belum Terklasifikasi',
      confidence: null,
      status,
      errorMessage: message,
      classifiedAt: new Date().toISOString(),
    },
  };
};

/**
 * - Tugas: Mengklasifikasikan alasan izin praktikan secara online (API AI) dengan fallback otomatis ke klasifier domain & sentimen offline.
 * - Mengurus: Validasi teks alasan, permintaan HTTP ke endpoint AI (dengan token Firebase Auth), dan pemetaan hasil klasifikasi/sentimen.
 * - Berkaitan dengan: `classifyLeaveDomainReason`, `model-edom/sentiment.js`, `firebaseConfig` (`auth`), dan `leaveService.createLeaveRequest`.
 */
export const classifyLeaveReason = async (
  reason: string
): Promise<ApiResponse<AIClassificationResult>> => {
  const text = reason.trim();
  if (!text) {
    return {
      ok: false,
      success: false,
      message: 'Alasan izin tidak boleh kosong.',
      errorCode: 'VALIDATION_ERROR',
    };
  }

  try {
    const rawAiUrl = String(process.env.EXPO_PUBLIC_AI_API_URL || '').trim();
    if (rawAiUrl && !rawAiUrl.includes('.example.com')) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 4500);
      try {
        const token = await auth?.currentUser?.getIdToken().catch(() => '');
        const res = await fetch(rawAiUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({ text }),
          signal: controller.signal,
        });
        if (res.ok) {
          const json = (await res.json().catch(() => null)) as {
            category?: string;
            confidence?: number;
          } | null;
          if (json && typeof json.category === 'string' && json.category.trim()) {
            return {
              ok: true,
              success: true,
              message: 'Analisis kategori izin berhasil dilakukan melalui layanan AI.',
              data: {
                category: json.category.trim(),
                confidence:
                  typeof json.confidence === 'number' && Number.isFinite(json.confidence)
                    ? json.confidence
                    : null,
                status: 'SUCCESS',
                rawLabel: json.category.trim(),
                classifiedAt: new Date().toISOString(),
              },
            };
          }
        }
      } catch {
        // Fallback otomatis ke klasifier domain Indonesia offline
      } finally {
        clearTimeout(timer);
      }
    }

    // 1. Cek kategori izin praktikum Bahasa Indonesia (Sakit, Keluarga, Akademik, Transportasi)
    const domainMatch = classifyLeaveDomainReason(text);
    const sentiment = predictSentiment(text);

    if (domainMatch) {
      return {
        ok: true,
        success: true,
        message: 'Analisis kategori izin berhasil dilakukan secara offline.',
        data: {
          category: domainMatch.category,
          confidence: domainMatch.confidence,
          status: 'SUCCESS',
          rawLabel: sentiment.label
            ? `${domainMatch.category} (${sentiment.label})`
            : domainMatch.category,
          classifiedAt: new Date().toISOString(),
        },
      };
    }

    // 2. Gunakan prediksi model-edom offline apabila kata dikenali oleh vocabulary EDOM
    if (sentiment.status === 'predicted' && sentiment.label) {
      return {
        ok: true,
        success: true,
        message: 'Analisis kategori & sentimen berhasil dilakukan secara offline.',
        data: {
          category: `Keperluan Lainnya (Sentimen: ${sentiment.label})`,
          confidence: 0.72,
          status: 'SUCCESS',
          rawLabel: sentiment.label,
          classifiedAt: new Date().toISOString(),
        },
      };
    }

    // 3. Fallback informatif untuk alasan izin yang memakai kata di luar kosakata model-edom
    if (/[a-zA-Z]{2,}/.test(text)) {
      return {
        ok: true,
        success: true,
        message: 'Alasan diklasifikasikan ke kategori umum secara offline.',
        data: {
          category: 'Keperluan Pribadi / Lainnya',
          confidence: 0.6,
          status: 'SUCCESS',
          rawLabel: 'general_leave',
          classifiedAt: new Date().toISOString(),
        },
      };
    }

    return failedResponse('Komentar belum dapat dianalisis.');
  } catch {
    return failedResponse(
      'Model AI gagal dijalankan. Silakan coba kembali.',
      'UNAVAILABLE'
    );
  }
};
