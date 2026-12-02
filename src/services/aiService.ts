import type { AIClassificationResult, ApiResponse } from '../types/models';
import { classifyLeaveDomainReason } from '../utils/leaveAiClassifier';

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
export const setAIErrorReporter = (reporter: AIErrorReporter | null): void => {
  aiErrorReporter = reporter;
};

// eslint-disable-next-line @typescript-eslint/no-require-imports
const sentimentModule = require('../../model-edom/sentiment.js') as SentimentModule;
const sentimentModel = require('../../model-edom/model-edom.json') as unknown;
const predictSentiment = sentimentModule.createSentimentClassifier(sentimentModel);

const reportAIError = (message: string): void => {
  try {
    aiErrorReporter?.('ai', message);
  } catch {
    // Kegagalan pelaporan tidak boleh menggagalkan pengajuan izin.
  }
};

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
