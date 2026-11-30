
'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Barcode,
  Box,
  Check,
  ChevronLeft,
  ChevronRight,
  CirclePlus,
  Edit,
  Loader2,
  Package,
  Plus,
  RefreshCw,
  Search,
  Tags,
  X,
} from 'lucide-react';

import { apiFetch, getErrorMessage } from '@/lib/api-client';
import { usePermissions } from '@/hooks/use-permissions';

type CatalogReference = {
  id: string;
  code: string;
  name: string;
  symbol?: string | null;
  isActive: boolean;
};

type BarcodeItem = {
  id: string;
  barcode: string;
  type?: string | null;
  isPrimary: boolean;
};

type ProductVariant = {
  id: string;
  sku: string;
  name: string;
  attributes?: Record<string, unknown> | null;
  unitOfMeasureId: string;
  unitOfMeasure?: CatalogReference;
  isDefault: boolean;
  isActive: boolean;
  barcodes: BarcodeItem[];
};

type Product = {
  id: string;
  code: string;
  name: string;
  description?: string | null;
  categoryId: string;
  brandId?: string | null;
  unitOfMeasureId: string;
  category?: CatalogReference | null;
  brand?: CatalogReference | null;
  unitOfMeasure?: CatalogReference | null;
  variants?: ProductVariant[];
  isActive: boolean;
  createdAt?: string;
  updatedAt?: string;
};

type PaginatedResponse<T> = {
  data?: T[];
  rows?: T[];
  items?: T[];
  meta?: {
    total?: number;
    page?: number;
    pageSize?: number;
    totalPages?: number;
  };
  total?: number;
  page?: number;
  pageSize?: number;
  totalPages?: number;
};

type ProductForm = {
  code: string;
  name: string;
  description: string;
  categoryId: string;
  brandId: string;
  unitOfMeasureId: string;
  isActive: boolean;
};

type VariantForm = {
  sku: string;
  name: string;
  color: string;
  size: string;
  presentation: string;
  unitOfMeasureId: string;
  isDefault: boolean;
};

type BarcodeForm = {
  barcode: string;
  type: string;
  isPrimary: boolean;
};

const PAGE_SIZE = 25;

const EMPTY_PRODUCT_FORM: ProductForm = {
  code: '',
  name: '',
  description: '',
  categoryId: '',
  brandId: '',
  unitOfMeasureId: '',
  isActive: true,
};

const EMPTY_VARIANT_FORM: VariantForm = {
  sku: '',
  name: '',
  color: '',
  size: '',
  presentation: '',
  unitOfMeasureId: '',
  isDefault: false,
};

const EMPTY_BARCODE_FORM: BarcodeForm = {
  barcode: '',
  type: '',
  isPrimary: false,
};

function normalizeList<T>(response: unknown): {
  rows: T[];
  total: number;
  totalPages: number;
} {
  if (Array.isArray(response)) {
    return {
      rows: response as T[],
      total: response.length,
      totalPages: 1,
    };
  }

  if (!response || typeof response !== 'object') {
    return { rows: [], total: 0, totalPages: 1 };
  }

  const result = response as PaginatedResponse<T>;
  const rows = result.data ?? result.rows ?? result.items ?? [];
  const total = result.meta?.total ?? result.total ?? rows.length;
  const totalPages =
    result.meta?.totalPages ??
    result.totalPages ??
    Math.max(1, Math.ceil(total / PAGE_SIZE));

  return { rows, total, totalPages };
}

