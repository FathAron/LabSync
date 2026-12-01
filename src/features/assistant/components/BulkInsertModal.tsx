
import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';

import AppModal from '../../../components/AppModal';
import { colors, radius, spacing } from '../../../styles/theme';

import type {
  ApiResponse,
  CreateLaboratoryInput,
  Laboratory,
  UserProfile,
} from '../../../types/models';

type ImportKind = 'laboratory' | 'student' | 'asprak';

interface ReviewRow {
  id: string;
  values: Record<string, string>;
  accepted: boolean;
  denied: boolean;
  saved: boolean;
  saveError?: string;
}

interface ValidationResult {
  errors: string[];
  matchedUser: UserProfile | null;
}

interface Props {
  visible: boolean;
  laboratories: Laboratory[];
  students: UserProfile[];
  asprakUsers: UserProfile[];

  onClose: () => void;

  onCreateLaboratory: (
    input: CreateLaboratoryInput
  ) => Promise<ApiResponse<Laboratory>>;

  onAssignStudentToLaboratory?: (
    laboratoryId: string,
    studentUid: string
  ) => Promise<ApiResponse<void>>;

  onAssignAssistantToLaboratory?: (
    laboratoryId: string,
    assistantUid: string
  ) => Promise<ApiResponse<void>>;
}

const CSV_HEADERS: Record<ImportKind, string[]> = {
  laboratory: [
    'name',
    'courseCode',
    'courseName',
    'locationName',
    'latitude',
    'longitude',
    'radiusMeters',
    'gracePeriodMinutes',
    'description',
  ],
  student: ['nim', 'email', 'uid'],
  asprak: ['nim', 'email', 'uid'],
};

const FIELD_LABELS: Record<string, string> = {
  name: 'Nama Laboratorium',
  courseCode: 'Kode Mata Kuliah',
  courseName: 'Nama Mata Kuliah',
  locationName: 'Lokasi',
  latitude: 'Latitude',
  longitude: 'Longitude',
  radiusMeters: 'Radius (meter)',
  gracePeriodMinutes: 'Grace Period (menit)',
  description: 'Deskripsi',
  nim: 'NIM',
  email: 'Email',
  uid: 'UID (opsional)',
};

const normalizeHeader = (header: string): string => {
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

    description: 'description',
    deskripsi: 'description',

    nim: 'nim',
    nimmahasiswa: 'nim',

    email: 'email',
    uid: 'uid',
  };

  return aliases[value] ?? value;
};

