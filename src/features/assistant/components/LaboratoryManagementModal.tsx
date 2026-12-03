import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import AppModal from '../../../components/AppModal';
import EmptyState from '../../../components/EmptyState';
import LabGeofenceMapPreview from './LabGeofenceMapPreview';
import { getCurrentCoordinates } from '../../../services/locationService';
import {
  checkLocationPermission,
  openDeviceSettings,
} from '../../../services/permissionService';
import { colors, radius, spacing } from '../../../styles/theme';

import type {
  ApiResponse,
  CreateLaboratoryInput,
  Laboratory,
  UserProfile,
} from '../../../types/models';

type Props = {
  visible: boolean;
  laboratories: Laboratory[];
  onClose: () => void;
  onCreateLaboratory: (
    input: CreateLaboratoryInput
  ) => Promise<ApiResponse<Laboratory>>;
  onUpdateLaboratory: (
    laboratoryId: string,
    patch: Partial<CreateLaboratoryInput>
  ) => Promise<ApiResponse<void>>;
  onDeleteLaboratory: (
    laboratoryId: string
  ) => Promise<ApiResponse<void>>;
    asprakUsers?: UserProfile[];
  asprakLoading?: boolean;
  onAssignAssistantToLaboratory?: (
    laboratoryId: string,
    assistantUid: string
  ) => Promise<ApiResponse<void>>;
  onRemoveAssistantFromLaboratory?: (
    laboratoryId: string,
    assistantUid: string
  ) => Promise<ApiResponse<void>>;
  onMoveAssistantBetweenLaboratories?: (
    sourceLaboratoryId: string,
    destinationLaboratoryId: string,
    assistantUid: string
  ) => Promise<ApiResponse<void>>;
    students?: UserProfile[];

  onAssignStudentToLaboratory?: (
    laboratoryId: string,
    studentUid: string
  ) => Promise<ApiResponse<void>>;

  onRemoveStudentFromLaboratory?: (
    laboratoryId: string,
    studentUid: string
  ) => Promise<ApiResponse<void>>;

  onMoveStudentBetweenLaboratories?: (
    sourceLaboratoryId: string,
    destinationLaboratoryId: string,
    studentUid: string
  ) => Promise<ApiResponse<void>>;
};

type FieldProps = {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder: string;
  keyboardType?:
    | 'default'
    | 'numeric'
    | 'numbers-and-punctuation';
  multiline?: boolean;
};

/**
 * Komponen input field standar untuk formulir data laboratorium.
 * - Tugas: Menampilkan label dan `TextInput` dengan dukungan keyboard numerik maupun multiline.
 * - Mengurus: Nilai input dan callback `onChangeText` pada form laboratorium.
 * - Berkaitan dengan: `LaboratoryManagementModal`.
 */
const Field = ({
  label,
  value,
  onChangeText,
  placeholder,
  keyboardType = 'default',
  multiline = false,
}: FieldProps) => (
  <View style={styles.field}>
    <Text style={styles.label}>{label}</Text>
    <TextInput
      value={value}
      onChangeText={onChangeText}
      placeholder={placeholder}
      placeholderTextColor={colors.textMuted}
      keyboardType={keyboardType}
      multiline={multiline}
      style={[styles.input, multiline && styles.multiline]}
    />
  </View>
);

/**
 * Modal pengelolaan lokasi laboratorium, geofencing, Asprak bertugas, dan praktikan lab.
 * - Tugas: Menyediakan CRUD laboratorium, pengambilan koordinat GPS, pratinjau peta geofence, serta assign/remove/pindah Asprak & mahasiswa.
 * - Mengurus: State form lab, picker Asprak/mahasiswa, state pemindahan antar-lab, `busy`, `locating`, `error`, dan `success`.
 * - Berkaitan dengan: `AppModal`, `LabGeofenceMapPreview`, `locationService`, `permissionService`, dan service laboratorium.
 */
