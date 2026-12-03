import React from 'react';
import { AssistantView } from '../../src/screens/AssistantView';

/**
 * Komponen rute utama untuk dashboard asisten laboratorium/praktikum.
 * - Tugas: Merender layar utama asisten (`AssistantView`).
 * - Mengurus: Entry point navigasi pada rute `/assistant`.
 * - Berkaitan dengan: `AssistantView` (`src/screens/AssistantView`) dan `app/assistant/_layout.tsx`.
 */
export default function AssistantDashboardRoute() {
  return <AssistantView />;
}
