export type UserRole = 'assistant' | 'student';

export type AssistantSubRole = 'aslab' | 'asprak';

export type SessionStatus = 'PENDING' | 'ACTIVE' | 'CLOSED';

export type LeaveStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export type AIInferenceStatus = 'SUCCESS' | 'FAILED' | 'UNAVAILABLE';

export type AttendancePunctualityStatus = 'ON_TIME' | 'LATE' | 'EXCUSED';

export type FineInvoiceStatus =
  | 'UNPAID'
  | 'PENDING'
  | 'PAID'
  | 'FAILED'
  | 'WAIVED';

export type PaymentStatus = 'pending' | 'success' | 'failed';

export interface UserProfile {
  uid: string;
  id: string; // alias untuk uid (kompatibilitas Sprint 1)
  email: string;
  name: string;
  role: UserRole;
  nim: string; // wajib untuk student, opsional untuk assistant
  classCode?: string; // kode kelas utama terstandar (mis. 'C')
  className: string; // wajib untuk student (mis. 'IF-26-A' atau 'Kelas C'), '' untuk assistant
  class: string; // alias kompatibilitas Sprint 1 untuk className
  assistantRole?: AssistantSubRole | string; // 'aslab' | 'asprak' (Sprint 4)
  assignedLabIds?: string[];
  managedCourseCodes?: string[];
  assignedClasses?: string[]; // daftar kelas yang dipegang Asprak (mis. ['A', 'C'])
  avatar: string; // 2 huruf inisial, mis. 'AS'
  createdAt: string; // ISO 8601 UTC string
  updatedAt: string; // ISO 8601 UTC string
}

export interface LabClass {
  id: string;
  name: string; // mis. 'A1'
  courseCode: string; // mis. 'PAIK6101'
  courseName: string; // mis. 'Dasar Pemrograman'
  assistantId: string;
  assistantName: string;
  studentIds: string[]; // array of user.uid praktikan terdaftar
  totalStudents: number;
  createdAt: string;
  updatedAt: string;
}

export interface Laboratory {
  id: string;
  name: string;
  courseCode?: string;
  courseName?: string;
  locationName?: string;
  latitude: number;
  longitude: number;
  radiusMeters: number;
  gracePeriodMinutes?: number; // default misal 15
  fineAmount?: number | null; // nominal tetap IDR jika dikonfigurasi per lab/global (null untuk hapus)
  aslabId?: string;
  assistantIds?: string[]; // daftar uid Asprak yang ditugaskan
  studentIds?: string[]; // daftar uid Praktikan yang ditempatkan
  description?: string;
  createdAt: string;
  updatedAt: string;
}

export interface CreateLaboratoryInput {
  name: string;
  courseCode?: string;
  courseName?: string;
  locationName?: string;
  latitude: number;
  longitude: number;
  radiusMeters: number;
  gracePeriodMinutes?: number;
  fineAmount?: number | null;
  aslabId?: string;
  assistantIds?: string[];
  studentIds?: string[];
  description?: string;
}

export interface UserDevice {
  id: string;
  token: string;
  provider: 'fcm' | 'expo';
  platform: 'android' | 'ios';
  enabled: boolean;
  updatedAt: string;
}

export interface Session {
  id: string;
  classId?: string; // referensi ke classes/{id}
  laboratoryId?: string; // referensi ke laboratories/{id}
  laboratoryName?: string; // nama tampilan laboratorium, misal 'Lab C1'
  targetClassCode?: string; // kode kelas tujuan (mis. 'C')
  targetClassName?: string; // nama tampilan kelas tujuan (mis. 'Kelas C')
  mainClass?: string; // misal 'Kelas C'
  groupCode?: string; // misal 'C'
  courseName: string;
  courseCode: string;
  moduleCode: string;
  moduleTitle: string;
  className: string;
  class: string; // alias kompatibilitas Sprint 1
  day: string; // mis. 'Senin'
  date: string; // ISO YYYY-MM-DD
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  time: string; // 'HH:mm - HH:mm WIB'
  room: string;
  assistantId: string;
  assistantName: string;
  totalStudents: number;
  status: SessionStatus;
  attendanceOpen?: boolean;
  openedAt: string | null; // 'HH:mm WIB' atau null
  closedAt: string | null; // 'HH:mm WIB' atau null
  notes: string;
  gracePeriodMinutes?: number;
  fineAmount?: number;
  createdAt: string;
  updatedAt: string;
  lastActivityAt?: string | null; // ISO UTC string untuk pengurutan aktivitas terbaru
}

