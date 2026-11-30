'use client'

import { usePathname, useRouter } from 'next/navigation'
import * as React from 'react'
import { useAuth } from '@/components/providers/auth-provider'
import { usePermissions } from '@/hooks/use-permissions'
import { Table, TableHeader, TableBody, TableRow, TableCell, TableHead } from '@/components/ui/table'
import { Skeleton } from '@/components/ui/skeleton'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog'
import { Tooltip, TooltipTrigger, TooltipContent } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'
import { DeleteIcon, EditIcon, SearchIcon, CheckIcon, XIcon } from 'lucide-react'
import { apiFetch } from '@/lib/api-client'


export function SellerSalesPage() {
  const pathname = usePathname()
  const router = useRouter()
  const { user } = useAuth()
  const { can } = usePermissions()

  // Seller identification
  const sellerId = user?.id
  const isSuperAdmin = user?.isSuperAdmin

  // State for product search
  const [search, setSearch] = React.useState('')
  const [products, setProducts] = React.useState<any[]>([])
  const [isSearching, setIsSearching] = React.useState(false)

  // Cart state
  const [cartItems, setCartItems] = React.useState<any[]>([])
  const [isCreating, setIsCreating] = React.useState(false)

  // Load products for search
  React.useEffect(() => {
    let cancelled = false
    apiFetch('/api/v1/products?isActive=true', {
      skipAuthRefresh: true,
    })
      .then((result: any) => {
        if (cancelled) return
        setProducts(result.data?.rows || [])
      })
      .catch((error: unknown) => {
        if (cancelled) return
        console.error('Error loading products:', error)
      })
      .finally(() => {
        if (!cancelled) setIsSearching(false)
      })
  }, [])

  // Search products by name
  React.useEffect(() => {
    if (!search || search.length < 2) {
      setProducts([])
      return
    }
    setIsSearching(true)
    let cancelled = false
    apiFetch(`/api/v1/products?search=${search}&isActive=true`, {
      skipAuthRefresh: true,
    })
      .then((result: any) => {
        if (cancelled) return
        setProducts(result.data?.rows || [])
      })
      .catch((error: unknown) => {
        if (cancelled) return
        console.error('Error searching products:', error)
      })
      .finally(() => {
        if (!cancelled) setIsSearching(false)
      })
  }, [search])

  // Add product to cart
  const handleAddToCart = (product: any, quantity: number = 1) => {
    const existing = cartItems.find((item: any) => item.productId === product.id)
    if (existing) {
      setCartItems(
        cartItems.map((item: any) =>
          item.productId === product.id ? { ...item, quantity: item.quantity + quantity } : item
        )
      )
    } else {
      setCartItems([
        ...cartItems,
        { productId: product.id, productCode: product.code, productName: product.name, quantity }
      ])
    }
  }

  // Remove item from cart
  const handleRemoveFromCart = (productId: string) => {
    setCartItems(cartItems.filter((item: any) => item.productId !== productId))
  }

  // Update quantity
  const handleUpdateQuantity = (productId: string, quantity: number) => {
    if (quantity <= 0) {
      setCartItems(cartItems.filter((item: any) => item.productId !== productId))
    } else {
      setCartItems(
        cartItems.map((item: any) =>
          item.productId === productId ? { ...item, quantity } : item
        )
      )
    }
  }

  // Calculate totals
  const subtotal = cartItems.reduce(
    (sum: number, item: any) => sum + (item.unitPrice || 0) * item.quantity,
    0
  )
  const taxRate = 0.13; // 13% tax
  const tax = subtotal * taxRate;
  const total = subtotal + tax

  // Confirm sale
  const handleConfirmSale = async () => {
    if (cartItems.length === 0) return
    setIsCreating(true)
    try {
      await apiFetch('/api/v1/sales-orders', {
        method: 'POST',
        body: {
          code: `VEN-${Date.now().toString(36).padStart(6, '0')}`,
          sellerId: sellerId,
          customerId: null,
          warehouseId: null,
          items: cartItems.map((item: any) => ({
            productId: item.productId,
            quantity: item.quantity,
            unitPrice: item.unitPrice || 0,
            discountPct: 0,
            total: (item.unitPrice || 0) * item.quantity,
          })),
          ...(isSuperAdmin && { status: 'CONFIRMED' }),
        },
        skipAuthRefresh: true,
      })
      setIsCreating(false)
      setCartItems([])
      router.refresh()
    } catch (err: any) {
      setIsCreating(false)
      console.error('Error registering sale:', err)
    }
  }

  return (
    <div className="pace">
      <h1 className="mt-6 text-3xl font-bold tracking-tight text-foreground">
        Ventas - {user?.firstName + ' ' + user?.lastName || user?.email || 'Vendedor'}
      </h1>

      {/* Seller info and totals */}
      <div className="mb-6">
        <div className="flex items-baseline gap-2">
          <span className="text-sm text-muted-foreground">Vendedor:</span>
          <span className="font-medium">{user?.firstName + ' ' + user?.lastName || '—'}</span>
        </div>
        <div className="flex items-baseline gap-2 mt-2">
          <span className="text-sm text-muted-foreground">Total ventas día:</span>
          <span className="font-medium text-primary">{(subtotal)}</span>
        </div>
      </div>

      {/* Product search and cart */}
      <div className="grid grid-cols-1 gap-4 mb-6">
        {/* Product search panel */}
        <div className="border rounded p-4">
          <div className="flex gap-2 mb-4">
            <SearchIcon className="size-4 opacity-50" aria-hidden />
            <input
              type="text"
              placeholder="Buscar producto por nombre"
              value={search}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => setSearch(e.target.value)}
              disabled={isSearching}
              className="flex-1 rounded border border-border px-3 py-2 text-sm focus:outline-none focus:ring-2 focus-ring-primary/20"
            />
            {isSearching && <span className="text-xs text-muted-foreground">Buscando…</span>}
          </div>

          {isSearching ? (
            <div className="mt-3">
              <Skeleton className="h-6 w-24" />
              <Skeleton className="h-6 w-40" />
              <Skeleton className="h-6 w-40" />
            </div>
          ) : products.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-4">
              No se encontraron productos
            </p>
          ) : products.length > 0 ? (
            <div className="grid grid-cols-2 gap-2">
              {products.map((product: any) => (
                <div
                  key={product.id}
                  onClick={() => handleAddToCart(product)}
                  className="cursor-pointer p-3 rounded border border-hover"
                >
                  <div className="text-xs text-muted-foreground">{product.code || '—'}</div>
                  <div className="font-medium truncate">{product.name}</div>
                  <div className="text-xs">{product.description ? product.description.substring(0, 40) + '…' : ''}</div>
                </div>
              ))}
            </div>
          ) : null}
        </div>

        {/* Cart panel */}
        <div className="border rounded p-4 h-[400px] overflow-y-auto">
          <h3 className="font-semibold mb-4">Carrito</h3>

          {cartItems.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-4">
              Agrega productos para comenzar
            </p>
          ) : (
            <div className="space-y-3">
              {cartItems.map((item: any) => (
                <div key={item.productId} className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <span className="font-medium truncate">{item.productName}</span>
                    <span className="text-xs text-muted-foreground">{item.productCode || '—'}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      value={item.quantity}
                      onChange={(e: React.ChangeEvent<HTMLInputElement>) => handleUpdateQuantity(item.productId, Number(e.target.value))}
                      min="1"
                      className="border rounded border-border px-2 py-1 text-sm"
                    />
                    
<span className="text-sm">{item.unitPrice ? (item.unitPrice) : '—'}</span>
                  </div>
                  <span className="text-sm font-medium">
                    {(item.unitPrice * item.quantity)}
                  </span>
                  <Button
                    size="sm"
                    variant="default"
                    onClick={() => handleRemoveFromCart(item.productId)}
                    className="px-2 py-1 text-xs"
                  >
                    <XIcon className="size-3 me-1" aria-hidden /> Quitar
                  </Button>
                </div>
              ))}

              <div className="pt-3 border-t">
                <div className="flex justify-between text-sm">
                  <span>Subtotal</span>
                  <span>{(subtotal)}</span>
                </div>
                <div className="flex justify-between text-sm">
                  <span>Impuesto (13%)</span>
                  <span>{(tax)}</span>
                </div>
                <div className="flex justify-between font-bold text-lg">
                  <span>Total</span>
                  <span>{(total)}</span>
                </div>
              </div>
            </div>
          )}

          {cartItems.length > 0 ? (
            <div className="mt-4">
              <Button
                disabled={isCreating}
                variant="default"
                onClick={handleConfirmSale}
                className="w-full"
              >
                <CheckIcon className="size-4 me-2" aria-hidden /> Confirmar Venta
              </Button>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  )
}

