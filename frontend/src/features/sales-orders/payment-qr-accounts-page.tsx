'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  ImagePlus,
  Pencil,
  Plus,
  QrCode,
  RefreshCw,
  Search,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { toast } from 'sonner';

import { EmptyState } from '@/components/shared/empty-state';
import { ErrorState } from '@/components/shared/error-state';
import { PageSkeleton } from '@/components/shared/loading-state';
import { PageHeader } from '@/components/shared/page-header';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { apiFetch, getErrorMessage } from '@/lib/api-client';
import { formatCurrency } from '@/lib/format';

export interface SellerRef {
  id: string;
  code?: string | null;
  name?: string | null;
  fullName?: string | null;
  email?: string | null;
  user?: {
    firstName?: string | null;
    lastName?: string | null;
    email?: string | null;
  } | null;
}

export interface PaymentQrAccount {
  id: string;
  code: string;
  label: string;
  holderName: string;
  bankName?: string | null;
  qrImageUrl?: string | null;
  isActive: boolean;
  isGlobal?: boolean;
  assignedSellerIds?: string[];
  sellerIds?: string[];
  sellers?: SellerRef[];
  totalAmount?: number;
  paymentsCount?: number;
}

interface SellerOption {
  id: string;
  label: string;
}

interface QrAccountFormState {
  code: string;
  label: string;
  holderName: string;
  bankName: string;
  qrImageUrl: string;
  isActive: boolean;
  isGlobal: boolean;
  assignedSellerIds: string[];
}

const EMPTY_QR_FORM: QrAccountFormState = {
  code: '',
  label: '',
  holderName: '',
  bankName: '',
  qrImageUrl: '',
  isActive: true,
  isGlobal: true,
  assignedSellerIds: [],
};

function formatSellerName(ref: SellerRef): string {
  const full = `${ref.user?.firstName ?? ''} ${ref.user?.lastName ?? ''}`.trim();
  if (full) return ref.code ? `${ref.code} · ${full}` : full;
  const direct = (ref.fullName || ref.name || ref.email || '').trim();
  if (direct) return ref.code ? `${ref.code} · ${direct}` : direct;
  return ref.code || 'Vendedor';
}

function resolveQrSrc(url?: string | null): string {
  const clean = (url || '').trim();
  if (!clean) return '';
  if (
    clean.startsWith('http://') ||
    clean.startsWith('https://') ||
    clean.startsWith('data:') ||
    clean.startsWith('blob:')
  ) {
    return clean;
  }
  const normalizedPath = clean.startsWith('/') ? clean : `/${clean}`;
  const rawApiUrl = (process.env.NEXT_PUBLIC_API_URL || '').trim();
  if (rawApiUrl) {
    const origin = rawApiUrl
      .replace(/\/api\/v1\/?$/, '')
      .replace(/\/api\/?$/, '')
      .replace(/\/+$/, '');
    if (origin) return `${origin}${normalizedPath}`;
  }
  return `http://localhost:3001${normalizedPath}`;
}