export interface AttendanceRecord {
  id: string; // wajib format `${sessionId}_${studentId}`
  sessionId: string;
  studentId: string; // user.uid praktikan
  studentNim: string;
  studentName: string;
  className: string;
  timestamp: string; // ISO 8601 UTC string
  attendedAt: string; // 'HH:mm WIB'
  status: 'Hadir' | 'EXCUSED';
  attendanceStatus?: AttendancePunctualityStatus;
  lateMinutes?: number;
  fineInvoiceId?: string | null;
  notes: string;
  laboratoryId?: string;
  distanceMeters?: number;
  locationAccuracyMeters?: number | null;
  locationValidatedAt?: string;
  verificationMethod?: AttendanceVerificationMethod;
  verifiedByServer?: boolean;
}

export interface AIClassificationResult {
  category: string; // mis. 'Sakit', 'Keperluan Keluarga', 'Kegiatan Akademik', 'Lainnya', 'Tidak Diketahui'
  confidence: number | null; // 0.0 - 1.0 atau null jika unavailable
  status: AIInferenceStatus;
  rawLabel?: string;
  errorMessage?: string;
  classifiedAt: string; // ISO 8601 UTC string
}

export interface LeaveAttachmentMeta {
  id: string;
  fileName: string;
  fileSize: number;
  mimeType: string;
  storagePath: string;
  downloadUrl?: string;
  uploadedAt: string;
}

export interface LeaveRequest {
  id: string;
  sessionId: string;
  sessionTitle: string; // ringkasan: `${courseName} - ${moduleCode}`
  className: string;
  studentId: string; // user.uid praktikan
  studentNim: string;
  studentName: string;
  reason: string; // alasan ketidakhadiran dari praktikan
  attachments?: LeaveAttachmentMeta[]; // dokumen pendukung (PDF, JPG, PNG)
  aiCategory: string; // hasil prediksi kategori alasan (informasi pendukung)
  aiConfidence: number | null;
  aiStatus: AIInferenceStatus;
  status: LeaveStatus; // WAJIB 'PENDING' saat dibuat; AI tidak boleh mengubah field ini
  reviewedBy: string | null; // uid asisten yang memeriksa
  reviewedByName: string | null;
  reviewedAt: string | null; // ISO 8601 UTC string
  reviewNotes: string;
  createdAt: string; // ISO 8601 UTC string
  updatedAt: string; // ISO 8601 UTC string
}

export type ApiErrorCode =
  | 'UNAUTHENTICATED'
  | 'FORBIDDEN'
  | 'VALIDATION_ERROR'
  | 'NOT_FOUND'
  | 'ALREADY_EXISTS'
  | 'CONFLICT'
  | 'SESSION_NOT_ACTIVE'
  | 'NETWORK_ERROR'
  | 'AI_UNAVAILABLE'
  | 'INTERNAL_ERROR';

export interface ApiResponse<T = unknown> {
  ok: boolean;
  success: boolean; // selalu sama dengan ok (kompatibilitas Sprint 1)
  message: string; // pesan ramah pengguna dalam Bahasa Indonesia
  data?: T;
  errorCode?: ApiErrorCode;
}

export interface CreateSessionInput {
  targetClassCode?: string;
  targetClassName?: string;
  laboratoryName?: string;
  mainClass?: string;
  groupCode?: string;
  courseName: string;
  courseCode: string;
  moduleCode: string;
  moduleTitle: string;
  className: string;
  day: string;
  date: string;
  startTime: string;
  endTime: string;
  room: string;
  laboratoryId?: string;
  totalStudents: number;
  gracePeriodMinutes?: number;
  fineAmount?: number;
  notes?: string;
}

