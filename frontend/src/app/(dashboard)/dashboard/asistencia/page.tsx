import type { Metadata } from 'next';
import { AttendanceCredentialsPage } from '@/features/sales-orders/attendance-credentials-page';

export const metadata: Metadata = {
  title: 'Asistencia y Credenciales QR | EUMAQUIMIN',
  description:
    'Credenciales QR por trabajador, escaneo para registrar asistencia del día y registro manual por vendedor.',
};

export default function AttendanceCredentialsRoutePage() {
  return <AttendanceCredentialsPage />;
}