// Parser CSV yang menangani koma di dalam tanda kutip,
// escaped quote, CRLF, dan baris baru di dalam field.
const parseCsvRecords = (input: string): string[][] => {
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

    if (
      (character === '\n' || character === '\r') &&
      !insideQuotes
    ) {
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

const readCsvContent = async (
  uri: string,
  webFile?: { text: () => Promise<string> }
): Promise<string> => {
  if (Platform.OS === 'web') {
    if (!webFile) {
      throw new Error('File CSV tidak dapat dibaca oleh browser.');
    }

    return await webFile.text();
  }

  const csvFile = new File(uri);
  return await csvFile.text();
};

const getFieldKeys = (kind: ImportKind): string[] => {
  return CSV_HEADERS[kind];
};

const getModeTitle = (kind: ImportKind): string => {
  if (kind === 'laboratory') return 'Laboratorium';
  if (kind === 'student') return 'Praktikan';
  return 'Asprak';
};

const getTemplateName = (kind: ImportKind): string => {
  return `template_${kind}_labsync.csv`;
};

const createCsvTemplate = (kind: ImportKind): string => {
  return CSV_HEADERS[kind].join(',');
};

const BulkInsertModal = ({
  visible,
  laboratories,
  students,
  asprakUsers,
  onClose,
  onCreateLaboratory,
  onAssignStudentToLaboratory,
  onAssignAssistantToLaboratory,
}: Props) => {
  const [kind, setKind] = useState<ImportKind>('laboratory');
  const [selectedLabId, setSelectedLabId] = useState('');
  const [rows, setRows] = useState<ReviewRow[]>([]);
  const [fileName, setFileName] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const selectedLab = useMemo(
    () =>
      laboratories.find((lab) => lab.id === selectedLabId) ?? null,
    [laboratories, selectedLabId]
  );

  const userPool = kind === 'student' ? students : asprakUsers;

  const fields = getFieldKeys(kind);

  const resetImport = () => {
    setKind('laboratory');
    setSelectedLabId('');
    setRows([]);
    setFileName('');
    setError('');
  };

  const handleClose = () => {
    if (busy) return;
    resetImport();
    onClose();
  };

  const handleChangeKind = (nextKind: ImportKind) => {
    if (busy) return;

    setKind(nextKind);
    setRows([]);
    setFileName('');
    setError('');
  };

  const getRowValidation = (row: ReviewRow): ValidationResult => {
    const errors: string[] = [];

    if (kind === 'laboratory') {
      const name = row.values.name?.trim() ?? '';
      const latitude = row.values.latitude?.trim() ?? '';
      const longitude = row.values.longitude?.trim() ?? '';

      if (!name) {
        errors.push('Nama laboratorium wajib diisi.');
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

      if (
        radius &&
        (!Number.isFinite(Number(radius)) || Number(radius) <= 0)
      ) {
        errors.push('Radius harus lebih besar dari 0.');
      }

      const gracePeriod = row.values.gracePeriodMinutes?.trim();

      if (
        gracePeriod &&
        (!Number.isFinite(Number(gracePeriod)) ||
          Number(gracePeriod) < 0)
      ) {
        errors.push('Grace period tidak boleh negatif.');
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

    return { errors, matchedUser };
  };

  const handleDownloadTemplate = async () => {
    setError('');

    const csv = `\uFEFF${createCsvTemplate(kind)}`;
    const templateName = getTemplateName(kind);

    try {
      if (Platform.OS === 'web') {
        const blob = new Blob([csv], {
          type: 'text/csv;charset=utf-8;',
        });

        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');

        link.href = url;
        link.download = templateName;
        link.click();

        URL.revokeObjectURL(url);
      } else {
        // Berbagi isi template melalui share sheet perangkat.
        // Untuk menyimpan sebagai file langsung di perangkat,
        // diperlukan integrasi file-sharing tambahan.
        await Share.share({
          title: templateName,
          message: csv,
        });
      }
    } catch {
      setError('Gagal menyiapkan template CSV.');
    }
  };

  const handlePickCsv = async () => {
    if (busy) return;

    setError('');

    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: [
          'text/csv',
          'text/plain',
          'application/vnd.ms-excel',
        ],
        copyToCacheDirectory: true,
        multiple: false,
      });

      if (result.canceled || !result.assets?.length) {
        return;
      }

      const picked = result.assets[0];

      if (!picked.name.toLowerCase().endsWith('.csv')) {
        setError('File harus berformat .csv.');
        return;
      }

      const content = await readCsvContent(picked.uri, picked.file);
      const records = parseCsvRecords(content);

      if (records.length < 2) {
        setError(
          'CSV harus memiliki header dan minimal satu baris data.'
        );
        return;
      }

      const headers = records[0].map(normalizeHeader);

      const recognizedHeaders = headers.filter((header) =>
        fields.includes(header)
      );

      if (recognizedHeaders.length === 0) {
        setError(
          `Header CSV tidak sesuai dengan template ${getModeTitle(kind)}.`
        );
        return;
      }

      if (kind !== 'laboratory') {
        const hasIdentifier = headers.some((header) =>
          ['nim', 'email', 'uid'].includes(header)
        );

        if (!hasIdentifier) {
          setError('CSV harus memiliki kolom NIM, email, atau UID.');
          return;
        }
      }

      const importedRows: ReviewRow[] = records
        .slice(1)
        .map((record, index) => {
          const values: Record<string, string> = {};

          fields.forEach((field) => {
            values[field] = '';
          });

          headers.forEach((header, columnIndex) => {
            if (fields.includes(header)) {
              values[header] = record[columnIndex] ?? '';
            }
          });

          return {
            id: `${Date.now()}_${index}_${Math.random()
              .toString(36)
              .slice(2, 7)}`,
            values,
            accepted: false,
            denied: false,
            saved: false,
          };
        });

      if (importedRows.length === 0) {
        setError('Tidak ditemukan baris data yang dapat diimpor.');
        return;
      }

      setRows(importedRows);
      setFileName(picked.name);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Gagal membaca file CSV.'
      );
    }
  };

  const handleUpdateField = (
    rowId: string,
    field: string,
    value: string
  ) => {
    setRows((previous) =>
      previous.map((row) =>
        row.id === rowId
          ? {
              ...row,
              values: {
                ...row.values,
                [field]: value,
              },
              accepted: false,
              denied: false,
              saveError: undefined,
            }
          : row
      )
    );
  };

  const handleAcceptRow = (row: ReviewRow) => {
    const validation = getRowValidation(row);

    if (validation.errors.length > 0) {
      setError(
        `Baris belum dapat diterima: ${validation.errors[0]}`
      );
      return;
    }

    setError('');

    setRows((previous) =>
      previous.map((item) =>
        item.id === row.id
          ? { ...item, accepted: true, denied: false }
          : item
      )
    );
  };

  const handleDenyRow = (rowId: string) => {
    setRows((previous) =>
      previous.map((row) =>
        row.id === rowId
          ? {
              ...row,
              accepted: false,
              denied: true,
            }
          : row
      )
    );

    setError('');
  };

  const acceptedCount = rows.filter((row) => {
    if (!row.accepted || row.denied || row.saved) return false;
    return getRowValidation(row).errors.length === 0;
  }).length;

  const handleSave = async () => {
    if (busy) return;

    const acceptedRows = rows.filter(
      (row) => row.accepted && !row.denied && !row.saved
    );

    if (acceptedRows.length === 0) {
      setError('Belum ada baris valid yang diterima.');
      return;
    }

    if (kind !== 'laboratory' && !selectedLab) {
      setError('Pilih laboratorium tujuan terlebih dahulu.');
      return;
    }

    setBusy(true);
    setError('');

    let successCount = 0;
    let failureCount = 0;

    try {
      for (const row of acceptedRows) {
        const validation = getRowValidation(row);

        if (validation.errors.length > 0) {
          failureCount++;

          setRows((previous) =>
            previous.map((item) =>
              item.id === row.id
                ? {
                    ...item,
                    saveError: validation.errors.join(' '),
                  }
                : item
            )
          );

          continue;
        }

        try {
          let result: ApiResponse<unknown>;

          if (kind === 'laboratory') {
            const input: CreateLaboratoryInput = {
              name: row.values.name.trim(),
              courseCode:
                row.values.courseCode.trim() || undefined,
              courseName:
                row.values.courseName.trim() || undefined,
              locationName:
                row.values.locationName.trim() || undefined,
              latitude: Number(row.values.latitude),
              longitude: Number(row.values.longitude),
              radiusMeters: row.values.radiusMeters.trim()
                ? Number(row.values.radiusMeters)
                : 50,
              gracePeriodMinutes:
                row.values.gracePeriodMinutes.trim()
                  ? Number(row.values.gracePeriodMinutes)
                  : 15,
              description:
                row.values.description.trim() || undefined,
            };

            result = await onCreateLaboratory(input);
          } else {
            const user = validation.matchedUser;

            if (!user || !selectedLab) {
              throw new Error('Data akun atau laboratorium tidak ditemukan.');
            }

            if (kind === 'student') {
              if (!onAssignStudentToLaboratory) {
                throw new Error(
                  'Fungsi penugasan mahasiswa belum tersedia.'
                );
              }

              result = await onAssignStudentToLaboratory(
                selectedLab.id,
                user.uid
              );
            } else {
              if (!onAssignAssistantToLaboratory) {
                throw new Error(
                  'Fungsi penugasan Asprak belum tersedia.'
                );
              }

              result = await onAssignAssistantToLaboratory(
                selectedLab.id,
                user.uid
              );
            }
          }

          if (!result.ok) {
            throw new Error(result.message);
          }

          successCount++;

          setRows((previous) =>
            previous.map((item) =>
              item.id === row.id
                ? {
                    ...item,
                    saved: true,
                    accepted: false,
                    saveError: undefined,
                  }
                : item
            )
          );
        } catch (err) {
          failureCount++;

          setRows((previous) =>
            previous.map((item) =>
              item.id === row.id
                ? {
                    ...item,
                    saveError:
                      err instanceof Error
                        ? err.message
                        : 'Gagal menyimpan data.',
                  }
                : item
            )
          );
        }
      }

      if (successCount > 0 && failureCount === 0) {
        setError(
          `${successCount} data ${getModeTitle(kind)} berhasil disimpan.`
        );
      } else if (successCount > 0) {
        setError(
          `${successCount} data berhasil disimpan, ${failureCount} data gagal. Periksa pesan pada setiap baris.`
        );
      } else {
        setError(
          'Tidak ada data yang berhasil disimpan. Periksa pesan kesalahan setiap baris.'
        );
      }
    } finally {
      setBusy(false);
    }
  };

  const modeOptions: {
    value: ImportKind;
    label: string;
    icon: keyof typeof Ionicons.glyphMap;
  }[] = [
    {
      value: 'laboratory',
      label: 'Laboratorium',
      icon: 'business-outline',
    },
    {
      value: 'student',
      label: 'Praktikan',
      icon: 'people-outline',
    },
    {
      value: 'asprak',
      label: 'Asprak',
      icon: 'person-outline',
    },
  ];

  return (
    <AppModal
      visible={visible}
      onClose={handleClose}
      title="Bulk Insert CSV"
      description="Unggah template CSV, periksa data, edit jika diperlukan, kemudian simpan data yang diterima."
      maxWidth={760}
      footer={
        <View style={styles.footer}>
          <Pressable
            accessibilityRole="button"
            disabled={busy}
            onPress={handleClose}
            style={styles.secondaryButton}
          >
            <Text style={styles.secondaryButtonText}>Tutup</Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            disabled={busy || acceptedCount === 0}
            onPress={() => void handleSave()}
            style={[
              styles.primaryButton,
              (busy || acceptedCount === 0) &&
                styles.disabledButton,
            ]}
          >
            {busy ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <Ionicons
                name="cloud-upload-outline"
                size={17}
                color="#FFFFFF"
              />
            )}

            <Text style={styles.primaryButtonText}>
              {busy
                ? 'Menyimpan...'
                : `Simpan Data (${acceptedCount})`}
            </Text>
          </Pressable>
        </View>
      }
    >
      <View style={styles.container}>
        <Text style={styles.sectionTitle}>
          Pilih Jenis Data
        </Text>

        <View style={styles.modeRow}>
          {modeOptions.map((option) => {
            const active = kind === option.value;

            return (
              <Pressable
                key={option.value}
                accessibilityRole="button"
                disabled={busy}
                onPress={() => handleChangeKind(option.value)}
                style={[
                  styles.modeButton,
                  active && styles.modeButtonActive,
                ]}
              >
                <Ionicons
                  name={option.icon}
                  size={17}
                  color={active ? '#FFFFFF' : colors.textSecondary}
                />
                <Text
                  style={[
                    styles.modeButtonText,
                    active && styles.modeButtonTextActive,
                  ]}
                >
                  {option.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <View style={styles.infoBox}>
          <Ionicons
            name="information-circle-outline"
            size={19}
            color={colors.primary}
          />
          <Text style={styles.infoText}>
            {kind === 'laboratory'
              ? 'CSV berisi data laboratorium baru. Latitude dan longitude wajib diisi.'
              : kind === 'student'
                ? 'CSV berisi NIM, email, atau UID mahasiswa yang sudah memiliki akun LabSync.'
                : 'CSV berisi NIM, email, atau UID Asprak yang sudah terdaftar di LabSync.'}
          </Text>
        </View>

        {kind !== 'laboratory' && (
          <View style={styles.labPicker}>
            <Text style={styles.sectionTitle}>
              Pilih Laboratorium Tujuan
            </Text>

            {laboratories.length > 0 ? (
              laboratories.map((lab) => {
                const active = selectedLabId === lab.id;

                return (
                  <Pressable
                    key={lab.id}
                    accessibilityRole="button"
                    disabled={busy}
                    onPress={() => {
                      setSelectedLabId(lab.id);
                      setRows([]);
                      setFileName('');
                      setError('');
                    }}
                    style={[
                      styles.labOption,
                      active && styles.labOptionActive,
                    ]}
                  >
                    <View style={styles.radioOuter}>
                      {active && <View style={styles.radioInner} />}
                    </View>

                    <View style={styles.labOptionInfo}>
                      <Text style={styles.labName}>
                        {lab.name}
                      </Text>
                      <Text style={styles.labMeta}>
                        {lab.courseName ||
                          lab.courseCode ||
                          'Mata kuliah belum ditentukan'}
                      </Text>
                    </View>
                  </Pressable>
                );
              })
            ) : (
              <Text style={styles.emptyText}>
                Belum ada laboratorium yang tersedia.
              </Text>
            )}

            {selectedLab && (
              <Text style={styles.selectedLabText}>
                Tujuan: {selectedLab.name}
              </Text>
            )}
          </View>
        )}

        <View style={styles.actionRow}>
          <Pressable
            accessibilityRole="button"
            disabled={busy}
            onPress={() => void handleDownloadTemplate()}
            style={styles.outlineButton}
          >
            <Ionicons
              name="download-outline"
              size={17}
              color={colors.primary}
            />
            <Text style={styles.outlineButtonText}>
              {Platform.OS === 'web'
                ? 'Unduh Template'
                : 'Bagikan Template'}
            </Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            disabled={
              busy ||
              (kind !== 'laboratory' && !selectedLabId)
            }
            onPress={() => void handlePickCsv()}
            style={styles.primaryButton}
          >
            <Ionicons
              name="document-attach-outline"
              size={17}
              color="#FFFFFF"
            />
            <Text style={styles.primaryButtonText}>
              Unggah CSV
            </Text>
          </Pressable>
        </View>

        {fileName ? (
          <View style={styles.fileInfo}>
            <Ionicons
              name="document-text-outline"
              size={17}
              color={colors.primary}
            />
            <Text style={styles.fileName} numberOfLines={1}>
              {fileName}
            </Text>
            <Text style={styles.fileCount}>
              {rows.length} baris
            </Text>
          </View>
        ) : null}

        {error ? (
          <View style={styles.errorBox}>
            <Ionicons
              name="alert-circle-outline"
              size={17}
              color={colors.danger}
            />
            <Text style={styles.errorText}>{error}</Text>
          </View>
        ) : null}

        {rows.length > 0 && (
          <View style={styles.reviewSection}>
            <View style={styles.reviewHeader}>
              <Text style={styles.sectionTitle}>
                Review Data
              </Text>
              <Text style={styles.reviewCount}>
                {rows.filter((row) => row.saved).length} tersimpan /
                {' '}{rows.length} total
              </Text>
            </View>

            {rows.map((row, index) => {
              const validation = getRowValidation(row);

              return (
                <View key={row.id} style={styles.reviewCard}>
                  <View style={styles.reviewCardHeader}>
                    <Text style={styles.rowTitle}>
                      Baris {index + 1}
                    </Text>

                    {row.saved ? (
                      <Text style={styles.savedBadge}>
                        Tersimpan
                      </Text>
                    ) : row.denied ? (
                      <Text style={styles.deniedBadge}>
                        Ditolak
                      </Text>
                    ) : row.accepted ? (
                      <Text style={styles.acceptedBadge}>
                        Diterima
                      </Text>
                    ) : (
                      <Text style={styles.pendingBadge}>
                        Menunggu review
                      </Text>
                    )}
                  </View>

                  {fields.map((field) => (
                    <View key={field} style={styles.field}>
                      <Text style={styles.fieldLabel}>
                        {FIELD_LABELS[field] ?? field}
                      </Text>

                      <TextInput
                        value={row.values[field] ?? ''}
                        onChangeText={(value) =>
                          handleUpdateField(row.id, field, value)
                        }
                        editable={!busy && !row.saved}
                        placeholder={`Isi ${FIELD_LABELS[field] ?? field}`}
                        placeholderTextColor={colors.textMuted}
                        style={styles.input}
                      />
                    </View>
                  ))}

                  {validation.errors.length > 0 && !row.denied && !row.saved && (
                    <View style={styles.validationBox}>
                      {validation.errors.map((message, errorIndex) => (
                        <Text
                          key={`${row.id}_${errorIndex}`}
                          style={styles.validationText}
                        >
                          • {message}
                        </Text>
                      ))}
                    </View>
                  )}

                  {row.saveError ? (
                    <View style={styles.validationBox}>
                      <Text style={styles.validationText}>
                        {row.saveError}
                      </Text>
                    </View>
                  ) : null}

                  {!row.saved && (
                    <View style={styles.rowActions}>
                      <Pressable
                        accessibilityRole="button"
                        disabled={busy || validation.errors.length > 0}
                        onPress={() => handleAcceptRow(row)}
                        style={[
                          styles.acceptButton,
                          (busy || validation.errors.length > 0) &&
                            styles.disabledButton,
                        ]}
                      >
                        <Ionicons
                          name="checkmark-circle-outline"
                          size={16}
                          color="#FFFFFF"
                        />
                        <Text style={styles.rowButtonText}>
                          Accept
                        </Text>
                      </Pressable>

                      <Pressable
                        accessibilityRole="button"
                        disabled={busy}
                        onPress={() => handleDenyRow(row.id)}
                        style={styles.denyButton}
                      >
                        <Ionicons
                          name="close-circle-outline"
                          size={16}
                          color={colors.danger}
                        />
                        <Text style={styles.denyButtonText}>
                          Deny
                        </Text>
                      </Pressable>
                    </View>
                  )}
                </View>
              );
            })}
          </View>
        )}
      </View>
    </AppModal>
  );
};

const styles = StyleSheet.create({
  container: {
    gap: spacing.md,
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: colors.text,
  },
  modeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  modeButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  modeButtonActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  modeButtonText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  modeButtonTextActive: {
    color: '#FFFFFF',
  },
  infoBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: colors.borderLight,
  },
  infoText: {
    flex: 1,
    fontSize: 12,
    color: colors.textSecondary,
    lineHeight: 18,
  },
  labPicker: {
    gap: spacing.sm,
  },
  labOption: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: colors.borderLight,
  },
  labOptionActive: {
    borderColor: colors.primary,
    backgroundColor: '#FFF5F9',
  },
  radioOuter: {
    width: 19,
    height: 19,
    borderRadius: 20,
    borderWidth: 1.5,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioInner: {
    width: 9,
    height: 9,
    borderRadius: 10,
    backgroundColor: colors.primary,
  },
  labOptionInfo: {
    flex: 1,
  },
  labName: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.text,
  },
  labMeta: {
    fontSize: 11,
    color: colors.textMuted,
    marginTop: 2,
  },
  selectedLabText: {
    color: colors.primary,
    fontSize: 12,
    fontWeight: '700',
  },
  emptyText: {
    fontSize: 12,
    color: colors.textMuted,
  },
  actionRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  outlineButton: {
    flex: 1,
    minWidth: 130,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: spacing.md,
    paddingVertical: 11,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.primary,
    backgroundColor: colors.surface,
  },
  outlineButtonText: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.primary,
  },
  primaryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: spacing.md,
    paddingVertical: 11,
    borderRadius: radius.md,
    backgroundColor: colors.primary,
  },
  primaryButtonText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  disabledButton: {
    opacity: 0.45,
  },
  fileInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.sm,
    borderWidth: 1,
    borderColor: colors.borderLight,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceSubtle,
  },
  fileName: {
    flex: 1,
    fontSize: 12,
    fontWeight: '700',
    color: colors.text,
  },
  fileCount: {
    fontSize: 11,
    color: colors.textMuted,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.dangerSoft,
    borderWidth: 1,
    borderColor: colors.danger,
  },
  errorText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: colors.dangerDark,
    lineHeight: 17,
  },
  reviewSection: {
    gap: spacing.md,
  },
  reviewHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  reviewCount: {
    fontSize: 11,
    color: colors.textMuted,
  },
  reviewCard: {
    gap: spacing.sm,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.borderLight,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
  },
  reviewCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  rowTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.text,
  },
  savedBadge: {
    fontSize: 11,
    fontWeight: '800',
    color: '#16803D',
  },
  acceptedBadge: {
    fontSize: 11,
    fontWeight: '800',
    color: '#16803D',
  },
  deniedBadge: {
    fontSize: 11,
    fontWeight: '800',
    color: colors.danger,
  },
  pendingBadge: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.textMuted,
  },
  field: {
    gap: 4,
  },
  fieldLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  input: {
    minHeight: 38,
    paddingHorizontal: spacing.sm,
    paddingVertical: 7,
    borderWidth: 1,
    borderColor: colors.borderLight,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceSubtle,
    color: colors.text,
    fontSize: 12,
  },
  validationBox: {
    padding: spacing.sm,
    borderRadius: radius.md,
    backgroundColor: colors.dangerSoft,
    gap: 3,
  },
  validationText: {
    fontSize: 11,
    color: colors.dangerDark,
    lineHeight: 16,
  },
  rowActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  acceptButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: spacing.md,
    paddingVertical: 9,
    borderRadius: radius.md,
    backgroundColor: '#16803D',
  },
  denyButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: spacing.md,
    paddingVertical: 9,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.danger,
    backgroundColor: colors.surface,
  },
  rowButtonText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  denyButtonText: {
    fontSize: 11,
    fontWeight: '800',
    color: colors.danger,
  },
  footer: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    gap: spacing.sm,
  },
  secondaryButton: {
    paddingHorizontal: spacing.md,
    paddingVertical: 11,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceSubtle,
  },
  secondaryButtonText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textSecondary,
  },
});

export default BulkInsertModal;