export interface CreateClassInput {
  name: string;
  courseCode: string;
  courseName: string;
  studentIds?: string[];
}

export interface UsePracticumResult {
  classes: LabClass[];
  students: UserProfile[];
  sessions: Session[];
  attendanceList: AttendanceRecord[];
  dataLoading: boolean;
  createSession: (input: CreateSessionInput) => Promise<ApiResponse<Session>>;
  updateSession: (sessionId: string, patch: Partial<CreateSessionInput>) => Promise<ApiResponse<void>>;
  deleteSession: (sessionId: string) => Promise<ApiResponse<void>>;
  openSession: (sessionId: string) => Promise<ApiResponse<void>>;
  closeSession: (sessionId: string) => Promise<ApiResponse<void>>;
  createClass: (input: CreateClassInput) => Promise<ApiResponse<LabClass>>;
  updateClass: (classId: string, patch: Partial<CreateClassInput>) => Promise<ApiResponse<void>>;
  deleteClass: (classId: string) => Promise<ApiResponse<void>>;
  assignStudentToClass: (studentId: string, className: string) => Promise<ApiResponse<void>>;
  recordAttendance: (sessionId: string, notes?: string) => Promise<ApiResponse<AttendanceRecord>>;
  hasStudentAttended: (sessionId: string, studentId: string) => boolean;
  getAttendanceForSession: (sessionId: string) => AttendanceRecord[];
}

export interface UseLeaveResult {
  leaveRequests: LeaveRequest[];
  pendingCount: number;
  loading: boolean;
  submitting: boolean;
  submitLeaveRequest: (
    session: Session,
    reason: string,
    attachments?: LeaveAttachmentMeta[]
  ) => Promise<ApiResponse<LeaveRequest>>;
  reviewLeaveRequest: (
    leaveId: string,
    decision: 'APPROVED' | 'REJECTED',
    reviewNotes?: string
  ) => Promise<ApiResponse<void>>;
}

export interface LaboratoryActivitySummary {
  laboratory: Laboratory;
  ongoingSession: Session | null;
  nextSession: Session | null;
  upcomingSessions: Session[];
}

export interface UseLaboratoriesResult {
  laboratories: Laboratory[];
  loading: boolean;
  createLaboratory: (
    input: CreateLaboratoryInput
  ) => Promise<ApiResponse<Laboratory>>;
  updateLaboratory: (
    laboratoryId: string,
    patch: Partial<CreateLaboratoryInput>
  ) => Promise<ApiResponse<void>>;
  deleteLaboratory: (
    laboratoryId: string
  ) => Promise<ApiResponse<void>>;
}

