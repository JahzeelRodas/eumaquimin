import type { Metadata } from 'next';
import { EmployeesPage } from '@/features/employees/employees-page';

export const metadata: Metadata = { title: 'Empleados' };

export default function EmployeesPageWrapper() {
  return <EmployeesPage />;
}