export function PaymentQrAccountsPage(): React.JSX.Element {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [accounts, setAccounts] = useState<PaymentQrAccount[]>([]);
  const [sellers, setSellers] = useState<SellerOption[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const [localPreviewUrl, setLocalPreviewUrl] = useState('');
  const [formPreviewBroken, setFormPreviewBroken] = useState(false);
  const [brokenCardIds, setBrokenCardIds] = useState<Record<string, boolean>>({});
  const [sellerAssignmentsByQrId, setSellerAssignmentsByQrId] = useState<
    Record<string, { isGlobal: boolean; assignedSellerIds: string[] }>
  >({});

  const [search, setSearch] = useState('');
  const [onlyActive, setOnlyActive] = useState(false);

  const [formOpen, setFormOpen] = useState(false);
  const [editingAccount, setEditingAccount] = useState<PaymentQrAccount | null>(null);
  const [form, setForm] = useState<QrAccountFormState>(EMPTY_QR_FORM);
  const [selectedFileName, setSelectedFileName] = useState('');

  const [previewAccount, setPreviewAccount] = useState<PaymentQrAccount | null>(null);

  const clearLocalBlob = useCallback(() => {
    setLocalPreviewUrl((prev) => {
      if (prev.startsWith('blob:')) URL.revokeObjectURL(prev);
      return '';
    });
  }, []);

  useEffect(() => {
    return () => {
      if (localPreviewUrl.startsWith('blob:')) URL.revokeObjectURL(localPreviewUrl);
    };
  }, [localPreviewUrl]);

  const loadAccounts = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const raw = await apiFetch<
        PaymentQrAccount[] | { data?: PaymentQrAccount[] }
      >('/payment-qr-accounts?includeInactive=true');
      const list = Array.isArray(raw) ? raw : Array.isArray(raw?.data) ? raw.data : [];
      setAccounts(list);
      setBrokenCardIds({});
    } catch (err) {
      setLoadError(err);
      setAccounts([]);
    } finally {
      setIsLoading(false);
    }
  }, []);

  const loadSellers = useCallback(async () => {
    try {
      const raw = await apiFetch<SellerRef[] | { data?: SellerRef[] }>(
        '/sellers?pageSize=100&isActive=true',
      );
      const list = Array.isArray(raw) ? raw : Array.isArray(raw?.data) ? raw.data : [];
      setSellers(
        list
          .filter((s) => Boolean(s.id))
          .map((s) => ({ id: s.id, label: formatSellerName(s) })),
      );
    } catch {
      setSellers([]);
    }
  }, []);

  useEffect(() => {
    void Promise.all([loadAccounts(), loadSellers()]);
  }, [loadAccounts, loadSellers]);

  const sellerLabelMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of sellers) map.set(s.id, s.label);
    return map;
  }, [sellers]);

  const getAccountAssignment = useCallback(
    (acc: PaymentQrAccount) => {
      const cached = sellerAssignmentsByQrId[acc.id];
      if (cached) return cached;
      const ids =
        acc.assignedSellerIds ??
        acc.sellerIds ??
        acc.sellers?.map((s) => s.id).filter(Boolean) ??
        [];
      const isGlobal =
        typeof acc.isGlobal === 'boolean' ? acc.isGlobal : ids.length === 0;
      return { isGlobal, assignedSellerIds: ids };
    },
    [sellerAssignmentsByQrId],
  );

  const stats = useMemo(() => {
    const total = accounts.length;
    const active = accounts.filter((a) => a.isActive).length;
    const accumulated = accounts.reduce(
      (sum, a) => sum + (Number(a.totalAmount) || 0),
      0,
    );
    return { total, active, accumulated };
  }, [accounts]);

  const filteredAccounts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return accounts.filter((acc) => {
      if (onlyActive && !acc.isActive) return false;
      if (!q) return true;
      const text = [acc.code, acc.label, acc.holderName, acc.bankName || '']
        .join(' ')
        .toLowerCase();
      return text.includes(q);
    });
  }, [accounts, search, onlyActive]);

  const openCreate = useCallback((): void => {
    const nextNumber = accounts.length + 1;
    clearLocalBlob();
    setFormPreviewBroken(false);
    setEditingAccount(null);
    setSelectedFileName('');
    setForm({
      ...EMPTY_QR_FORM,
      code: `QR-${nextNumber}`,
    });
    setFormOpen(true);
  }, [accounts.length, clearLocalBlob]);

  function openEdit(acc: PaymentQrAccount): void {
    const assignment = getAccountAssignment(acc);
    clearLocalBlob();
    setFormPreviewBroken(false);
    setEditingAccount(acc);
    setSelectedFileName('');
    setForm({
      code: acc.code || '',
      label: acc.label || '',
      holderName: acc.holderName || '',
      bankName: acc.bankName || '',
      qrImageUrl: acc.qrImageUrl || '',
      isActive: Boolean(acc.isActive),
      isGlobal: assignment.isGlobal,
      assignedSellerIds: assignment.assignedSellerIds,
    });
    setFormOpen(true);
  }

  function toggleSellerSelection(sellerId: string): void {
    setForm((prev) => {
      const exists = prev.assignedSellerIds.includes(sellerId);
      const nextIds = exists
        ? prev.assignedSellerIds.filter((id) => id !== sellerId)
        : [...prev.assignedSellerIds, sellerId];
      return {
        ...prev,
        isGlobal: false,
        assignedSellerIds: nextIds,
      };
    });
  }

  async function handleFileSelect(
    event: React.ChangeEvent<HTMLInputElement>,
  ): Promise<void> {
    const file = event.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      toast.error('Seleccione una imagen válida (PNG, JPG o WEBP).');
      event.target.value = '';
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      toast.error('La imagen del QR no debe superar los 5 MB.');
      event.target.value = '';
      return;
    }

    clearLocalBlob();
    const objectUrl = URL.createObjectURL(file);
    setLocalPreviewUrl(objectUrl);
    setFormPreviewBroken(false);
    setSelectedFileName(file.name);

    setIsUploadingImage(true);
    try {
      const formData = new FormData();
      formData.append('file', file);

      const res = await apiFetch<{ qrImageUrl?: string; url?: string }>(
        '/payment-qr-accounts/upload',
        {
          method: 'POST',
          body: formData,
        },
      );

      const savedPath = (res?.qrImageUrl || res?.url || '').trim();
      if (!savedPath) {
        throw new Error('El servidor no devolvió la ruta de la imagen.');
      }

      setForm((prev) => ({ ...prev, qrImageUrl: savedPath }));
      toast.success('Imagen del QR cargada correctamente.');
    } catch (err) {
      toast.error('No se pudo subir la imagen del QR', {
        description: getErrorMessage(err),
      });
    } finally {
      setIsUploadingImage(false);
      event.target.value = '';
    }
  }

  async function handleSave(event: React.FormEvent): Promise<void> {
    event.preventDefault();

    const code = form.code.trim();
    const label = form.label.trim();
    const holderName = form.holderName.trim();

    if (!code || !label || !holderName) {
      toast.error('Complete código, nombre visible y titular de la cuenta QR.');
      return;
    }

    if (!form.qrImageUrl.trim()) {
      toast.error('Suba la imagen del código QR generada en su banca móvil.');
      return;
    }

    const payload = {
      code,
      label,
      holderName,
      bankName: form.bankName.trim() || null,
      qrImageUrl: form.qrImageUrl.trim(),
      isActive: form.isActive,
    };

    const nextAssignment = {
      isGlobal: form.isGlobal,
      assignedSellerIds: form.isGlobal ? [] : form.assignedSellerIds,
    };

    setIsSaving(true);
    try {
      let savedId = editingAccount?.id;
      if (editingAccount) {
        const updated = await apiFetch<PaymentQrAccount>(
          `/payment-qr-accounts/${editingAccount.id}`,
          {
            method: 'PATCH',
            body: payload,
          },
        );
        savedId = updated?.id || editingAccount.id;
        toast.success('Cuenta QR actualizada.');
      } else {
        const created = await apiFetch<PaymentQrAccount>('/payment-qr-accounts', {
          method: 'POST',
          body: payload,
        });
        savedId = created?.id;
        toast.success('Cuenta QR registrada.');
      }

      if (savedId) {
        setSellerAssignmentsByQrId((prev) => ({
          ...prev,
          [savedId as string]: nextAssignment,
        }));
      }

      clearLocalBlob();
      setFormOpen(false);
      setEditingAccount(null);
      setSelectedFileName('');
      setForm(EMPTY_QR_FORM);
      await loadAccounts();
    } catch (err) {
      toast.error('No se pudo guardar la cuenta QR', {
        description: getErrorMessage(err),
      });
    } finally {
      setIsSaving(false);
    }
  }

  async function handleToggleActive(acc: PaymentQrAccount): Promise<void> {
    const nextActive = !acc.isActive;
    setTogglingId(acc.id);
    try {
      await apiFetch(`/payment-qr-accounts/${acc.id}`, {
        method: 'PATCH',
        body: { isActive: nextActive },
      });
      toast.success(nextActive ? 'Cuenta QR activada.' : 'Cuenta QR desactivada.');
      await loadAccounts();
    } catch (err) {
      toast.error('No se pudo actualizar el estado', {
        description: getErrorMessage(err),
      });
    } finally {
      setTogglingId(null);
    }
  }

  if (isLoading && accounts.length === 0) {
    return <PageSkeleton />;
  }

  if (loadError && accounts.length === 0) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Gestión de cuentas QR"
          description="Administre las cuentas QR de Banca Móvil habilitadas para cobros."
          icon={QrCode}
        />
        <ErrorState error={loadError} onRetry={() => void loadAccounts()} />
      </div>
    );
  }

  const serverPreviewSrc = resolveQrSrc(form.qrImageUrl);
  const activeFormPreview =
    localPreviewUrl || (!formPreviewBroken ? serverPreviewSrc : '');

  return (
    <div className="space-y-6">
      <PageHeader
        title="Gestión de cuentas QR"
        description="Suba las imágenes QR generadas desde su banca móvil y asígnelas a vendedores o a todos los cobros."
        icon={QrCode}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => void Promise.all([loadAccounts(), loadSellers()])}
              disabled={isLoading}
            >
              <RefreshCw
                className={isLoading ? 'size-4 animate-spin' : 'size-4'}
                aria-hidden
              />
              Actualizar
            </Button>
            <Button type="button" onClick={openCreate}>
              <Plus className="size-4" aria-hidden />
              Nueva cuenta QR
            </Button>
          </div>
        }
      />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:gap-4">
        <Card className="border-border/80 shadow-xs">
          <CardHeader className="pb-1.5">
            <CardTitle className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Cuentas registradas
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-xl font-bold">{stats.total}</p>
          </CardContent>
        </Card>

        <Card className="border-border/80 shadow-xs">
          <CardHeader className="pb-1.5">
            <CardTitle className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              QRs activos
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-xl font-bold text-emerald-700 dark:text-emerald-400">
              {stats.active}
            </p>
          </CardContent>
        </Card>

        <Card className="border-border/80 shadow-xs">
          <CardHeader className="pb-1.5">
            <CardTitle className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Cobrado acumulado por QR
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-xl font-bold">{formatCurrency(stats.accumulated)}</p>
          </CardContent>
        </Card>
      </div>

      <Card className="border-border/80 shadow-xs">
        <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden
            />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por código, nombre, titular o banco..."
              className="pl-9"
            />
          </div>

          <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-medium">
            <input
              type="checkbox"
              checked={onlyActive}
              onChange={(e) => setOnlyActive(e.target.checked)}
              className="size-4 rounded border-input accent-primary"
            />
            Solo activos
          </label>
        </CardContent>
      </Card>

      {filteredAccounts.length === 0 ? (
        <div className="space-y-3">
          <EmptyState
            icon={QrCode}
            title="No hay cuentas QR configuradas"
            description="Suba la imagen QR de su banca móvil para habilitar el cobro por QR en ventas."
          />
          <div className="flex justify-center">
            <Button type="button" onClick={openCreate}>
              <Plus className="size-4" aria-hidden />
              Registrar cuenta QR
            </Button>
          </div>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filteredAccounts.map((acc) => {
            const qrSrc = resolveQrSrc(acc.qrImageUrl);
            const showImg = Boolean(qrSrc) && !brokenCardIds[acc.id];
            const assignment = getAccountAssignment(acc);

            return (
              <Card
                key={acc.id}
                className="flex flex-col justify-between border-border/80 shadow-xs"
              >
                <CardContent className="space-y-4 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="rounded bg-muted px-1.5 py-0.5 text-[11px] font-semibold text-muted-foreground">
                          {acc.code}
                        </span>
                        <h3 className="truncate text-base font-semibold">{acc.label}</h3>
                      </div>
                      <p className="mt-0.5 truncate text-xs text-muted-foreground">
                        {acc.bankName || 'Banca Móvil'}
                      </p>
                    </div>
                    <Badge variant={acc.isActive ? 'success' : 'secondary'}>
                      {acc.isActive ? 'Activo' : 'Inactivo'}
                    </Badge>
                  </div>

                  <div className="flex items-center gap-3 rounded-xl border border-border/70 bg-muted/25 p-3">
                    {showImg ? (
                      <img
                        src={qrSrc}
                        alt={`QR ${acc.label}`}
                        onError={() =>
                          setBrokenCardIds((prev) => ({ ...prev, [acc.id]: true }))
                        }
                        className="size-20 shrink-0 rounded-lg border border-border bg-white object-contain p-1"
                      />
                    ) : (
                      <div className="flex size-20 shrink-0 flex-col items-center justify-center rounded-lg border border-dashed border-border bg-background text-muted-foreground">
                        <QrCode className="size-7" aria-hidden />
                        <span className="mt-0.5 text-[10px]">
                          {qrSrc ? 'Sin acceso img' : 'Sin imagen'}
                        </span>
                      </div>
                    )}

                    <div className="min-w-0 flex-1 space-y-1 text-xs text-muted-foreground">
                      <p className="truncate">
                        <span className="font-medium text-foreground">Titular:</span>{' '}
                        {acc.holderName}
                      </p>
                      <p className="truncate">
                        <span className="inline-flex items-center gap-1 font-medium text-foreground">
                          <Users className="size-3.5 text-primary" aria-hidden />
                          {assignment.isGlobal
                            ? 'Todos los vendedores'
                            : `${assignment.assignedSellerIds.length} vendedor(es)`}
                        </span>
                      </p>
                      {!assignment.isGlobal && assignment.assignedSellerIds.length > 0 && (
                        <p className="truncate text-[11px] text-muted-foreground">
                          {assignment.assignedSellerIds
                            .map((id) => sellerLabelMap.get(id) || id)
                            .join(', ')}
                        </p>
                      )}
                      <p className="pt-0.5 font-semibold text-foreground">
                        Cobrado: {formatCurrency(Number(acc.totalAmount) || 0)}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
                    <div className="flex items-center gap-1.5">
                      {qrSrc && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => setPreviewAccount(acc)}
                        >
                          <Eye className="size-3.5" aria-hidden />
                          Ver QR
                        </Button>
                      )}
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        disabled={togglingId === acc.id}
                        onClick={() => void handleToggleActive(acc)}
                      >
                        <CheckCircle2 className="size-3.5" aria-hidden />
                        {acc.isActive ? 'Desactivar' : 'Activar'}
                      </Button>
                    </div>

                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => openEdit(acc)}
                    >
                      <Pencil className="size-3.5" aria-hidden />
                      Editar
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <Dialog
        open={formOpen}
        onOpenChange={(open) => {
          if (!open) {
            clearLocalBlob();
            setFormOpen(false);
          }
        }}
      >
        <DialogContent className="max-h-[92vh] max-w-xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {editingAccount ? 'Editar cuenta QR' : 'Nueva cuenta QR'}
            </DialogTitle>
            <DialogDescription>
              Suba la imagen QR generada en su banca móvil, complete los datos y asigne
              vendedores.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={(e) => void handleSave(e)} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="qr-code">Código *</Label>
                <Input
                  id="qr-code"
                  required
                  maxLength={30}
                  value={form.code}
                  onChange={(e) => setForm((p) => ({ ...p, code: e.target.value }))}
                  placeholder="Ej. QR-1"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="qr-label">Nombre visible *</Label>
                <Input
                  id="qr-label"
                  required
                  maxLength={120}
                  value={form.label}
                  onChange={(e) => setForm((p) => ({ ...p, label: e.target.value }))}
                  placeholder="Ej. QR Lizeth"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="qr-holder">Titular *</Label>
                <Input
                  id="qr-holder"
                  required
                  maxLength={160}
                  value={form.holderName}
                  onChange={(e) => setForm((p) => ({ ...p, holderName: e.target.value }))}
                  placeholder="Nombre del titular"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="qr-bank">Banco / Billetera</Label>
                <Input
                  id="qr-bank"
                  maxLength={120}
                  value={form.bankName}
                  onChange={(e) => setForm((p) => ({ ...p, bankName: e.target.value }))}
                  placeholder="Ej. Banco Unión / Yape"
                />
              </div>
            </div>

            <div className="flex flex-col gap-3 rounded-xl border border-border bg-muted/25 p-3.5 sm:flex-row sm:items-center">
              <div className="flex size-24 shrink-0 items-center justify-center rounded-xl border border-border bg-white">
                {activeFormPreview ? (
                  <img
                    src={activeFormPreview}
                    alt="Vista previa QR"
                    onError={() => {
                      if (!localPreviewUrl) setFormPreviewBroken(true);
                    }}
                    className="size-full rounded-xl object-contain p-1"
                  />
                ) : (
                  <ImagePlus className="size-7 text-muted-foreground" aria-hidden />
                )}
              </div>

              <div className="flex-1 space-y-2">
                <Label>Imagen del código QR (banca móvil) *</Label>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={(e) => void handleFileSelect(e)}
                  className="hidden"
                />

                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={isUploadingImage}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <Upload className="size-3.5" aria-hidden />
                    {isUploadingImage
                      ? 'Subiendo imagen…'
                      : form.qrImageUrl || localPreviewUrl
                        ? 'Cambiar imagen QR'
                        : 'Subir imagen QR'}
                  </Button>

                  {(form.qrImageUrl || localPreviewUrl) && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="text-destructive hover:text-destructive"
                      onClick={() => {
                        clearLocalBlob();
                        setFormPreviewBroken(false);
                        setSelectedFileName('');
                        setForm((p) => ({ ...p, qrImageUrl: '' }));
                      }}
                    >
                      Quitar
                    </Button>
                  )}
                </div>

                <p className="truncate text-xs text-muted-foreground">
                  {selectedFileName
                    ? `Archivo cargado: ${selectedFileName}`
                    : formPreviewBroken && !localPreviewUrl
                      ? 'Subida ok; active /uploads en NestJS para ver la URL del servidor'
                      : form.qrImageUrl
                        ? 'Imagen QR lista'
                        : 'Seleccione PNG, JPG o WEBP generado por su banca móvil (máx. 5 MB).'}
                </p>
              </div>
            </div>

            <div className="space-y-2.5 rounded-xl border border-border p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Asignación a vendedores
                </span>
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium">
                  <input
                    type="checkbox"
                    checked={form.isGlobal}
                    onChange={(e) =>
                      setForm((p) => ({
                        ...p,
                        isGlobal: e.target.checked,
                        assignedSellerIds: e.target.checked ? [] : p.assignedSellerIds,
                      }))
                    }
                    className="size-4 rounded border-input accent-primary"
                  />
                  Disponible para todos los vendedores
                </label>
              </div>

              {!form.isGlobal && (
                <div className="pt-1">
                  {sellers.length > 0 ? (
                    <div className="max-h-36 space-y-1.5 overflow-y-auto rounded-lg border border-border/70 bg-muted/20 p-2">
                      {sellers.map((seller) => {
                        const checked = form.assignedSellerIds.includes(seller.id);
                        return (
                          <label
                            key={seller.id}
                            className="flex cursor-pointer items-center justify-between rounded-md bg-background px-2.5 py-1.5 text-xs hover:bg-muted/40"
                          >
                            <span className="font-medium">{seller.label}</span>
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleSellerSelection(seller.id)}
                              className="size-4 rounded border-input accent-primary"
                            />
                          </label>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="text-xs text-muted-foreground">
                      No se encontraron vendedores activos en el sistema.
                    </p>
                  )}
                </div>
              )}
            </div>

            <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-medium">
              <input
                type="checkbox"
                checked={form.isActive}
                onChange={(e) => setForm((p) => ({ ...p, isActive: e.target.checked }))}
                className="size-4 rounded border-input accent-primary"
              />
              Cuenta QR activa (disponible al cobrar ventas por QR)
            </label>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  clearLocalBlob();
                  setFormOpen(false);
                }}
                disabled={isSaving || isUploadingImage}
              >
                Cancelar
              </Button>
              <Button type="submit" disabled={isSaving || isUploadingImage}>
                {isSaving
                  ? 'Guardando…'
                  : editingAccount
                    ? 'Guardar cambios'
                    : 'Crear cuenta QR'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog
        open={previewAccount !== null}
        onOpenChange={(open) => !open && setPreviewAccount(null)}
      >
        <DialogContent className="max-w-sm text-center">
          <DialogHeader>
            <DialogTitle>{previewAccount?.label || 'Código QR'}</DialogTitle>
            <DialogDescription>
              {previewAccount
                ? [previewAccount.code, previewAccount.bankName, previewAccount.holderName]
                    .filter(Boolean)
                    .join(' · ')
                : ''}
            </DialogDescription>
          </DialogHeader>

          {previewAccount?.qrImageUrl && (
            <div className="flex justify-center py-2">
              <img
                src={resolveQrSrc(previewAccount.qrImageUrl)}
                alt={`QR ${previewAccount.label}`}
                className="size-60 rounded-2xl border border-border bg-white object-contain p-3 shadow-xs"
              />
            </div>
          )}

          <DialogFooter className="sm:justify-center">
            <Button
              type="button"
              variant="outline"
              onClick={() => setPreviewAccount(null)}
            >
              <X className="size-4" aria-hidden />
              Cerrar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
