import type { Metadata } from 'next';
import { SellerPayoutsPage } from '@/features/sales-orders/seller-payouts-page';

export const metadata: Metadata = {
  title: 'Pago a Vendedores | EUMAQUIMIN',
  description: 'Liquidación de comisiones y pagos por jornada, semana o mes a vendedores.',
};

export default function SalesPayoutsRoutePage() {
  return <SellerPayoutsPage />;
}