const LaboratoryManagementModal = ({
  visible,
  laboratories,
  onClose,
  onCreateLaboratory,
  onUpdateLaboratory,
  onDeleteLaboratory,
  asprakUsers = [],
  asprakLoading = false,
  onAssignAssistantToLaboratory,
  onRemoveAssistantFromLaboratory,
  onMoveAssistantBetweenLaboratories,
  students = [],
  onAssignStudentToLaboratory,
  onRemoveStudentFromLaboratory,
  onMoveStudentBetweenLaboratories,
}: Props) => {
  const [selectedLabId, setSelectedLabId] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [asprakPickerLabId, setAsprakPickerLabId] =
    useState<string | null>(null);
  const [asprakMoveSelection, setAsprakMoveSelection] =
    useState<{
      sourceLabId: string;
      assistantUid: string;
    } | null>(null);

  const [studentPickerLabId, setStudentPickerLabId] = useState<string | null>(null);

  const [studentMoveSelection, setStudentMoveSelection] = useState<{
    sourceLabId: string;
    studentUid: string;
  } | null>(null);

  const [name, setName] = useState('');
  const [latitude, setLatitude] = useState('');
  const [courseCode, setCourseCode] = useState('');
  const [courseName, setCourseName] = useState('');
  const [locationName, setLocationName] = useState('');
  const [longitude, setLongitude] = useState('');
  const [radiusMeters, setRadiusMeters] = useState('50');
  const [gracePeriodMinutes, setGracePeriodMinutes] = useState('15');
  const [fineAmount, setFineAmount] = useState('');
  const [description, setDescription] = useState('');

  const [busy, setBusy] = useState(false);
  const [locating, setLocating] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [canOpenSettings, setCanOpenSettings] = useState(false);

  const selectedLab = useMemo(
    () => laboratories.find((item) => item.id === selectedLabId) ?? null,
    [laboratories, selectedLabId]
  );

  /**
   * Mengatur ulang seluruh state formulir laboratorium ke nilai default.
   * - Tugas: Mengosongkan input field, menutup mode edit, dan membersihkan pesan error/sukses.
   * - Mengurus: State input form dan status UI `LaboratoryManagementModal`.
   * - Berkaitan dengan: `handleClose`.
   */
  const resetFormState = () => {
    setSelectedLabId(null);
    setEditing(false);
    setName('');
    setCourseCode('');
    setCourseName('');
    setLocationName('');
    setGracePeriodMinutes('15');
    setFineAmount('');
    setLatitude('');
    setLongitude('');
    setRadiusMeters('50');
    setDescription('');
    setError('');
    setSuccess('');
    setCanOpenSettings(false);
  };

  /**
   * Menutup modal pengelolaan laboratorium jika tidak ada proses simpan atau GPS yang berjalan.
   * - Tugas: Mereset state form lalu memanggil `onClose`.
   * - Mengurus: Siklus tutup modal dan penjagaan state `busy` / `locating`.
   * - Berkaitan dengan: `resetFormState` dan `AppModal`.
   */
  const handleClose = () => {
    if (busy || locating) return;
    resetFormState();
    onClose();
  };

  /**
   * Membuka form dalam mode penambahan laboratorium baru.
   * - Tugas: Mengisi nilai default radius/grace period, mengosongkan field lain, dan mengaktifkan `editing`.
   * - Mengurus: State form laboratorium dan `selectedLabId`.
   * - Berkaitan dengan: `LaboratoryManagementModal`.
   */
  const startCreate = () => {
    setSelectedLabId(null);
    setName('');
    setCourseCode('');
    setCourseName('');
    setLocationName('');
    setGracePeriodMinutes('15');
    setFineAmount('');
    setLatitude('');
    setLongitude('');
    setRadiusMeters('50');
    setDescription('');
    setError('');
    setSuccess('');
    setCanOpenSettings(false);
    setEditing(true);
  };

  /**
   * Membuka form dalam mode ubah untuk laboratorium yang dipilih.
   * - Tugas: Memuat seluruh properti `Laboratory` ke dalam state input form dan mengaktifkan `editing`.
   * - Mengurus: State form laboratorium dan `selectedLabId`.
   * - Berkaitan dengan: `LaboratoryManagementModal`.
   */
  const startEdit = (lab: Laboratory) => {
    setSelectedLabId(lab.id);
    setName(lab.name);
    setCourseCode(lab.courseCode ?? '');
    setCourseName(lab.courseName ?? '');
    setLocationName(lab.locationName ?? '');
    setLatitude(String(lab.latitude));
    setLongitude(String(lab.longitude));
    setRadiusMeters(String(lab.radiusMeters));
    setGracePeriodMinutes(
      String(lab.gracePeriodMinutes ?? 15)
    );
    setFineAmount(lab.fineAmount !== undefined ? String(lab.fineAmount) : '');
    setDescription(lab.description ?? '');
    setError('');
    setSuccess('');
    setCanOpenSettings(false);
    setEditing(true);
  };

  /**
   * Mengambil koordinat GPS perangkat saat ini untuk mengisi field latitude dan longitude.
   * - Tugas: Memanggil `getCurrentCoordinates()` dan menangani pengecekan izin lokasi jika gagal.
   * - Mengurus: State `latitude`, `longitude`, `locating`, `error`, dan `canOpenSettings`.
   * - Berkaitan dengan: `locationService` dan `permissionService`.
   */
  const handleUseCurrentLocation = async () => {
    if (locating || busy) return;

    setError('');
    setCanOpenSettings(false);
    setLocating(true);

    try {
      const coords = await getCurrentCoordinates();
      setLatitude(coords.latitude.toFixed(6));
      setLongitude(coords.longitude.toFixed(6));
    } catch (err) {
      const perm = await checkLocationPermission();
      setCanOpenSettings(Boolean(perm.shouldOpenSettings));
      setError(
        err instanceof Error && err.message
          ? err.message
          : 'Gagal mengambil lokasi perangkat saat ini.'
      );
    } finally {
      setLocating(false);
    }
  };

  /**
   * Memvalidasi seluruh input laboratorium lalu menyimpan data baru atau pembaruan ke database.
   * - Tugas: Mengecek kelengkapan field, validitas koordinat/radius/grace period/denda, lalu memanggil `onCreateLaboratory` atau `onUpdateLaboratory`.
   * - Mengurus: State `busy`, `editing`, `error`, `success`, dan `selectedLabId`.
   * - Berkaitan dengan: `onCreateLaboratory` dan `onUpdateLaboratory`.
   */
  const handleSave = async () => {
    if (busy) return;

    setError('');
    setCanOpenSettings(false);

    const parsedLat = Number(latitude.replace(',', '.'));
    const parsedLng = Number(longitude.replace(',', '.'));
    const parsedRadius = Number(radiusMeters);
    const parsedGracePeriod = Number(gracePeriodMinutes);
    const trimmedFineAmount = fineAmount.trim();
    const parsedFineAmount = trimmedFineAmount ? Number(trimmedFineAmount) : undefined;

    if (!name.trim()) {
      setError('Nama laboratorium wajib diisi.');
      return;
    }

    if (!courseCode.trim() || !courseName.trim()) {
      setError('Kode dan nama mata kuliah wajib diisi.');
      return;
    }

    if (!locationName.trim()) {
      setError('Lokasi laboratorium wajib diisi.');
      return;
    }

    if (
      !latitude.trim() ||
      !Number.isFinite(parsedLat) ||
      parsedLat < -90 ||
      parsedLat > 90
    ) {
      setError('Latitude harus berupa angka valid antara -90 sampai 90.');
      return;
    }

    if (
      !longitude.trim() ||
      !Number.isFinite(parsedLng) ||
      parsedLng < -180 ||
      parsedLng > 180
    ) {
      setError('Longitude harus berupa angka valid antara -180 sampai 180.');
      return;
    }

    if (parsedLat === 0 && parsedLng === 0) {
      setError('Koordinat GPS (0, 0) belum valid. Ambil titik lokasi laboratorium sebenarnya.');
      return;
    }

    if (
      !radiusMeters.trim() ||
      !Number.isFinite(parsedRadius) ||
      parsedRadius < 10 ||
      parsedRadius > 5000
    ) {
      setError('Radius presensi harus antara 10 sampai 5000 meter.');
      return;
    }

    if (
      !gracePeriodMinutes.trim() ||
      !Number.isInteger(parsedGracePeriod) ||
      parsedGracePeriod < 0
    ) {
      setError('Grace period harus berupa bilangan bulat minimal 0 menit.');
      return;
    }

    if (
      parsedFineAmount !== undefined &&
      (!Number.isFinite(parsedFineAmount) || parsedFineAmount <= 0)
    ) {
      setError('Nominal denda harus berupa angka lebih besar dari 0.');
      return;
    }

    setBusy(true);

    try {
      const payload: CreateLaboratoryInput = {
        name: name.trim(),
        courseCode: courseCode.trim(),
        courseName: courseName.trim(),
        locationName: locationName.trim(),
        latitude: parsedLat,
        longitude: parsedLng,
        radiusMeters: Math.round(parsedRadius),
        gracePeriodMinutes: parsedGracePeriod,
        ...(parsedFineAmount !== undefined
          ? { fineAmount: Math.round(parsedFineAmount) }
          : selectedLab
          ? { fineAmount: null }
          : {}),
        description: description.trim(),
      };

      const result = selectedLab
        ? await onUpdateLaboratory(selectedLab.id, payload)
        : await onCreateLaboratory(payload);

      if (result.ok) {
        setEditing(false);
        setSuccess(result.message || 'Laboratorium berhasil disimpan.');

        if ('data' in result && result.data) {
          setSelectedLabId(result.data.id);
        }
      } else {
        setSuccess('');
        setError(result.message);
      }
    } finally {
      setBusy(false);
    }
  };

  /**
   * Meminta konfirmasi pengguna lalu menghapus laboratorium yang dipilih.
   * - Tugas: Menampilkan dialog konfirmasi (web/native) sebelum menjalankan `onDeleteLaboratory`.
   * - Mengurus: State `busy`, `selectedLabId`, `editing`, dan `error`.
   * - Berkaitan dengan: `onDeleteLaboratory`.
   */
  const handleDelete = (lab: Laboratory) => {
    const message =
      `Laboratorium ${lab.name} akan dihapus dari daftar. ` +
      'Laboratorium yang masih dipakai sesi tidak dapat dihapus.';

    const executeDelete = async () => {
      setBusy(true);
      setError('');

      try {
        const result = await onDeleteLaboratory(lab.id);

        if (result.ok) {
          setSelectedLabId(null);
          setEditing(false);
          setError('');
        } else {
          setError(result.message);
        }
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : 'Gagal menghapus laboratorium.'
        );
      } finally {
        setBusy(false);
      }
    };

    if (Platform.OS === 'web') {
      if (window.confirm(`Hapus Laboratorium?\n\n${message}`)) {
        void executeDelete();
      }
      return;
    }

    Alert.alert('Hapus Laboratorium?', message, [
      { text: 'Batal', style: 'cancel' },
      {
        text: 'Hapus',
        style: 'destructive',
        onPress: () => {
          void executeDelete();
        },
      },
    ]);
  };

  return (
    <AppModal
      visible={visible}
      onClose={handleClose}
      title="Kelola Lokasi Laboratorium"
      description="Atur titik koordinat dan radius presensi setiap lab sebagai acuan Maps dan validasi presensi."
      maxWidth={640}
    >
      <View style={styles.topRow}>
        <Text style={styles.sectionTitle}>
          Daftar Laboratorium ({laboratories.length})
        </Text>

        <Pressable
          accessibilityRole="button"
          onPress={startCreate}
          style={styles.addBtn}
        >
          <Ionicons name="add" size={16} color={colors.primaryText} />
          <Text style={styles.addBtnText}>Tambah Lab</Text>
        </Pressable>
      </View>

      {/* FORM */}
      {editing ? (
        <View style={styles.formBox}>
          <Text style={styles.formTitle}>
            {selectedLab ? `Ubah ${selectedLab.name}` : 'Tambah Laboratorium Baru'}
          </Text>

          <Field
            label="Nama Laboratorium *"
            value={name}
            onChangeText={setName}
            placeholder="Lab B (Gedung E Lantai 2)"
          />

          <Field
            label="Kode Mata Kuliah *"
            value={courseCode}
            onChangeText={setCourseCode}
            placeholder="Contoh: IF101"
          />

          <Field
            label="Nama Mata Kuliah *"
            value={courseName}
            onChangeText={setCourseName}
            placeholder="Contoh: Pemrograman Dasar"
          />

          <Field
            label="Lokasi Laboratorium *"
            value={locationName}
            onChangeText={setLocationName}
            placeholder="Contoh: Gedung E Lantai 2"
          />

          <Pressable
            accessibilityRole="button"
            onPress={handleUseCurrentLocation}
            disabled={locating || busy}
            style={[
              styles.gpsBtn,
              (locating || busy) && styles.disabledBtn,
            ]}
          >
            {locating ? (
              <ActivityIndicator size="small" color={colors.accent} />
            ) : (
              <Ionicons name="locate-outline" size={17} color={colors.accent} />
            )}
            <Text style={styles.gpsBtnText}>
              {locating ? 'Mengambil koordinat GPS...' : 'Gunakan Koordinat GPS Saat Ini'}
            </Text>
          </Pressable>

          <View style={styles.row}>
            <View style={styles.half}>
              <Field
                label="Latitude *"
                value={latitude}
                onChangeText={setLatitude}
                placeholder="-6.973007"
                keyboardType="numbers-and-punctuation"
              />
            </View>

            <View style={styles.half}>
              <Field
                label="Longitude *"
                value={longitude}
                onChangeText={setLongitude}
                placeholder="107.630432"
                keyboardType="numbers-and-punctuation"
              />
            </View>
          </View>

          <Field
            label="Radius Presensi (meter) *"
            value={radiusMeters}
            onChangeText={setRadiusMeters}
            placeholder="50"
            keyboardType="numeric"
          />

          <LabGeofenceMapPreview
            name={name}
            latitudeText={latitude}
            longitudeText={longitude}
            radiusText={radiusMeters}
          />

          <Field
            label="Grace Period (menit) *"
            value={gracePeriodMinutes}
            onChangeText={setGracePeriodMinutes}
            placeholder="15"
            keyboardType="numeric"
          />

          <Field
            label="Nominal Denda Keterlambatan (Rp, opsional)"
            value={fineAmount}
            onChangeText={setFineAmount}
            placeholder="10000"
            keyboardType="numeric"
          />

          <Field
            label="Keterangan Lokasi (opsional)"
            value={description}
            onChangeText={setDescription}
            placeholder="Gedung Informatika Lantai 3, Ruang A-304"
            multiline
          />

          <View style={styles.formActions}>
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                setEditing(false);
                setError('');
                setCanOpenSettings(false);
              }}
              style={styles.cancelBtn}
            >
              <Text style={styles.cancelText}>Batal</Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              onPress={handleSave}
              disabled={busy}
              style={[styles.saveBtn, busy && styles.disabledBtn]}
            >
              {busy ? (
                <ActivityIndicator size="small" color={colors.primaryText} />
              ) : (
                <Text style={styles.saveText}>Simpan Lab</Text>
              )}
            </Pressable>
          </View>
        </View>
      ) : null}

      {/* SUCCESS */}
      {success ? (
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: spacing.xs,
            backgroundColor: '#E8F5E9',
            borderWidth: 1,
            borderColor: '#A5D6A7',
            padding: spacing.md,
            borderRadius: radius.md,
            marginBottom: spacing.md,
          }}
        >
          <Ionicons
            name="checkmark-circle-outline"
            size={16}
            color="#16803D"
          />
          <Text
            style={{
              flex: 1,
              color: '#166534',
              fontSize: 12,
              fontWeight: '600',
            }}
          >
            {success}
          </Text>
        </View>
      ) : null}

      {/* ERROR */}
      {error ? (
        <View style={styles.errorBox}>
          <Ionicons name="alert-circle" size={16} color={colors.danger} />
          <Text style={styles.errorText}>{error}</Text>
          {canOpenSettings ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                void openDeviceSettings();
              }}
              style={styles.settingsLink}
            >
              <Text style={styles.settingsLinkText}>Buka Pengaturan</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {/* LAB LIST */}
      {laboratories.length === 0 && !editing ? (
        <EmptyState
          icon="location-outline"
          title="Belum ada laboratorium"
          message="Tambahkan laboratorium untuk menetapkan lokasi dan radius presensi mahasiswa."
        />
      ) : (
        laboratories.map((lab) => {
          const isSelected = selectedLab?.id === lab.id;
          
          const assignedAsprakIds = lab.assistantIds ?? [];

          const assignedAsprakUsers = asprakUsers.filter(
            (user) => assignedAsprakIds.includes(user.uid)
          );
          
          const assignedStudentIds = lab.studentIds ?? [];

          const assignedStudents = students.filter((student) =>
            assignedStudentIds.includes(student.uid)
          );

          const sameCourseStudentIds = new Set(
            laboratories
              .filter(
                (other) =>
                  other.id === lab.id ||
                  (Boolean(lab.courseCode) && other.courseCode === lab.courseCode)
              )
              .flatMap((other) => other.studentIds ?? [])
          );

          const availableStudents = students.filter(
            (student) => !sameCourseStudentIds.has(student.uid)
          );

          const availableStudentMoveLabs =
            studentMoveSelection?.sourceLabId === lab.id
              ? laboratories.filter(
                  (destinationLab) =>
                    destinationLab.id !== lab.id &&
                    Boolean(lab.courseCode) &&
                    destinationLab.courseCode === lab.courseCode &&
                    (!destinationLab.aslabId ||
                      !lab.aslabId ||
                      destinationLab.aslabId === lab.aslabId) &&
                    !(destinationLab.studentIds ?? []).includes(
                      studentMoveSelection.studentUid
                    )
                )
              : [];

          const availableAsprakUsers = asprakUsers.filter(
            (user) => !assignedAsprakIds.includes(user.uid)
          );

          const moveSelection =
            asprakMoveSelection?.sourceLabId === lab.id
              ? asprakMoveSelection
              : null;

          return (
            <View
              key={lab.id}
              style={[styles.labItem, isSelected && styles.labItemSelected]}
            >
              <View style={styles.labInfo}>
                <View style={styles.labTitleRow}>
                  <Text style={styles.labName}>{lab.name}</Text>
                  <View style={styles.radiusPill}>
                    <Ionicons name="radio" size={11} color={colors.accent} />
                    <Text style={styles.radiusText}>{lab.radiusMeters} m</Text>
                  </View>
                </View>

                <Text style={styles.labCoords}>
                  {lab.latitude.toFixed(6)}, {lab.longitude.toFixed(6)}
                </Text>

                {lab.description ? (
                  <Text style={styles.labDesc}>{lab.description}</Text>
                ) : null}

                <View style={styles.asprakSection}>
                  <Text style={styles.asprakTitle}>
                    Asprak ({assignedAsprakUsers.length})
                  </Text>

                  {asprakLoading ? (
                    <ActivityIndicator
                      size="small"
                      color={colors.primary}
                    />
                  ) : assignedAsprakUsers.length > 0 ? (
                    assignedAsprakUsers.map((user) => (
                      <View key={user.uid} style={styles.assignedAsprakRow}>
                        <Text style={styles.asprakName}>
                          {user.name} ({user.nim || user.email})
                        </Text>

                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`Pindahkan ${user.name}`}
                          onPress={() => {
                            setAsprakPickerLabId(null);
                            setAsprakMoveSelection({
                              sourceLabId: lab.id,
                              assistantUid: user.uid,
                            });
                          }}
                          style={styles.moveAsprakBtn}
                        >
                          <Ionicons
                            name="swap-horizontal-outline"
                            size={17}
                            color={colors.primary}
                          />
                        </Pressable>

                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`Hapus penugasan ${user.name}`}
                          disabled={busy || !onRemoveAssistantFromLaboratory}
                          onPress={() => {
                            if (!onRemoveAssistantFromLaboratory || busy) return;

                            const message =
                              `Keluarkan ${user.name} dari laboratorium ${lab.name}?`;

                            const executeRemoval = async () => {
                              setBusy(true);
                              setError('');

                              try {
                                const result = await onRemoveAssistantFromLaboratory(
                                  lab.id,
                                  user.uid
                                );

                                if (!result.ok) {
                                  setError(result.message);
                                }
                              } catch (err) {
                                setError(
                                  err instanceof Error
                                    ? err.message
                                    : 'Gagal menghapus penugasan Asprak.'
                                );
                              } finally {
                                setBusy(false);
                              }
                            };

                            if (Platform.OS === 'web') {
                              if (window.confirm(message)) {
                                void executeRemoval();
                              }
                              return;
                            }

                            Alert.alert(
                              'Hapus Penugasan Asprak',
                              message,
                              [
                                { text: 'Batal', style: 'cancel' },
                                {
                                  text: 'Hapus',
                                  style: 'destructive',
                                  onPress: () => {
                                    void executeRemoval();
                                  },
                                },
                              ]
                            );
                          }}
                          style={styles.removeAsprakBtn}
                        >
                          <Ionicons
                            name="person-remove-outline"
                            size={17}
                            color={colors.danger}
                          />
                        </Pressable>
                      </View>
                    ))
                  ) : (
                    <Text style={styles.asprakEmpty}>
                      Belum ada Asprak yang ditugaskan.
                    </Text>
                  )}
                </View>
                <View style={styles.asprakSection}>
                  <Text style={styles.asprakTitle}>Mahasiswa</Text>

                  {assignedStudents.length === 0 ? (
                    <Text style={styles.asprakEmpty}>
                      Belum ada mahasiswa di laboratorium ini.
                    </Text>
                  ) : (
                    assignedStudents.map((student) => (
                      <View key={student.uid} style={styles.assignedAsprakRow}>
                        <Text style={styles.asprakName}>
                          {student.name} ({student.nim || student.email || student.uid})
                        </Text>

                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`Pindahkan mahasiswa ${student.name}`}
                          onPress={() => {
                            setStudentPickerLabId(null);
                            setStudentMoveSelection({
                              sourceLabId: lab.id,
                              studentUid: student.uid,
                            });
                          }}
                          style={styles.moveAsprakBtn}
                        >
                          <Ionicons
                            name="swap-horizontal-outline"
                            size={17}
                            color={colors.primary}
                          />
                        </Pressable>

                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={`Hapus mahasiswa ${student.name}`}
                          disabled={busy || !onRemoveStudentFromLaboratory}
                          onPress={() => {
                            if (!onRemoveStudentFromLaboratory || busy) return;

                            const message =
                              `Keluarkan ${student.name} dari laboratorium ${lab.name}?`;

                            const executeRemoval = async () => {
                              setBusy(true);
                              setError('');

                              try {
                                const result = await onRemoveStudentFromLaboratory(
                                  lab.id,
                                  student.uid
                                );

                                if (!result.ok) {
                                  setError(result.message);
                                }
                              } catch (err) {
                                setError(
                                  err instanceof Error
                                    ? err.message
                                    : 'Gagal menghapus mahasiswa dari laboratorium.'
                                );
                              } finally {
                                setBusy(false);
                              }
                            };

                            if (Platform.OS === 'web') {
                              if (window.confirm(message)) {
                                void executeRemoval();
                              }
                              return;
                            }

                            Alert.alert('Hapus Mahasiswa', message, [
                              { text: 'Batal', style: 'cancel' },
                              {
                                text: 'Hapus',
                                style: 'destructive',
                                onPress: () => {
                                  void executeRemoval();
                                },
                              },
                            ]);
                          }}
                          style={styles.removeAsprakBtn}
                        >
                          <Ionicons
                            name="person-remove-outline"
                            size={17}
                            color={colors.danger}
                          />
                        </Pressable>
                      </View>
                    ))
                  )}
                </View>
                <Pressable
                  accessibilityRole="button"
                  disabled={busy || !onAssignStudentToLaboratory}
                  onPress={() =>
                    setStudentPickerLabId((previous) =>
                      previous === lab.id ? null : lab.id
                    )
                  }
                  style={styles.addAsprakBtn}
                >
                  <Ionicons
                    name="person-add-outline"
                    size={17}
                    color={colors.primary}
                  />
                  <Text style={styles.addAsprakText}>Tambah Mahasiswa</Text>
                </Pressable>

                {studentPickerLabId === lab.id && (
                  <View style={styles.asprakPicker}>
                    {availableStudents.length > 0 ? (
                      availableStudents.map((student) => (
                        <Pressable
                          key={student.uid}
                          accessibilityRole="button"
                          disabled={busy || !onAssignStudentToLaboratory}
                          onPress={async () => {
                            if (!onAssignStudentToLaboratory || busy) return;

                            setBusy(true);
                            setError('');

                            try {
                              const result = await onAssignStudentToLaboratory(
                                lab.id,
                                student.uid
                              );

                              if (!result.ok) {
                                setError(result.message);
                              } else {
                                setSuccess(
                                  `${student.name} berhasil ditambahkan ke laboratorium ${lab.name}.`
                                );
                                setStudentPickerLabId(null);
                              }
                            } catch (err) {
                              setError(
                                err instanceof Error
                                  ? err.message
                                  : 'Gagal menambahkan mahasiswa.'
                              );
                            } finally {
                              setBusy(false);
                            }
                          }}
                          style={styles.asprakOption}
                        >
                          <View style={styles.asprakOptionInfo}>
                            <Text style={styles.asprakOptionName}>
                              {student.name}
                            </Text>
                            <Text style={styles.asprakOptionMeta}>
                              {student.nim || student.email || student.uid}
                            </Text>
                          </View>
                          <Ionicons
                            name="add-circle-outline"
                            size={20}
                            color={colors.primary}
                          />
                        </Pressable>
                      ))
                    ) : (
                      <Text style={styles.asprakEmpty}>
                        Tidak ada mahasiswa yang tersedia.
                      </Text>
                    )}
                  </View>
                )}
                {studentMoveSelection?.sourceLabId === lab.id && (
                  <View style={styles.asprakPicker}>
                    <Text style={styles.asprakTitle}>
                      Pindahkan ke laboratorium:
                    </Text>

                    {availableStudentMoveLabs.length > 0 ? (
                      availableStudentMoveLabs.map((destinationLab) => (
                        <Pressable
                          key={destinationLab.id}
                          accessibilityRole="button"
                          disabled={busy || !onMoveStudentBetweenLaboratories}
                          onPress={async () => {
                            if (!onMoveStudentBetweenLaboratories || busy) return;

                            const selection = studentMoveSelection;
                            if (!selection) return;

                            setBusy(true);
                            setError('');

                            try {
                              const result = await onMoveStudentBetweenLaboratories(
                                selection.sourceLabId,
                                destinationLab.id,
                                selection.studentUid
                              );

                              if (!result.ok) {
                                setError(result.message);
                              } else {
                                setStudentMoveSelection(null);
                              }
                            } catch (err) {
                              setError(
                                err instanceof Error
                                  ? err.message
                                  : 'Gagal memindahkan mahasiswa.'
                              );
                            } finally {
                              setBusy(false);
                            }
                          }}
                          style={styles.asprakOption}
                        >
                          <View style={styles.asprakOptionInfo}>
                            <Text style={styles.asprakOptionName}>
                              {destinationLab.name}
                            </Text>
                            <Text style={styles.asprakOptionMeta}>
                              {destinationLab.courseName || destinationLab.courseCode}
                            </Text>
                          </View>

                          <Ionicons
                            name="swap-horizontal-outline"
                            size={20}
                            color={colors.primary}
                          />
                        </Pressable>
                      ))
                    ) : (
                      <Text style={styles.asprakEmpty}>
                        Tidak ada laboratorium tujuan yang sesuai.
                      </Text>
                    )}

                    <Pressable
                      onPress={() => setStudentMoveSelection(null)}
                      style={styles.addAsprakBtn}
                    >
                      <Text style={styles.addAsprakText}>Batal</Text>
                    </Pressable>
                  </View>
                )}
                <Pressable
                  accessibilityRole="button"
                  onPress={() =>
                    setAsprakPickerLabId((previous) =>
                      previous === lab.id ? null : lab.id
                    )
                  }
                  style={styles.addAsprakBtn}
                >
                  <Ionicons
                    name="person-add-outline"
                    size={15}
                    color={colors.primary}
                  />
                  <Text style={styles.addAsprakText}>
                    {asprakPickerLabId === lab.id
                      ? 'Tutup Pilihan'
                      : 'Tambah Asprak'}
                  </Text>
                </Pressable>
                {asprakPickerLabId === lab.id ? (
                  <View style={styles.asprakPicker}>
                    {asprakLoading ? (
                      <ActivityIndicator
                        size="small"
                        color={colors.primary}
                      />
                    ) : availableAsprakUsers.length > 0 ? (
                      availableAsprakUsers.map((user) => (
                        <Pressable
                          key={user.uid}
                          accessibilityRole="button"
                          accessibilityLabel={`Tugaskan ${user.name}`}
                          disabled={busy || !onAssignAssistantToLaboratory}
                          onPress={async () => {
                            if (!onAssignAssistantToLaboratory || busy) return;

                            setBusy(true);
                            setError('');

                            try {
                              const result = await onAssignAssistantToLaboratory(
                                lab.id,
                                user.uid
                              );

                              if (result.ok) {
                                setSuccess(
                                  `${user.name} berhasil ditugaskan ke laboratorium ${lab.name}.`
                                );
                                setAsprakPickerLabId(null);
                              } else {
                                setError(result.message);
                              }
                            } finally {
                              setBusy(false);
                            }
                          }}
                          style={[
                            styles.asprakOption,
                            busy && styles.disabledBtn,
                          ]}
                        >
                          <View style={styles.asprakOptionInfo}>
                            <Text style={styles.asprakOptionName}>
                              {user.name}
                            </Text>
                            <Text style={styles.asprakOptionMeta}>
                              {user.nim || user.email}
                            </Text>
                          </View>

                          <Ionicons
                            name="add-circle-outline"
                            size={20}
                            color={colors.primary}
                          />
                        </Pressable>
                      ))
                    ) : (
                      <Text style={styles.asprakEmpty}>
                        Tidak ada Asprak yang tersedia.
                      </Text>
                    )}
                  </View>
                ) : null}   

                {/* Pemilih Laboratorium Tujuan */}
                {moveSelection ? (
                  <View style={styles.asprakPicker}>
                    <Text style={styles.asprakTitle}>
                      Pilih Laboratorium Tujuan
                    </Text>

                    {laboratories.filter(
                      (candidate) =>
                        candidate.id !== lab.id &&
                        Boolean(lab.courseCode) &&
                        candidate.courseCode === lab.courseCode &&
                        (!candidate.aslabId ||
                          !lab.aslabId ||
                          candidate.aslabId === lab.aslabId) &&
                        !(candidate.assistantIds ?? []).includes(
                          moveSelection.assistantUid
                        )
                    ).length > 0 ? (
                      laboratories
                        .filter(
                          (candidate) =>
                            candidate.id !== lab.id &&
                            Boolean(lab.courseCode) &&
                            candidate.courseCode === lab.courseCode &&
                            (!candidate.aslabId ||
                              !lab.aslabId ||
                              candidate.aslabId === lab.aslabId) &&
                            !(candidate.assistantIds ?? []).includes(
                              moveSelection.assistantUid
                            )
                        )
                        .map((destinationLab) => (
                          <Pressable
                            key={destinationLab.id}
                            accessibilityRole="button"
                            disabled={busy || !onMoveAssistantBetweenLaboratories}
                            onPress={async () => {
                              if (!onMoveAssistantBetweenLaboratories || busy) return;

                              setBusy(true);
                              setError('');

                              try {
                                const result =
                                  await onMoveAssistantBetweenLaboratories(
                                    moveSelection.sourceLabId,
                                    destinationLab.id,
                                    moveSelection.assistantUid
                                  );

                                if (result.ok) {
                                  setAsprakMoveSelection(null);
                                } else {
                                  setError(result.message);
                                }
                              } catch (err) {
                                setError(
                                  err instanceof Error
                                    ? err.message
                                    : 'Gagal memindahkan Asprak.'
                                );
                              } finally {
                                setBusy(false);
                              }
                            }}
                            style={[
                              styles.asprakOption,
                              busy && styles.disabledBtn,
                            ]}
                          >
                            <View style={styles.asprakOptionInfo}>
                              <Text style={styles.asprakOptionName}>
                                {destinationLab.name}
                              </Text>

                              <Text style={styles.asprakOptionMeta}>
                                {destinationLab.courseName}
                              </Text>
                            </View>

                            <Ionicons
                              name="arrow-forward-circle-outline"
                              size={20}
                              color={colors.primary}
                            />
                          </Pressable>
                        ))
                    ) : (
                      <Text style={styles.asprakEmpty}>
                        Tidak ada laboratorium tujuan yang tersedia untuk mata kuliah ini.
                      </Text>
                    )}

                    <Pressable
                      accessibilityRole="button"
                      onPress={() => setAsprakMoveSelection(null)}
                      style={styles.addAsprakBtn}
                    >
                      <Text style={styles.addAsprakText}>Batal</Text>
                    </Pressable>
                  </View>
                ) : null}
              </View>

              <View style={styles.labActions}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Ubah ${lab.name}`}
                  onPress={() => startEdit(lab)}
                  style={styles.iconBtn}
                >
                  <Ionicons name="create-outline" size={17} color={colors.text} />
                </Pressable>

                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Hapus ${lab.name}`}
                  onPress={() => handleDelete(lab)}
                  style={styles.iconBtn}
                >
                  <Ionicons name="trash-outline" size={17} color={colors.danger} />
                </Pressable>
              </View>
            </View>
          );
        })
      )}
    </AppModal>
  );
};