function StatusLabel({ active }: { active: boolean }) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium ${
        active
          ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
          : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
      }`}
    >
      <span
        className={`mr-1.5 h-1.5 w-1.5 rounded-full ${
          active ? 'bg-emerald-500' : 'bg-slate-400'
        }`}
      />
      {active ? 'Activo' : 'Inactivo'}
    </span>
  );
}

function Modal({
  title,
  description,
  onClose,
  children,
  wide = false,
}: {
  title: string;
  description?: string;
  onClose: () => void;
  children: React.ReactNode;
  wide?: boolean;
}) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className={`max-h-[90vh] w-full overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-slate-950 ${
          wide ? 'max-w-3xl' : 'max-w-xl'
        }`}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <header className="sticky top-0 z-10 flex items-start justify-between gap-4 border-b border-slate-200 bg-white px-6 py-4 dark:border-slate-800 dark:bg-slate-950">
          <div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              {title}
            </h2>
            {description && (
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                {description}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="Cerrar"
          >
            <X size={18} />
          </button>
        </header>
        <div className="p-6">{children}</div>
      </section>
    </div>
  );
}

function Field({
  label,
  children,
  required = false,
}: {
  label: string;
  children: React.ReactNode;
  required?: boolean;
}) {
  return (
    <label className="block space-y-1.5">
      <span className="text-sm font-medium text-slate-700 dark:text-slate-300">
        {label}
        {required && <span className="ml-1 text-red-500">*</span>}
      </span>
      {children}
    </label>
  );
}

const inputClass =
  'w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15 disabled:cursor-not-allowed disabled:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:disabled:bg-slate-800';

const secondaryButton =
  'inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800';

const primaryButton =
  'inline-flex items-center justify-center gap-2 rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50';

export default function ProductsPage() {
  const { can } = usePermissions();

  const canCreate = can('products.product.create');
  const canUpdate = can('products.product.update');
  const canReadVariants = can('products.variant.read');
  const canCreateVariant = can('products.variant.create');
  const canUpdateVariant = can('products.variant.update');
  const canCreateBarcode = can('products.barcode.create');
  const canDeleteBarcode = can('products.barcode.delete');

  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<CatalogReference[]>([]);
  const [brands, setBrands] = useState<CatalogReference[]>([]);
  const [units, setUnits] = useState<CatalogReference[]>([]);

  const [loading, setLoading] = useState(true);
  const [referencesLoading, setReferencesLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [error, setError] = useState('');
  const [referenceError, setReferenceError] = useState('');
  const [notice, setNotice] = useState('');

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);

  const [productModalOpen, setProductModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [productForm, setProductForm] =
    useState<ProductForm>(EMPTY_PRODUCT_FORM);

  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [variantModalOpen, setVariantModalOpen] = useState(false);
  const [variantForm, setVariantForm] =
    useState<VariantForm>(EMPTY_VARIANT_FORM);
  const [barcodeVariant, setBarcodeVariant] =
    useState<ProductVariant | null>(null);
  const [barcodeForm, setBarcodeForm] =
    useState<BarcodeForm>(EMPTY_BARCODE_FORM);

  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState('');

  const activeCategories = useMemo(
    () => categories.filter((item) => item.isActive),
    [categories],
  );

  const activeBrands = useMemo(
    () => brands.filter((item) => item.isActive),
    [brands],
  );

  const activeUnits = useMemo(
    () => units.filter((item) => item.isActive),
    [units],
  );

  const loadReferences = useCallback(async () => {
    setReferencesLoading(true);
    setReferenceError('');

    try {
      const [categoryResponse, brandResponse, unitResponse] =
        await Promise.all([
          apiFetch<unknown>('/categories?page=1&pageSize=100&isActive=true', {
            skipAuthRefresh: true,
          }),
          apiFetch<unknown>('/brands?page=1&pageSize=100&isActive=true', {
            skipAuthRefresh: true,
          }),
          apiFetch<unknown>('/units?page=1&pageSize=100&isActive=true', {
            skipAuthRefresh: true,
          }),
        ]);

      setCategories(normalizeList<CatalogReference>(categoryResponse).rows);
      setBrands(normalizeList<CatalogReference>(brandResponse).rows);
      setUnits(normalizeList<CatalogReference>(unitResponse).rows);
    } catch (err) {
      setReferenceError(getErrorMessage(err));
    } finally {
      setReferencesLoading(false);
    }
  }, []);

  const loadProducts = useCallback(async () => {
    setLoading(true);
    setError('');

    try {
      const params = new URLSearchParams({
        page: String(page),
        pageSize: String(PAGE_SIZE),
      });

      if (search.trim()) params.set('search', search.trim());
      if (statusFilter !== 'all') {
        params.set('isActive', statusFilter === 'active' ? 'true' : 'false');
      }

      const response = await apiFetch<unknown>(
        `/products?${params.toString()}`,
        { skipAuthRefresh: true },
      );

      const result = normalizeList<Product>(response);

      setProducts(result.rows);
      setTotal(result.total);
      setTotalPages(result.totalPages);
    } catch (err) {
      setError(getErrorMessage(err));
      setProducts([]);
    } finally {
      setLoading(false);
    }
  }, [page, search, statusFilter]);

  useEffect(() => {
    void loadReferences();
  }, [loadReferences]);

  useEffect(() => {
    void loadProducts();
  }, [loadProducts]);

  useEffect(() => {
    setPage(1);
  }, [search, statusFilter]);

  function openCreateProduct() {
    setEditingProduct(null);
    setProductForm(EMPTY_PRODUCT_FORM);
    setProductModalOpen(true);
  }

  function openEditProduct(product: Product) {
    setEditingProduct(product);
    setProductForm({
      code: product.code,
      name: product.name,
      description: product.description ?? '',
      categoryId: product.categoryId,
      brandId: product.brandId ?? '',
      unitOfMeasureId: product.unitOfMeasureId,
      isActive: product.isActive,
    });
    setProductModalOpen(true);
  }

  async function saveProduct(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!productForm.categoryId || !productForm.unitOfMeasureId) {
      setError('Selecciona una categoría y una unidad de medida.');
      return;
    }

    setSaving(true);
    setError('');
    setNotice('');

    try {
      if (editingProduct) {
        await apiFetch(`/products/${editingProduct.id}`, {
          method: 'PATCH',
          body: {
            name: productForm.name.trim(),
            description: productForm.description.trim() || null,
            categoryId: productForm.categoryId,
            brandId: productForm.brandId || null,
            unitOfMeasureId: productForm.unitOfMeasureId,
            isActive: productForm.isActive,
          },
        });
        setNotice('Producto actualizado correctamente.');
      } else {
        await apiFetch('/products', {
          method: 'POST',
          body: {
            code: productForm.code.trim(),
            name: productForm.name.trim(),
            description: productForm.description.trim() || undefined,
            categoryId: productForm.categoryId,
            brandId: productForm.brandId || null,
            unitOfMeasureId: productForm.unitOfMeasureId,
            isActive: productForm.isActive,
          },
        });
        setNotice('Producto creado correctamente.');
      }

      setProductModalOpen(false);
      await loadProducts();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function openProductDetail(product: Product) {
    setSelectedProduct(product);
    setDetailLoading(true);
    setDetailError('');

    try {
      const response = await apiFetch<Product>(`/products/${product.id}`, {
        skipAuthRefresh: true,
      });
      setSelectedProduct(response);
    } catch (err) {
      setDetailError(getErrorMessage(err));
    } finally {
      setDetailLoading(false);
    }
  }

  async function refreshProductDetail() {
    if (!selectedProduct) return;
    await openProductDetail(selectedProduct);
  }

  async function changeProductStatus(product: Product) {
    const nextStatus = !product.isActive;
    const message = nextStatus
      ? `¿Deseas activar el producto "${product.name}"?`
      : `¿Deseas desactivar el producto "${product.name}"?`;

    if (!window.confirm(message)) return;

    setError('');
    setNotice('');

    try {
      await apiFetch(`/products/${product.id}/status`, {
        method: 'PATCH',
        body: { isActive: nextStatus },
      });

      setNotice(
        nextStatus
          ? 'Producto activado correctamente.'
          : 'Producto desactivado correctamente.',
      );

      await loadProducts();
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }

  function openCreateVariant() {
    if (!selectedProduct) return;
    setVariantForm({
      ...EMPTY_VARIANT_FORM,
      unitOfMeasureId:
        selectedProduct.unitOfMeasureId || activeUnits[0]?.id || '',
    });
    setVariantModalOpen(true);
  }

  async function saveVariant(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedProduct) return;

    const attributes: Record<string, string> = {};

    if (variantForm.color.trim()) attributes.color = variantForm.color.trim();
    if (variantForm.size.trim()) attributes.size = variantForm.size.trim();
    if (variantForm.presentation.trim()) {
      attributes.presentation = variantForm.presentation.trim();
    }

    setSaving(true);
    setDetailError('');

    try {
      await apiFetch(`/products/${selectedProduct.id}/variants`, {
        method: 'POST',
        body: {
          sku: variantForm.sku.trim(),
          name: variantForm.name.trim(),
          attributes,
          unitOfMeasureId: variantForm.unitOfMeasureId,
          isDefault: variantForm.isDefault,
          isActive: true,
        },
      });

      setVariantModalOpen(false);
      setVariantForm(EMPTY_VARIANT_FORM);
      await refreshProductDetail();
      await loadProducts();
      setNotice('Variante creada correctamente.');
    } catch (err) {
      setDetailError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function changeVariantStatus(variant: ProductVariant) {
    const nextStatus = !variant.isActive;

    if (
      !window.confirm(
        `${nextStatus ? '¿Activar' : '¿Desactivar'} la variante "${variant.name}"?`,
      )
    ) {
      return;
    }

    setSaving(true);
    setDetailError('');

    try {
      await apiFetch(`/variants/${variant.id}`, {
        method: 'PATCH',
        body: { isActive: nextStatus },
      });

      await refreshProductDetail();
      await loadProducts();
      setNotice('Estado de variante actualizado.');
    } catch (err) {
      setDetailError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function saveBarcode(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!barcodeVariant) return;

    setSaving(true);
    setDetailError('');

    try {
      await apiFetch(`/variants/${barcodeVariant.id}/barcodes`, {
        method: 'POST',
        body: {
          barcode: barcodeForm.barcode.trim(),
          type: barcodeForm.type.trim() || undefined,
          isPrimary: barcodeForm.isPrimary,
        },
      });

      setBarcodeVariant(null);
      setBarcodeForm(EMPTY_BARCODE_FORM);
      await refreshProductDetail();
      await loadProducts();
      setNotice('Código de barras registrado correctamente.');
    } catch (err) {
      setDetailError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function removeBarcode(barcode: BarcodeItem) {
    if (!window.confirm(`¿Eliminar el código ${barcode.barcode}?`)) return;

    setSaving(true);
    setDetailError('');

    try {
      await apiFetch(`/barcodes/${barcode.id}`, {
        method: 'DELETE',
      });

      await refreshProductDetail();
      setNotice('Código de barras eliminado.');
    } catch (err) {
      setDetailError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <main className="space-y-6 pb-8">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <div className="flex items-center gap-2">
            <Package className="text-blue-700 dark:text-blue-400" size={24} />
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              Productos
            </h1>
          </div>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Administra el catálogo, sus variantes y códigos de barras.
          </p>
        </div>

        {canCreate && (
          <button type="button" onClick={openCreateProduct} className={primaryButton}>
            <Plus size={17} />
            Nuevo producto
          </button>
        )}
      </div>

      {notice && (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-300">
          <Check size={17} />
          {notice}
          <button
            type="button"
            onClick={() => setNotice('')}
            className="ml-auto rounded p-1 hover:bg-emerald-100 dark:hover:bg-emerald-900"
            aria-label="Cerrar aviso"
          >
            <X size={15} />
          </button>
        </div>
      )}

      {error && (
        <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300">
          <AlertCircle size={17} className="mt-0.5 shrink-0" />
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError('')}
            className="ml-auto rounded p-1 hover:bg-red-100 dark:hover:bg-red-900"
            aria-label="Cerrar error"
          >
            <X size={15} />
          </button>
        </div>
      )}

      {referenceError && (
        <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-300">
          <AlertCircle size={17} className="mt-0.5 shrink-0" />
          <span>
            No se pudieron cargar todas las categorías, marcas o unidades: {referenceError}
          </span>
          <button
            type="button"
            onClick={() => void loadReferences()}
            className="ml-auto underline"
          >
            Reintentar
          </button>
        </div>
      )}

      <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-950">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
          <div className="relative min-w-0 flex-1">
            <Search
              size={18}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
            />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Buscar por código, nombre o SKU..."
              className={`${inputClass} pl-10`}
            />
          </div>

          <select
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value)}
            className={`${inputClass} lg:w-48`}
            aria-label="Filtrar por estado"
          >
            <option value="all">Todos los estados</option>
            <option value="active">Activos</option>
            <option value="inactive">Inactivos</option>
          </select>

          <button
            type="button"
            onClick={() => {
              void loadProducts();
              void loadReferences();
            }}
            disabled={loading || referencesLoading}
            className={secondaryButton}
          >
            <RefreshCw
              size={16}
              className={loading ? 'animate-spin' : ''}
            />
            Actualizar
          </button>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-sm text-slate-500 dark:text-slate-400">
          <span>
            {loading ? 'Cargando productos...' : `${total} producto(s) encontrado(s)`}
          </span>
          <span>
            Página {page} de {totalPages}
          </span>
        </div>
      </section>

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-950">
        {loading ? (
          <div className="space-y-3 p-6">
            {[1, 2, 3, 4, 5].map((item) => (
              <div
                key={item}
                className="h-12 animate-pulse rounded-lg bg-slate-100 dark:bg-slate-800"
              />
            ))}
          </div>
        ) : error && products.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
            <AlertCircle size={32} className="text-red-500" />
            <p className="mt-3 font-medium text-slate-800 dark:text-slate-200">
              No se pudo cargar el catálogo
            </p>
            <button
              type="button"
              onClick={() => void loadProducts()}
              className={`${secondaryButton} mt-4`}
            >
              <RefreshCw size={15} />
              Reintentar
            </button>
          </div>
        ) : products.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
            <div className="rounded-full bg-slate-100 p-4 dark:bg-slate-800">
              <Box size={28} className="text-slate-500" />
            </div>
            <h3 className="mt-4 font-semibold text-slate-900 dark:text-slate-100">
              No hay productos registrados
            </h3>
            <p className="mt-1 max-w-md text-sm text-slate-500 dark:text-slate-400">
              {search
                ? 'No encontramos productos que coincidan con tu búsqueda.'
                : 'Cuando registres productos, aparecerán en este listado.'}
            </p>
            {canCreate && !search && (
              <button
                type="button"
                onClick={openCreateProduct}
                className={`${primaryButton} mt-5`}
              >
                <Plus size={16} />
                Registrar primer producto
              </button>
            )}
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[850px] text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500 dark:border-slate-800 dark:bg-slate-900/70 dark:text-slate-400">
                  <tr>
                    <th className="px-5 py-3 font-semibold">Producto</th>
                    <th className="px-5 py-3 font-semibold">Categoría</th>
                    <th className="px-5 py-3 font-semibold">Marca</th>
                    <th className="px-5 py-3 font-semibold">Unidad</th>
                    <th className="px-5 py-3 font-semibold">Variantes</th>
                    <th className="px-5 py-3 font-semibold">Estado</th>
                    <th className="px-5 py-3 text-right font-semibold">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {products.map((product) => (
                    <tr
                      key={product.id}
                      className="transition hover:bg-slate-50/80 dark:hover:bg-slate-900/50"
                    >
                      <td className="px-5 py-4">
                        <div className="font-medium text-slate-900 dark:text-slate-100">
                          {product.name}
                        </div>
                        <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                          {product.code}
                        </div>
                      </td>
                      <td className="px-5 py-4 text-slate-600 dark:text-slate-300">
                        {product.category?.name ?? '—'}
                      </td>
                      <td className="px-5 py-4 text-slate-600 dark:text-slate-300">
                        {product.brand?.name ?? '—'}
                      </td>
                      <td className="px-5 py-4 text-slate-600 dark:text-slate-300">
                        {product.unitOfMeasure?.symbol ??
                          product.unitOfMeasure?.name ??
                          '—'}
                      </td>
                      <td className="px-5 py-4">
                        <span className="inline-flex items-center gap-1.5 rounded-md bg-slate-100 px-2 py-1 text-xs font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                          <Tags size={13} />
                          {product.variants?.length ?? 0}
                        </span>
                      </td>
                      <td className="px-5 py-4">
                        <StatusLabel active={product.isActive} />
                      </td>
                      <td className="px-5 py-4">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => void openProductDetail(product)}
                            className="rounded-lg p-2 text-slate-500 transition hover:bg-slate-100 hover:text-blue-700 dark:hover:bg-slate-800 dark:hover:text-blue-400"
                            title="Ver producto y variantes"
                          >
                            <Package size={17} />
                          </button>

                          {canUpdate && (
                            <button
                              type="button"
                              onClick={() => openEditProduct(product)}
                              className="rounded-lg p-2 text-slate-500 transition hover:bg-slate-100 hover:text-blue-700 dark:hover:bg-slate-800 dark:hover:text-blue-400"
                              title="Editar producto"
                            >
                              <Edit size={17} />
                            </button>
                          )}

                          {canUpdate && (
                            <button
                              type="button"
                              onClick={() => void changeProductStatus(product)}
                              className={`rounded-lg p-2 transition hover:bg-slate-100 dark:hover:bg-slate-800 ${
                                product.isActive
                                  ? 'text-slate-500 hover:text-red-600'
                                  : 'text-emerald-600 hover:text-emerald-700'
                              }`}
                              title={product.isActive ? 'Desactivar' : 'Activar'}
                            >
                              {product.isActive ? <X size={17} /> : <Check size={17} />}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <footer className="flex flex-col items-center justify-between gap-3 border-t border-slate-200 px-5 py-4 sm:flex-row dark:border-slate-800">
              <p className="text-sm text-slate-500 dark:text-slate-400">
                Mostrando {products.length} de {total} producto(s)
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((current) => Math.max(1, current - 1))}
                  className={secondaryButton}
                >
                  <ChevronLeft size={16} />
                  Anterior
                </button>
                <span className="min-w-16 text-center text-sm text-slate-600 dark:text-slate-300">
                  {page} / {totalPages}
                </span>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() =>
                    setPage((current) => Math.min(totalPages, current + 1))
                  }
                  className={secondaryButton}
                >
                  Siguiente
                  <ChevronRight size={16} />
                </button>
              </div>
            </footer>
          </>
        )}
      </section>

      {productModalOpen && (
        <Modal
          title={editingProduct ? 'Editar producto' : 'Nuevo producto'}
          description="Completa la información general del producto."
          onClose={() => setProductModalOpen(false)}
        >
          <form onSubmit={saveProduct} className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Código" required>
                <input
                  required
                  maxLength={60}
                  disabled={Boolean(editingProduct)}
                  value={productForm.code}
                  onChange={(event) =>
                    setProductForm((form) => ({
                      ...form,
                      code: event.target.value.toUpperCase(),
                    }))
                  }
                  placeholder="Ej. PROD-001"
                  className={inputClass}
                />
              </Field>

              <Field label="Nombre del producto" required>
                <input
                  required
                  maxLength={200}
                  value={productForm.name}
                  onChange={(event) =>
                    setProductForm((form) => ({
                      ...form,
                      name: event.target.value,
                    }))
                  }
                  placeholder="Nombre del producto"
                  className={inputClass}
                />
              </Field>

              <Field label="Categoría" required>
                <select
                  required
                  value={productForm.categoryId}
                  onChange={(event) =>
                    setProductForm((form) => ({
                      ...form,
                      categoryId: event.target.value,
                    }))
                  }
                  disabled={referencesLoading}
                  className={inputClass}
                >
                  <option value="">Seleccionar categoría</option>
                  {activeCategories.map((category) => (
                    <option key={category.id} value={category.id}>
                      {category.name}
                    </option>
                  ))}
                </select>
              </Field>

              <Field label="Marca">
                <select
                  value={productForm.brandId}
                  onChange={(event) =>
                    setProductForm((form) => ({
                      ...form,
                      brandId: event.target.value,
                    }))
                  }
                  disabled={referencesLoading}
                  className={inputClass}
                >
                  <option value="">Sin marca</option>
                  {activeBrands.map((brand) => (
                    <option key={brand.id} value={brand.id}>
                      {brand.name}
                    </option>
                  ))}
                </select>
              </Field>

              <Field label="Unidad de medida" required>
                <select
                  required
                  value={productForm.unitOfMeasureId}
                  onChange={(event) =>
                    setProductForm((form) => ({
                      ...form,
                      unitOfMeasureId: event.target.value,
                    }))
                  }
                  disabled={referencesLoading}
                  className={inputClass}
                >
                  <option value="">Seleccionar unidad</option>
                  {activeUnits.map((unit) => (
                    <option key={unit.id} value={unit.id}>
                      {unit.name} ({unit.symbol ?? unit.code})
                    </option>
                  ))}
                </select>
              </Field>

              <div className="flex items-end">
                <label className="flex items-center gap-2 pb-2 text-sm text-slate-700 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={productForm.isActive}
                    onChange={(event) =>
                      setProductForm((form) => ({
                        ...form,
                        isActive: event.target.checked,
                      }))
                    }
                    className="h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-500"
                  />
                  Producto activo
                </label>
              </div>
            </div>

            <Field label="Descripción">
              <textarea
                rows={3}
                maxLength={5000}
                value={productForm.description}
                onChange={(event) =>
                  setProductForm((form) => ({
                    ...form,
                    description: event.target.value,
                  }))
                }
                placeholder="Descripción o características generales del producto"
                className={inputClass}
              />
            </Field>

            {(!activeCategories.length || !activeUnits.length) && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-300">
                Para registrar productos necesitas tener al menos una categoría
                y una unidad de medida activas.
              </div>
            )}

            <div className="flex flex-col-reverse justify-end gap-2 border-t border-slate-200 pt-4 sm:flex-row dark:border-slate-800">
              <button
                type="button"
                onClick={() => setProductModalOpen(false)}
                className={secondaryButton}
                disabled={saving}
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={
                  saving ||
                  referencesLoading ||
                  !activeCategories.length ||
                  !activeUnits.length
                }
                className={primaryButton}
              >
                {saving && <Loader2 size={16} className="animate-spin" />}
                {editingProduct ? 'Guardar cambios' : 'Crear producto'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {selectedProduct && (
        <Modal
          title={selectedProduct.name}
          description={`Código: ${selectedProduct.code} · Variantes y códigos de barras`}
          onClose={() => {
            setSelectedProduct(null);
            setDetailError('');
          }}
          wide
        >
          <div className="space-y-5">
            {detailError && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300">
                {detailError}
              </div>
            )}

            <div className="grid gap-3 rounded-lg bg-slate-50 p-4 sm:grid-cols-3 dark:bg-slate-900">
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">Categoría</p>
                <p className="mt-1 text-sm font-medium text-slate-900 dark:text-slate-100">
                  {selectedProduct.category?.name ?? '—'}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">Marca</p>
                <p className="mt-1 text-sm font-medium text-slate-900 dark:text-slate-100">
                  {selectedProduct.brand?.name ?? 'Sin marca'}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">Estado</p>
                <div className="mt-1">
                  <StatusLabel active={selectedProduct.isActive} />
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-semibold text-slate-900 dark:text-slate-100">
                  Variantes del producto
                </h3>
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  Cada variante tiene su propio SKU y atributos.
                </p>
              </div>
              {canCreateVariant && selectedProduct.isActive && (
                <button
                  type="button"
                  onClick={openCreateVariant}
                  className={primaryButton}
                >
                  <CirclePlus size={16} />
                  Nueva variante
                </button>
              )}
            </div>

            {detailLoading ? (
              <div className="flex items-center justify-center gap-2 py-10 text-sm text-slate-500">
                <Loader2 size={18} className="animate-spin" />
                Cargando información...
              </div>
            ) : !canReadVariants ? (
              <p className="rounded-lg bg-slate-50 p-4 text-sm text-slate-500 dark:bg-slate-900 dark:text-slate-400">
                Tu usuario no tiene permiso para consultar las variantes.
              </p>
            ) : !selectedProduct.variants?.length ? (
              <div className="rounded-lg border border-dashed border-slate-300 px-4 py-10 text-center dark:border-slate-700">
                <Box className="mx-auto text-slate-400" size={28} />
                <p className="mt-2 font-medium text-slate-800 dark:text-slate-200">
                  Este producto todavía no tiene variantes.
                </p>
                <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                  Registra una variante para asignarle SKU y códigos de barras.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {selectedProduct.variants.map((variant) => (
                  <article
                    key={variant.id}
                    className="rounded-lg border border-slate-200 p-4 dark:border-slate-800"
                  >
                    <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h4 className="font-semibold text-slate-900 dark:text-slate-100">
                            {variant.name}
                          </h4>
                          {variant.isDefault && (
                            <span className="rounded-full bg-blue-50 px-2 py-0.5 text-xs font-medium text-blue-700 dark:bg-blue-950/40 dark:text-blue-300">
                              Predeterminada
                            </span>
                          )}
                          <StatusLabel active={variant.isActive} />
                        </div>
                        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                          SKU: {variant.sku} · Unidad:{' '}
                          {variant.unitOfMeasure?.symbol ??
                            variant.unitOfMeasure?.name ??
                            '—'}
                        </p>

                        {variant.attributes &&
                          Object.keys(variant.attributes).length > 0 && (
                            <div className="mt-2 flex flex-wrap gap-2">
                              {Object.entries(variant.attributes).map(
                                ([key, value]) => (
                                  <span
                                    key={key}
                                    className="rounded-md bg-slate-100 px-2 py-1 text-xs text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                                  >
                                    {key}: {String(value)}
                                  </span>
                                ),
                              )}
                            </div>
                          )}
                      </div>

                      <div className="flex shrink-0 items-center gap-1">
                        {canCreateBarcode && variant.isActive && (
                          <button
                            type="button"
                            onClick={() => {
                              setBarcodeVariant(variant);
                              setBarcodeForm(EMPTY_BARCODE_FORM);
                            }}
                            className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-blue-700 dark:hover:bg-slate-800 dark:hover:text-blue-400"
                            title="Agregar código de barras"
                          >
                            <Barcode size={18} />
                          </button>
                        )}

                        {canUpdateVariant && (
                          <button
                            type="button"
                            onClick={() => void changeVariantStatus(variant)}
                            disabled={saving}
                            className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                            title={variant.isActive ? 'Desactivar variante' : 'Activar variante'}
                          >
                            {variant.isActive ? (
                              <X size={17} />
                            ) : (
                              <Check size={17} />
                            )}
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="mt-3 border-t border-slate-100 pt-3 dark:border-slate-800">
                      <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                        Códigos de barras
                      </p>

                      {variant.barcodes.length === 0 ? (
                        <p className="text-sm text-slate-400">
                          Sin códigos de barras registrados.
                        </p>
                      ) : (
                        <div className="flex flex-wrap gap-2">
                          {variant.barcodes.map((barcode) => (
                            <span
                              key={barcode.id}
                              className="inline-flex items-center gap-2 rounded-md border border-slate-200 px-2.5 py-1.5 text-xs text-slate-700 dark:border-slate-700 dark:text-slate-300"
                            >
                              <Barcode size={14} />
                              {barcode.barcode}
                              {barcode.type && (
                                <span className="text-slate-400">
                                  ({barcode.type})
                                </span>
                              )}
                              {barcode.isPrimary && (
                                <span className="font-medium text-blue-700 dark:text-blue-400">
                                  Principal
                                </span>
                              )}
                              {canDeleteBarcode && (
                                <button
                                  type="button"
                                  onClick={() => void removeBarcode(barcode)}
                                  disabled={saving}
                                  className="rounded p-0.5 text-slate-400 hover:text-red-600"
                                  title="Eliminar código"
                                >
                                  <X size={13} />
                                </button>
                              )}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>
        </Modal>
      )}

      {variantModalOpen && selectedProduct && (
        <Modal
          title="Nueva variante"
          description={`Producto: ${selectedProduct.name}`}
          onClose={() => setVariantModalOpen(false)}
        >
          <form onSubmit={saveVariant} className="space-y-4">
            <Field label="SKU" required>
              <input
                required
                maxLength={80}
                value={variantForm.sku}
                onChange={(event) =>
                  setVariantForm((form) => ({
                    ...form,
                    sku: event.target.value.toUpperCase(),
                  }))
                }
                placeholder="Ej. CASCO-AMARILLO"
                className={inputClass}
              />
            </Field>

            <Field label="Nombre de la variante" required>
              <input
                required
                maxLength={160}
                value={variantForm.name}
                onChange={(event) =>
                  setVariantForm((form) => ({
                    ...form,
                    name: event.target.value,
                  }))
                }
                placeholder="Ej. Casco amarillo"
                className={inputClass}
              />
            </Field>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Color">
                <input
                  value={variantForm.color}
                  onChange={(event) =>
                    setVariantForm((form) => ({
                      ...form,
                      color: event.target.value,
                    }))
                  }
                  placeholder="Ej. Amarillo"
                  className={inputClass}
                />
              </Field>

              <Field label="Talla / Número">
                <input
                  value={variantForm.size}
                  onChange={(event) =>
                    setVariantForm((form) => ({
                      ...form,
                      size: event.target.value,
                    }))
                  }
                  placeholder="Ej. 42, M, XL"
                  className={inputClass}
                />
              </Field>
            </div>

            <Field label="Presentación">
              <input
                value={variantForm.presentation}
                onChange={(event) =>
                  setVariantForm((form) => ({
                    ...form,
                    presentation: event.target.value,
                  }))
                }
                placeholder="Ej. Caja de 12 unidades"
                className={inputClass}
              />
            </Field>

            <Field label="Unidad de medida" required>
              <select
                required
                value={variantForm.unitOfMeasureId}
                onChange={(event) =>
                  setVariantForm((form) => ({
                    ...form,
                    unitOfMeasureId: event.target.value,
                  }))
                }
                className={inputClass}
              >
                <option value="">Seleccionar unidad</option>
                {activeUnits.map((unit) => (
                  <option key={unit.id} value={unit.id}>
                    {unit.name} ({unit.symbol ?? unit.code})
                  </option>
                ))}
              </select>
            </Field>

            <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={variantForm.isDefault}
                onChange={(event) =>
                  setVariantForm((form) => ({
                    ...form,
                    isDefault: event.target.checked,
                  }))
                }
                className="h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-500"
              />
              Establecer como variante predeterminada
            </label>

            <div className="flex flex-col-reverse justify-end gap-2 border-t border-slate-200 pt-4 sm:flex-row dark:border-slate-800">
              <button
                type="button"
                onClick={() => setVariantModalOpen(false)}
                className={secondaryButton}
                disabled={saving}
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={saving || !activeUnits.length}
                className={primaryButton}
              >
                {saving && <Loader2 size={16} className="animate-spin" />}
                Crear variante
              </button>
            </div>
          </form>
        </Modal>
      )}

      {barcodeVariant && (
        <Modal
          title="Agregar código de barras"
          description={`Variante: ${barcodeVariant.name} · SKU: ${barcodeVariant.sku}`}
          onClose={() => setBarcodeVariant(null)}
        >
          <form onSubmit={saveBarcode} className="space-y-4">
            <Field label="Código de barras" required>
              <input
                required
                maxLength={120}
                autoFocus
                value={barcodeForm.barcode}
                onChange={(event) =>
                  setBarcodeForm((form) => ({
                    ...form,
                    barcode: event.target.value,
                  }))
                }
                placeholder="Escanea o escribe el código"
                className={inputClass}
              />
            </Field>

            <Field label="Tipo de código">
              <select
                value={barcodeForm.type}
                onChange={(event) =>
                  setBarcodeForm((form) => ({
                    ...form,
                    type: event.target.value,
                  }))
                }
                className={inputClass}
              >
                <option value="">No especificado</option>
                <option value="EAN13">EAN-13</option>
                <option value="EAN8">EAN-8</option>
                <option value="UPC">UPC</option>
                <option value="CODE128">CODE-128</option>
                <option value="CODE39">CODE-39</option>
                <option value="QR">QR</option>
                <option value="OTHER">Otro</option>
              </select>
            </Field>

            <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={barcodeForm.isPrimary}
                onChange={(event) =>
                  setBarcodeForm((form) => ({
                    ...form,
                    isPrimary: event.target.checked,
                  }))
                }
                className="h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-500"
              />
              Establecer como código principal
            </label>

            <div className="flex flex-col-reverse justify-end gap-2 border-t border-slate-200 pt-4 sm:flex-row">
              <button
                type="button"
                onClick={() => setBarcodeVariant(null)}
                className={secondaryButton}
                disabled={saving}
              >
                Cancelar
              </button>
              <button type="submit" disabled={saving} className={primaryButton}>
                {saving && <Loader2 size={16} className="animate-spin" />}
                Registrar código
              </button>
            </div>
          </form>
        </Modal>
      )}
    </main>
  );
}
