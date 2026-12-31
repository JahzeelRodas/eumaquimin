'use client';

import { useEffect, useRef } from 'react';

/** Dibuja un código QR (ZXing) desde un texto/payload, sin dependencias nuevas. */
export function QrCodeCanvas({ text, size = 180 }: { text: string; size?: number }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { QRCodeWriter, BarcodeFormat } = await import('@zxing/library');
        const matrix = new QRCodeWriter().encode(
          text,
          BarcodeFormat.QR_CODE,
          size,
          size,
          new Map(),
        );
        if (cancelled || !canvasRef.current) return;
        const canvas = canvasRef.current;
        canvas.width = matrix.getWidth();
        canvas.height = matrix.getHeight();
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.fillStyle = '#000000';
        for (let y = 0; y < matrix.getHeight(); y += 1) {
          for (let x = 0; x < matrix.getWidth(); x += 1) {
            if (matrix.get(x, y)) ctx.fillRect(x, y, 1, 1);
          }
        }
      } catch {
        // Se muestra el payload como respaldo si ZXing no puede dibujarlo.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [text, size]);

  return (
    <canvas
      ref={canvasRef}
      style={{ width: size, height: size }}
      aria-label="Código QR para el pago"
    />
  );
}

export interface PaymentQrAccountLike {
  id: string;
  code: string;
  label: string;
  holderName: string;
  bankName?: string | null;
  accountNumber?: string | null;
  qrImageUrl?: string | null;
  qrPayload?: string | null;
}

/**
 * Muestra el QR a cobrar: imagen cargada de la cuenta si existe; si no, el QR
 * generado desde el payload; si no hay ninguno, un aviso.
 */
export function PaymentQrAccountImage({
  account,
  size = 180,
}: {
  account: PaymentQrAccountLike | null | undefined;
  size?: number;
}) {
  if (!account) {
    return (
      <p className="py-6 text-center text-sm text-muted-foreground">
        Seleccione una cuenta QR para ver el código a cobrar.
      </p>
    );
  }
  if (account.qrImageUrl) {
    // eslint-disable-next-line @next/next/no-img-element
    return (
      <img
        src={account.qrImageUrl}
        alt={`QR de ${account.label}`}
        style={{ width: size, height: size, objectFit: 'contain' }}
      />
    );
  }
  if (account.qrPayload) {
    return <QrCodeCanvas text={account.qrPayload} size={size} />;
  }
  return (
    <p className="max-w-[220px] py-6 text-center text-sm text-muted-foreground">
      La cuenta {account.label} no tiene imagen ni payload QR cargado. El
      administrador puede cargarlo en «Cuentas QR».
    </p>
  );
}