export interface FineInvoice {
  id: string; // wajib `${sessionId}_${studentId}`
  sessionId: string;
  sessionTitle: string;
  courseCode: string;
  courseName: string;
  laboratoryId: string;
  laboratoryName: string;
  studentId: string;
  studentNim: string;
  studentName: string;
  className: string;
  attendanceId: string;
  attendanceTimestamp: string; // ISO UTC
  sessionStartAt: string; // ISO UTC hasil konversi Asia/Jakarta
  gracePeriodMinutes: number;
  lateMinutes: number;
  amount: number; // nominal tetap IDR (> 0)
  status: FineInvoiceStatus;
  latestOrderId?: string | null;
  paidAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PaymentTransaction {
  orderId: string;
  invoiceId: string;
  studentId: string;
  sessionId: string;
  amount: number;
  provider: 'midtrans_sandbox';
  snapToken?: string;
  redirectUrl?: string;
  paymentType?: string | null;
  midtransTransactionId?: string | null;
  midtransStatus?: string; // settlement, pending, expire, cancel, deny, failure
  status: PaymentStatus;
  paidAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateCheckoutTransactionResult {
  orderId: string;
  snapToken: string;
  redirectUrl: string;
}

export interface UseFinesResult {
  invoices: FineInvoice[]; // untuk student: miliknya sendiri; untuk aslab: seluruh/terfilter lab
  transactions: PaymentTransaction[];
  loading: boolean;
  createCheckoutTransaction: (
    invoiceId: string
  ) => Promise<ApiResponse<CreateCheckoutTransactionResult>>;
  syncTransactionStatus: (orderId: string) => Promise<ApiResponse<PaymentTransaction>>;
}

export type AttendanceVerificationMethod = 'QR' | 'MANUAL_CODE';

export interface AttendanceChallengeSessionSummary {
  id: string;
  courseName: string;
  courseCode: string;
  moduleCode: string;
  moduleTitle: string;
  className: string;
  laboratoryId: string;
  laboratoryName: string;
  room: string;
  assistantId: string;
  assistantName: string;
  date: string;
  day: string;
  startTime: string;
  endTime: string;
  time: string;
  totalStudents: number;
  status: SessionStatus;
  attendanceOpen?: boolean;
  openedAt: string | null;
  closedAt: string | null;
  gracePeriodMinutes: number;
}

export interface AttendanceMonitoringAttendee {
  id: string;
  studentId: string;
  studentName: string;
  studentNim: string;
  className: string;
  attendedAt: string;
  timestamp: string;
  attendanceStatus: AttendancePunctualityStatus;
  lateMinutes: number;
  verificationMethod: AttendanceVerificationMethod | string;
}

export interface AttendanceMonitoringSummary {
  totalStudents: number;
  presentCount: number;
  onTimeCount: number;
  lateCount: number;
  excusedCount: number;
  absentCount: number;
  recentAttendees: AttendanceMonitoringAttendee[];
}

export interface AttendanceChallengePayload {
  sessionId: string;
  attendanceOpen?: boolean;
  qrPayload: string;
  qrExpiresAt: string;
  qrTtlSeconds: number;
  qrDurationSeconds: number;
  manualCode: string;
  manualExpiresAt: string;
  manualTtlSeconds: number;
  manualDurationSeconds: number;
  serverNow: string;
  session: AttendanceChallengeSessionSummary;
  monitoring: AttendanceMonitoringSummary;
}

export interface AttendanceChallengeStatusPayload {
  sessionId: string;
  attendanceOpen: boolean;
  qrPayload?: string;
  qrExpiresAt?: string;
  qrTtlSeconds?: number;
  qrDurationSeconds?: number;
  manualCode?: string;
  manualExpiresAt?: string;
  manualTtlSeconds?: number;
  manualDurationSeconds?: number;
  challenge?: null;
  serverNow: string;
  session: AttendanceChallengeSessionSummary;
  monitoring: AttendanceMonitoringSummary;
}

export interface AttendanceLocationPayload {
  latitude: number;
  longitude: number;
  accuracyMeters: number;
  timestamp: number;
  mocked?: boolean;
}

export interface AttendanceGeofenceSummary {
  status: 'VALID' | 'OUTSIDE_GEOFENCE';
  valid: boolean;
  laboratoryId: string;
  laboratoryName: string;
  distanceMeters: number;
  radiusMeters: number;
  accuracyMeters: number | null;
  validatedAt: string;
}

export interface AttendanceVerifyResult {
  verified: boolean;
  alreadyAttended: boolean;
  sessionId: string;
  method: AttendanceVerificationMethod;
  serverNow: string;
  attendedAtWib: string;
  session: AttendanceChallengeSessionSummary;
  student: {
    uid: string;
    name: string;
    nim: string;
    className: string;
  };
  punctuality: {
    attendanceStatus: AttendancePunctualityStatus;
    lateMinutes: number;
    potentialFineAmount: number;
  };
  geofence?: AttendanceGeofenceSummary;
  existingRecord?: AttendanceRecord;
}

export interface AttendanceSubmitResult {
  ok: boolean;
  record: AttendanceRecord;
  fineInvoice: FineInvoice | null;
  geofence?: AttendanceGeofenceSummary;
  session: AttendanceChallengeSessionSummary;
  monitoring: AttendanceMonitoringSummary;
  serverNow: string;
}