const styles = StyleSheet.create({
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.md,
  },
  sectionTitle: {
    color: colors.text,
    fontSize: 15,
    fontWeight: '800',
  },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.primary,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radius.pill,
  },
  addBtnText: {
    color: colors.primaryText,
    fontSize: 12,
    fontWeight: '800',
  },
  formBox: {
    backgroundColor: colors.surfaceMuted,
    borderRadius: radius.lg,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: spacing.lg,
  },
  formTitle: {
    color: colors.text,
    fontSize: 15,
    fontWeight: '800',
    marginBottom: spacing.md,
  },
  field: {
    marginBottom: spacing.md,
  },
  label: {
    color: colors.text,
    fontSize: 12,
    fontWeight: '700',
    marginBottom: spacing.xs,
  },
  input: {
    minHeight: 46,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    paddingHorizontal: spacing.md,
    color: colors.text,
    fontSize: 14,
  },
  multiline: {
    minHeight: 70,
    textAlignVertical: 'top',
  },
  gpsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 40,
    borderRadius: radius.md,
    backgroundColor: '#E2EDE3',
    borderWidth: 1,
    borderColor: '#C6DEC8',
    marginBottom: spacing.md,
  },
  gpsBtnText: {
    color: '#345E3B',
    fontSize: 12,
    fontWeight: '700',
  },
  row: {
    flexDirection: 'row',
    gap: spacing.md,
  },
  half: {
    flex: 1,
  },
  formActions: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  cancelBtn: {
    flex: 1,
    minHeight: 44,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelText: {
    color: colors.text,
    fontSize: 13,
    fontWeight: '700',
  },
  saveBtn: {
    flex: 1,
    minHeight: 44,
    borderRadius: radius.md,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveText: {
    color: colors.primaryText,
    fontSize: 13,
    fontWeight: '800',
  },
  disabledBtn: {
    opacity: 0.6,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    backgroundColor: colors.dangerSoft,
    borderWidth: 1,
    borderColor: '#F8CCD4',
    padding: spacing.md,
    borderRadius: radius.md,
    marginBottom: spacing.md,
  },
  errorText: {
    flex: 1,
    color: colors.danger,
    fontSize: 12,
    lineHeight: 17,
    fontWeight: '600',
  },
  settingsLink: {
    paddingVertical: 2,
    paddingHorizontal: 6,
  },
  settingsLinkText: {
    color: colors.primaryDark,
    fontSize: 12,
    fontWeight: '700',
    textDecorationLine: 'underline',
  },
  labItem: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: spacing.md,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    marginBottom: spacing.sm,
    gap: spacing.md,
  },
  labItemSelected: {
    borderColor: colors.primary,
    backgroundColor: colors.surfaceMuted,
  },
  labInfo: {
    flex: 1,
    minWidth: 0,
  },
  labTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    flexWrap: 'wrap',
  },
  labName: {
    color: colors.text,
    fontSize: 14,
    fontWeight: '800',
  },
  radiusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: '#E2EDE3',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: radius.pill,
  },
  radiusText: {
    color: '#345E3B',
    fontSize: 11,
    fontWeight: '700',
  },
  labCoords: {
    color: colors.textMuted,
    fontSize: 11,
    marginTop: 2,
    fontFamily: 'monospace',
  },
  labDesc: {
    color: colors.textSecondary,
    fontSize: 12,
    lineHeight: 16,
    marginTop: 4,
  },
  labActions: {
    flexDirection: 'row',
    gap: 6,
  },
  iconBtn: {
    width: 34,
    height: 34,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceMuted,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
  },
    asprakSection: {
    marginTop: spacing.sm,
    paddingTop: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  asprakTitle: {
    color: colors.text,
    fontSize: 12,
    fontWeight: '800',
    marginBottom: spacing.xs,
  },
  asprakName: {
    color: colors.text,
    fontSize: 12,
    marginBottom: spacing.xs,
  },
  asprakEmpty: {
    color: colors.textMuted,
    fontSize: 12,
    fontStyle: 'italic',
  },
  addAsprakBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    marginTop: spacing.sm,
    borderWidth: 1,
    borderColor: colors.primary,
    borderRadius: radius.md,
  },
  addAsprakText: {
    color: colors.primary,
    fontSize: 12,
    fontWeight: '700',
  },
  asprakPicker: {
    marginTop: spacing.sm,
    padding: spacing.sm,
    backgroundColor: colors.surfaceMuted,
    borderRadius: radius.md,
    gap: spacing.xs,
  },
  asprakOption: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.sm,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
  },
  asprakOptionInfo: {
    flex: 1,
    marginRight: spacing.sm,
  },
  asprakOptionName: {
    color: colors.text,
    fontSize: 13,
    fontWeight: '700',
  },
  asprakOptionMeta: {
    color: colors.textMuted,
    fontSize: 11,
    marginTop: 2,
  },
  assignedAsprakRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: spacing.xs,
  },

  removeAsprakBtn: {
    padding: spacing.sm,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceMuted,
  },
  moveAsprakBtn: {
    padding: spacing.sm,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceMuted,
    marginRight: spacing.xs,
  },
});

export default LaboratoryManagementModal;
