'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ChevronUp,
  HelpCircle,
  Lock,
  Menu,
  RotateCcw,
  Settings as SettingsIcon,
  ShoppingBag,
  Store,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { useToast } from '@/components/ui/toast';
import { Modal } from '@/components/ui/modal';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { calculateCartTotals } from '@/services/pos/calculations';
import { playPosBeep } from '@/services/pos/hardware';
import { PosService } from '@/services/pos/pos.service';
import {
  PosBill,
  PosCartItem,
  PosCustomer,
  PosDiscountType,
  PosHeldBill,
  PosPaymentLine,
  PosProduct,
  PosSettings,
  PosShift,
} from '@/services/pos/types';
import { SearchBar } from '@/components/pos/SearchBar';
import { CategoryChips } from '@/components/pos/CategoryChips';
import { ProductGrid } from '@/components/pos/ProductGrid';
import { CustomerSelector } from '@/components/pos/CustomerSelector';
import { QuickAddCustomerModal } from '@/components/pos/QuickAddCustomerModal';
import { Cart } from '@/components/pos/Cart';
import { HeldBillsBar } from '@/components/pos/HeldBillsBar';
import { PaymentModal } from '@/components/pos/PaymentModal';
import { ReceiptPreview } from '@/components/pos/ReceiptPreview';
import { ReturnScreen } from '@/components/pos/ReturnScreen';
import { ShiftOpenModal } from '@/components/pos/ShiftOpenModal';
import { ShiftCloseScreen } from '@/components/pos/ShiftCloseScreen';
import { ShortcutsHelp } from '@/components/pos/ShortcutsHelp';
import { SettingsModal } from '@/components/pos/SettingsModal';
import { BarcodeScannerModal } from '@/components/pos/BarcodeScannerModal';

export default function PosBillingPage() {
  const { user, activeBusiness } = useAuth();
  const { toast } = useToast();
  const posPrivileged = Boolean(user?.roles?.includes('SUPER_ADMIN') || user?.roles?.includes('BUSINESS_OWNER'));
  const canPos = (feature: string) => posPrivileged || Boolean(user?.permissions?.includes(`pos:${feature}`));
  const canAccessPos = canPos('access_terminal');
  const canCatalog = canAccessPos;
  const canLookupCustomers = canAccessPos;
  const canCreateCustomers = canPos('customer_create');
  const canCheckout = canPos('checkout');
  const canHoldBills = canPos('hold_bill');
  const canSalesHistory = canPos('sales_history');
  const canProcessReturns = canPos('process_return') && canSalesHistory;
  const canManageShift = canPos('manage_shift');
  const canOpenShift = canManageShift;
  const canCloseShift = canManageShift;
  const canManageSettings = canPos('manage_settings');
  const canPrintReceipt = canPos('print_receipt');
  const canScanBarcode = canPos('barcode_scan');

  // Core data state
  const [products, setProducts] = useState<PosProduct[]>([]);
  const [customers, setCustomers] = useState<PosCustomer[]>([]);
  const [bills, setBills] = useState<PosBill[]>([]);
  const [heldBills, setHeldBills] = useState<PosHeldBill[]>([]);
  const [shift, setShift] = useState<PosShift | null>(null);
  const [settings, setSettings] = useState<PosSettings>(() => PosService.getSettings());
  const [loadingProducts, setLoadingProducts] = useState(true);

  // Live clock & online status
  const [now, setNow] = useState<Date>(() => new Date());
  const [isOnline, setIsOnline] = useState(true);

  // Search & catalog filters
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [searchShaking, setSearchShaking] = useState(false);

  // Current bill state
  const [cart, setCart] = useState<PosCartItem[]>([]);
  const [selectedCartIdx, setSelectedCartIdx] = useState(0);
  const [lastAddedProductId, setLastAddedProductId] = useState<string | null>(null);
  const [selectedCustomerId, setSelectedCustomerId] = useState('cust-walkin');
  const [billDiscountType, setBillDiscountType] = useState<PosDiscountType>('PERCENT');
  const [billDiscountValue, setBillDiscountValue] = useState(0);
  const [branchStateCode, setBranchStateCode] = useState('');

  // Undo remove banner
  const [undoState, setUndoState] = useState<{ item: PosCartItem; index: number } | null>(null);

  // Modals & drawers
  const [menuOpen, setMenuOpen] = useState(false);
  const [mobileCartOpen, setMobileCartOpen] = useState(false);
  const [quickAddCustomerOpen, setQuickAddCustomerOpen] = useState(false);
  const [paymentOpen, setPaymentOpen] = useState(false);
  const [receiptBill, setReceiptBill] = useState<PosBill | null>(null);
  const [returnOpen, setReturnOpen] = useState(false);
  const [closeShiftOpen, setCloseShiftOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [stockConfirm, setStockConfirm] = useState<{ product: PosProduct; nextQty: number } | null>(null);
  const [recallConfirm, setRecallConfirm] = useState<PosHeldBill | null>(null);

  // Resizable split-panel state (persisted in localStorage)
  const SPLIT_STORAGE_KEY = 'nirvagam_pos_split_pct_v2';
  const MIN_LEFT_PX = 280;
  const MIN_RIGHT_PX = 360;
  const [leftPanelPct, setLeftPanelPct] = useState<number>(40);
  const [isResizing, setIsResizing] = useState(false);
  const splitContainerRef = useRef<HTMLDivElement>(null);

  // Refs
  const searchInputRef = useRef<HTMLInputElement>(null);
  const billDiscountInputRef = useRef<HTMLInputElement>(null);
  const customerSearchRef = useRef<HTMLInputElement>(null);
  const cartContainerRef = useRef<HTMLDivElement>(null);

  const anyModalOpen =
    !shift ||
    quickAddCustomerOpen ||
    paymentOpen ||
    Boolean(receiptBill) ||
    returnOpen ||
    closeShiftOpen ||
    shortcutsOpen ||
    settingsOpen ||
    Boolean(stockConfirm) ||
    Boolean(recallConfirm);

  // Initial load
  useEffect(() => {
    let mounted = true;
    if (!canAccessPos || !activeBusiness?.branchId) {
      setProducts([]);
      setCustomers([]);
      setBills([]);
      setHeldBills([]);
      setCart([]);
      setSelectedCustomerId('cust-walkin');
      setLoadingProducts(false);
      return () => {
        mounted = false;
      };
    }

    async function init() {
      setLoadingProducts(true);
      setProducts([]);
      setCustomers([]);
      setBills([]);
      setCart([]);
      setSelectedCustomerId('cust-walkin');
      const activeShift = PosService.getActiveShift();
      const [prods, custs, pastBills, taxContext] = await Promise.all([
        canCatalog ? PosService.getProducts() : Promise.resolve([]),
        canLookupCustomers ? PosService.getCustomers() : Promise.resolve([{ id: 'cust-walkin', name: 'Walk-in Customer', phone: '', isWalkIn: true, balanceDue: 0 }]),
        canSalesHistory && activeShift ? PosService.getBills(activeShift.id) : Promise.resolve([]),
        canCatalog ? PosService.getTaxContext().catch(() => null) : Promise.resolve(null),
      ]);
      if (!mounted) return;
      setProducts(prods);
      setCustomers(custs);
      setBills(pastBills);
      setShift(activeShift);
      setBranchStateCode(taxContext?.stateCode?.trim() || '');
      const baseSettings = PosService.getSettings();
      setSettings(
        taxContext
          ? {
              ...baseSettings,
              storeName:
                taxContext.tradeName?.trim() ||
                taxContext.businessName?.trim() ||
                baseSettings.storeName,
              storePhone: taxContext.phone?.trim() || '',
              gstin: taxContext.gstin?.trim() || '',
              storeAddress: taxContext.address?.trim() || baseSettings.storeAddress,
            }
          : baseSettings,
      );
      try {
        const savedPct = Number(localStorage.getItem(SPLIT_STORAGE_KEY));
        if (Number.isFinite(savedPct) && savedPct >= 25 && savedPct <= 80) {
          setLeftPanelPct(savedPct);
        }
      } catch {
        // Ignore storage errors
      }
      setLoadingProducts(false);
    }
    init();
    return () => {
      mounted = false;
    };
  }, [activeBusiness?.branchId, canAccessPos, canCatalog, canLookupCustomers, canSalesHistory]);

  useEffect(() => {
    setHeldBills(
      activeBusiness?.id ? PosService.getHeldBills(activeBusiness.id) : [],
    );
  }, [activeBusiness?.id]);

  // Clock & network status
  useEffect(() => {
    setIsOnline(typeof navigator !== 'undefined' ? navigator.onLine : true);
    const timer = setInterval(() => setNow(new Date()), 1000);
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      clearInterval(timer);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const clampSplitPct = useCallback((pct: number): number => {
    const width = splitContainerRef.current?.getBoundingClientRect().width || 0;
    if (width <= 0) return Math.min(78, Math.max(28, pct));
    const minLeftPct = Math.min(48, (MIN_LEFT_PX / width) * 100);
    const maxLeftPct = Math.max(52, 100 - (MIN_RIGHT_PX / width) * 100);
    return Math.min(maxLeftPct, Math.max(minLeftPct, pct));
  }, []);

  const persistSplitPct = useCallback((pct: number) => {
    try {
      localStorage.setItem(SPLIT_STORAGE_KEY, pct.toFixed(2));
    } catch {
      // Ignore storage errors
    }
  }, []);

  useEffect(() => {
    const onWindowResize = () => {
      setLeftPanelPct((prev) => clampSplitPct(prev));
    };
    window.addEventListener('resize', onWindowResize);
    return () => window.removeEventListener('resize', onWindowResize);
  }, [clampSplitPct]);

  const startResizing = useCallback(
    (clientXStart?: number) => {
      if (!splitContainerRef.current) return;
      setIsResizing(true);
      document.body.style.cursor = 'col-resize';

      let latestPct = leftPanelPct;

      const updateFromClientX = (clientX: number) => {
        const rect = splitContainerRef.current?.getBoundingClientRect();
        if (!rect || rect.width <= 0) return;
        const rawPct = ((clientX - rect.left) / rect.width) * 100;
        const clamped = clampSplitPct(rawPct);
        latestPct = clamped;
        setLeftPanelPct(clamped);
      };

      if (typeof clientXStart === 'number') {
        updateFromClientX(clientXStart);
      }

      const onMouseMove = (e: MouseEvent) => {
        e.preventDefault();
        updateFromClientX(e.clientX);
      };
      const onTouchMove = (e: TouchEvent) => {
        if (e.touches[0]) updateFromClientX(e.touches[0].clientX);
      };
      const stop = () => {
        setIsResizing(false);
        document.body.style.cursor = '';
        persistSplitPct(latestPct);
        window.removeEventListener('mousemove', onMouseMove);
        window.removeEventListener('mouseup', stop);
        window.removeEventListener('touchmove', onTouchMove);
        window.removeEventListener('touchend', stop);
      };

      window.addEventListener('mousemove', onMouseMove);
      window.addEventListener('mouseup', stop);
      window.addEventListener('touchmove', onTouchMove, { passive: true });
      window.addEventListener('touchend', stop);
    },
    [leftPanelPct, clampSplitPct, persistSplitPct],
  );

  // Keep search bar focused when no modal is open
  useEffect(() => {
    if (!anyModalOpen) {
      const id = setTimeout(() => searchInputRef.current?.focus(), 60);
      return () => clearTimeout(id);
    }
  }, [anyModalOpen]);

  const categories = useMemo(
    () => Array.from(new Set(products.map((p) => p.category).filter(Boolean))).sort(),
    [products],
  );

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products.filter((p) => {
      const catMatch = selectedCategory === 'All' || p.category === selectedCategory;
      if (!catMatch) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.barcode.toLowerCase().includes(q)
      );
    });
  }, [products, selectedCategory, searchQuery]);

  const selectedCustomer = useMemo(
    () => customers.find((c) => c.id === selectedCustomerId) || customers[0] || {
      id: 'cust-walkin',
      name: 'Walk-in Customer',
      phone: '',
      isWalkIn: true,
      balanceDue: 0,
    },
    [customers, selectedCustomerId],
  );

  const totals = useMemo(
    () =>
      calculateCartTotals(cart, billDiscountType, billDiscountValue, {
        businessStateCode: branchStateCode,
        customerStateCode: selectedCustomer.stateCode || branchStateCode,
      }),
    [cart, billDiscountType, billDiscountValue, branchStateCode, selectedCustomer.stateCode],
  );

  const commitAddToCart = useCallback(
    (product: PosProduct) => {
      setCart((prev) => {
        const idx = prev.findIndex((i) => i.productId === product.id);
        if (idx >= 0) {
          const copy = [...prev];
          copy[idx] = { ...copy[idx], qty: copy[idx].qty + 1 };
          setSelectedCartIdx(idx);
          return copy;
        }
        const next: PosCartItem = {
          productId: product.id,
          name: product.name,
          sku: product.sku,
          barcode: product.barcode,
          price: product.price,
          taxRate: product.taxRate,
          unit: product.unit,
          qty: 1,
          discountType: 'PERCENT',
          discountValue: 0,
          isTaxInclusive: Boolean(product.isTaxInclusive),
        };
        setSelectedCartIdx(prev.length);
        return [...prev, next];
      });
      setLastAddedProductId(product.id);
      playPosBeep('success', settings.soundEnabled);
      toast({
        type: 'success',
        title: 'Added to bill',
        message: `${product.name} (₹${product.price})`,
        duration: 1600,
      });
    },
    [settings.soundEnabled, toast],
  );

  const handleSelectProduct = useCallback(
    (product: PosProduct) => {
      const currentInCart = cart.find((i) => i.productId === product.id)?.qty || 0;
      const nextQty = currentInCart + 1;
      if (product.stock <= 0 || nextQty > product.stock) {
        playPosBeep('error', settings.soundEnabled);
        toast({
          type: 'error',
          title: 'Stock Limit Reached',
          message:
            product.stock <= 0
              ? `${product.name} is out of stock.`
              : `Only ${product.stock} ${product.unit} available for ${product.name}.`,
          duration: 2400,
        });
        return;
      }
      commitAddToCart(product);
    },
    [cart, commitAddToCart, settings.soundEnabled, toast],
  );

  const handleBarcodeEnter = useCallback(
    async (rawQuery: string) => {
      const q = rawQuery.trim();
      if (!q) return;

      const matched =
        products.find(
          (p) =>
            p.barcode.trim().toLowerCase() === q.toLowerCase() ||
            p.sku.trim().toLowerCase() === q.toLowerCase(),
        ) ??
        (filteredProducts.length === 1 ? filteredProducts[0] : undefined) ??
        (await PosService.findProductByBarcode(q));

      if (matched) {
        const existingIdx = cart.findIndex((i) => i.productId === matched.id);
        if (existingIdx >= 0) {
          setSelectedCartIdx(existingIdx);
          setSearchQuery('');
          playPosBeep('duplicate', settings.soundEnabled);
          toast({
            type: 'info',
            title: 'Already added',
            message: `${matched.name} is already in the cart.`,
            duration: 1800,
          });
          return;
        }
        handleSelectProduct(matched);
        setSearchQuery('');
        return;
      }
      // Unknown barcode feedback: shake + error beep
      playPosBeep('error', settings.soundEnabled);
      setSearchShaking(true);
      setTimeout(() => setSearchShaking(false), 360);
      toast({
        type: 'error',
        title: 'Unknown Barcode / SKU',
        message: `No product matched "${q}"`,
        duration: 2200,
      });
    },
    [cart, products, filteredProducts, handleSelectProduct, settings.soundEnabled, toast],
  );

  const handleUpdateQty = useCallback(
    (idx: number, nextQty: number) => {
      if (nextQty <= 0) {
        const removed = cart[idx];
        if (!removed) return;
        setCart((prev) => prev.filter((_, i) => i !== idx));
        setUndoState({ item: removed, index: idx });
        setSelectedCartIdx(Math.max(0, Math.min(idx, cart.length - 2)));
        return;
      }
      const item = cart[idx];
      if (!item) return;
      const prod = products.find((p) => p.id === item.productId);
      if (prod && nextQty > prod.stock && nextQty > item.qty) {
        playPosBeep('error', settings.soundEnabled);
        toast({
          type: 'error',
          title: 'Stock Limit Reached',
          message: `Cannot exceed available stock (${prod.stock} ${prod.unit}) for ${prod.name}.`,
          duration: 2400,
        });
        return;
      }
      setSelectedCartIdx(idx);
      setCart((prev) => prev.map((c, i) => (i === idx ? { ...c, qty: nextQty } : c)));
    },
    [cart, products, settings.soundEnabled, toast],
  );

  const handleRemoveItem = useCallback(
    (idx: number) => {
      const removed = cart[idx];
      if (!removed) return;
      setCart((prev) => prev.filter((_, i) => i !== idx));
      setUndoState({ item: removed, index: idx });
      setSelectedCartIdx((prev) => Math.max(0, Math.min(prev, cart.length - 2)));
    },
    [cart],
  );

  const handleUndoRemove = () => {
    if (!undoState) return;
    setCart((prev) => {
      const copy = [...prev];
      copy.splice(Math.min(undoState.index, copy.length), 0, undoState.item);
      return copy;
    });
    setUndoState(null);
  };

  useEffect(() => {
    if (!lastAddedProductId) return;
    const timer = window.setTimeout(() => setLastAddedProductId(null), 1500);
    return () => window.clearTimeout(timer);
  }, [lastAddedProductId]);

  useEffect(() => {
    if (!undoState) return;
    const timer = window.setTimeout(() => setUndoState(null), 2000);
    return () => window.clearTimeout(timer);
  }, [undoState]);

  const resetCurrentBill = useCallback(() => {
    setCart([]);
    setSelectedCartIdx(0);
    setLastAddedProductId(null);
    setSelectedCustomerId('cust-walkin');
    setBillDiscountType('PERCENT');
    setBillDiscountValue(0);
    setUndoState(null);
    setMobileCartOpen(false);
  }, []);

  const holdCurrentBill = useCallback(() => {
    if (cart.length === 0) return;
    if (!activeBusiness?.id) {
      toast({ type: 'error', title: 'Business Unavailable', message: 'Select an active business before holding a bill.' });
      return;
    }
    const label = selectedCustomer.isWalkIn
      ? `Hold #${heldBills.length + 1}`
      : selectedCustomer.name.split(' ')[0];
    const held: PosHeldBill = {
      id: `hold-${Date.now()}`,
      label,
      createdAt: new Date().toISOString(),
      customerId: selectedCustomerId,
      items: cart,
      billDiscountType,
      billDiscountValue,
      total: totals.grandTotal,
    };
    const next = [...heldBills, held];
    setHeldBills(next);
    PosService.saveHeldBills(activeBusiness.id, next);
    resetCurrentBill();
    toast({ type: 'info', title: 'Bill Held', message: `${label} saved to held bills.` });
  }, [cart, selectedCustomer, heldBills, selectedCustomerId, billDiscountType, billDiscountValue, totals.grandTotal, activeBusiness, resetCurrentBill, toast]);

  const loadHeldBill = (hb: PosHeldBill) => {
    if (!activeBusiness?.id) {
      toast({ type: 'error', title: 'Business Unavailable', message: 'Select an active business before recalling a bill.' });
      return;
    }
    setCart(hb.items);
    setSelectedCustomerId(hb.customerId || 'cust-walkin');
    setBillDiscountType(hb.billDiscountType);
    setBillDiscountValue(hb.billDiscountValue);
    setSelectedCartIdx(0);
    const next = heldBills.filter((x) => x.id !== hb.id);
    setHeldBills(next);
    PosService.saveHeldBills(activeBusiness.id, next);
  };

  const handleRecallHeldBill = (hb: PosHeldBill) => {
    if (cart.length > 0) {
      setRecallConfirm(hb);
      return;
    }
    loadHeldBill(hb);
  };

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (quickAddCustomerOpen) setQuickAddCustomerOpen(false);
        else if (paymentOpen) setPaymentOpen(false);
        else if (receiptBill) setReceiptBill(null);
        else if (returnOpen) setReturnOpen(false);
        else if (closeShiftOpen) setCloseShiftOpen(false);
        else if (shortcutsOpen) setShortcutsOpen(false);
        else if (settingsOpen) setSettingsOpen(false);
        else if (scannerOpen) setScannerOpen(false);
        else if (stockConfirm) setStockConfirm(null);
        else if (recallConfirm) setRecallConfirm(null);
        else if (menuOpen) setMenuOpen(false);
        return;
      }

      if (!shift) return;

      if (e.ctrlKey && e.code === 'Space') {
        e.preventDefault();
        if (document.activeElement === searchInputRef.current) {
          searchInputRef.current?.blur();
          cartContainerRef.current?.focus();
        } else {
          searchInputRef.current?.focus();
          searchInputRef.current?.select();
        }
        return;
      }

      if (e.key === 'F2' && canScanBarcode) {
        e.preventDefault();
        setScannerOpen((prev) => !prev);
        return;
      }
      if (e.key === 'F4') {
        e.preventDefault();
        setQuickAddCustomerOpen(true);
        return;
      }
      if (e.key === 'F6') {
        e.preventDefault();
        billDiscountInputRef.current?.focus();
        billDiscountInputRef.current?.select();
        return;
      }
      if (e.key === 'F8') {
        e.preventDefault();
        holdCurrentBill();
        return;
      }
      if (e.key === 'F9') {
        e.preventDefault();
        if (cart.length > 0 && !anyModalOpen) {
          setPaymentOpen(true);
        }
        return;
      }

      const tag = (e.target as HTMLElement)?.tagName;
      const isTyping = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
      if (isTyping || anyModalOpen) return;

      if (e.key === '?') {
        e.preventDefault();
        setShortcutsOpen(true);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (cart.length > 0) setSelectedCartIdx((i) => Math.min(i + 1, cart.length - 1));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        if (cart.length > 0) setSelectedCartIdx((i) => Math.max(i - 1, 0));
      } else if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        if (cart[selectedCartIdx]) handleUpdateQty(selectedCartIdx, cart[selectedCartIdx].qty + 1);
      } else if (e.key === '-') {
        e.preventDefault();
        if (cart[selectedCartIdx]) handleUpdateQty(selectedCartIdx, cart[selectedCartIdx].qty - 1);
      } else if (e.key === 'Delete') {
        e.preventDefault();
        if (cart[selectedCartIdx]) handleRemoveItem(selectedCartIdx);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    shift,
    anyModalOpen,
    cart,
    selectedCartIdx,
    quickAddCustomerOpen,
    paymentOpen,
    receiptBill,
    returnOpen,
    closeShiftOpen,
    shortcutsOpen,
    settingsOpen,
    stockConfirm,
    recallConfirm,
    menuOpen,
    holdCurrentBill,
    handleUpdateQty,
    handleRemoveItem,
  ]);

  const handleConfirmPayment = async (
    payments: PosPaymentLine[],
    totalPaid: number,
    changeReturned: number,
    balanceDue: number,
  ) => {
    const activeCashierName =
      shift?.cashierName?.trim() ||
      [user?.firstName, user?.lastName]
        .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
        .join(' ')
        .trim() ||
      'Cashier';
    const res = await PosService.completeBill({
      shiftId: shift?.id,
      cashierName: activeCashierName,
      customer: selectedCustomer,
      items: cart,
      products,
      customers,
      subtotal: totals.subtotal,
      discountTotal: totals.discountTotal,
      taxTotal: totals.taxTotal,
      roundOff: totals.roundOff,
      billDiscountAmount: totals.billDiscountAmount,
      grandTotal: totals.grandTotal,
      payments,
      totalPaid,
      changeReturned,
      balanceDue,
    });
    setProducts(res.products);
    setCustomers(res.customers);
    setBills((prev) => [res.bill, ...prev]);
    return res.bill;
  };

  if (!canAccessPos) {
    return <div className="h-full flex items-center justify-center p-8"><div className="max-w-md rounded-xl border border-border bg-surface p-6 text-center shadow-card"><h1 className="text-base font-semibold text-text-primary">POS access required</h1><p className="mt-2 text-sm text-text-secondary">Your role does not have access to the POS terminal.</p></div></div>;
  }
  if (!shift && !canOpenShift) {
    return <div className="h-full flex items-center justify-center p-8"><div className="max-w-md rounded-xl border border-border bg-surface p-6 text-center shadow-card"><h1 className="text-base font-semibold text-text-primary">Open-shift permission required</h1><p className="mt-2 text-sm text-text-secondary">Your role can access POS, but cannot open a register shift.</p></div></div>;
  }

  return (
    <div className="h-[calc(100vh-5.25rem)] flex flex-col gap-2.5 overflow-hidden select-none">
      {/* TOP BAR */}
      <header className="shrink-0 px-3.5 py-2.5 rounded-xl border border-border/80 bg-surface shadow-subtle flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-accent/10 text-accent flex items-center justify-center shrink-0">
            <Store className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="text-sm font-bold text-text-primary tracking-tight truncate">
                {settings.storeName || activeBusiness?.tradeName || 'POS Terminal'}
              </h1>
              <Badge size="sm" variant={shift ? 'success' : 'danger'}>
                {shift ? 'Shift Open' : 'Shift Closed'}
              </Badge>
            </div>
            <div className="text-[11px] text-text-secondary flex items-center gap-2 flex-wrap mt-0.5">
              <span>
                Branch: <strong className="font-medium text-text-primary">{activeBusiness?.branchName || '—'}</strong>
              </span>
              <span className="text-border">•</span>
              <span>
                Cashier: <strong className="font-medium text-text-primary">{shift?.cashierName || '—'}</strong>
              </span>
              <span className="text-border">•</span>
              <span className="font-mono text-text-tertiary">
                {now.toLocaleDateString()} {now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <div
            className={`h-9 px-2.5 rounded-lg text-xs font-medium flex items-center gap-1.5 ${
              isOnline
                ? 'bg-success/10 text-success'
                : 'bg-danger/10 text-danger'
            }`}
          >
            {isOnline ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
            <span className="hidden sm:inline">{isOnline ? 'Online' : 'Offline'}</span>
          </div>

          <button
            type="button"
            onClick={() => setShortcutsOpen(true)}
            aria-label="Keyboard shortcuts"
            title="Keyboard shortcuts (?)"
            className="w-9 h-9 rounded-lg hover:bg-surface-secondary flex items-center justify-center text-text-secondary hover:text-text-primary transition-colors"
          >
            <HelpCircle className="w-4 h-4" />
          </button>

          <div className="relative">
            <button
              type="button"
              onClick={() => setMenuOpen((p) => !p)}
              className="h-9 px-3 rounded-lg bg-surface-secondary/70 hover:bg-surface-secondary text-xs font-semibold text-text-primary flex items-center gap-1.5 transition-colors"
            >
              <Menu className="w-4 h-4" />
              <span>Menu</span>
            </button>
            {menuOpen && (
              <div className="absolute right-0 top-full mt-1.5 w-56 z-40 rounded-xl border border-border bg-surface shadow-modal py-1 divide-y divide-border/50 text-xs">
                {canProcessReturns && <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    if (canProcessReturns) setReturnOpen(true);
                  }}
                  className="w-full min-h-[44px] px-3.5 text-left hover:bg-surface-secondary flex items-center gap-2.5 text-text-primary font-medium"
                >
                  <RotateCcw className="w-4 h-4 text-accent" />
                  <span>Sales Return / History</span>
                </button>}
                {canManageSettings && <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    if (canManageSettings) setSettingsOpen(true);
                  }}
                  className="w-full min-h-[44px] px-3.5 text-left hover:bg-surface-secondary flex items-center gap-2.5 text-text-primary font-medium"
                >
                  <SettingsIcon className="w-4 h-4 text-text-secondary" />
                  <span>POS Settings</span>
                </button>}
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    setShortcutsOpen(true);
                  }}
                  className="w-full min-h-[44px] px-3.5 text-left hover:bg-surface-secondary flex items-center gap-2.5 text-text-primary font-medium"
                >
                  <HelpCircle className="w-4 h-4 text-text-secondary" />
                  <span>Keyboard Shortcuts</span>
                </button>
                {canCloseShift && <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    setCloseShiftOpen(true);
                  }}
                  className="w-full min-h-[44px] px-3.5 text-left hover:bg-danger/10 flex items-center gap-2.5 text-danger font-semibold"
                >
                  <Lock className="w-4 h-4" />
                  <span>Close Shift</span>
                </button>}
              </div>
            )}
          </div>
        </div>
      </header>

      {/* MAIN BILLING SPLIT AREA */}
      <div
        ref={splitContainerRef}
        className="flex-1 min-h-0 flex flex-col md:flex-row overflow-hidden"
      >
        {/* LEFT / CENTER: PRODUCT AREA */}
        <section
          style={{ ['--pos-left-width' as string]: `${leftPanelPct}%` }}
          className="flex-1 md:flex-none md:w-[var(--pos-left-width)] flex flex-col gap-2.5 min-h-0 min-w-0 overflow-hidden"
        >
          <SearchBar
            inputRef={searchInputRef}
            value={searchQuery}
            onChange={setSearchQuery}
            onEnterSubmit={handleBarcodeEnter}
            onOpenCameraScanner={() => setScannerOpen((prev) => !prev)}
            canScan={canScanBarcode}
            shaking={searchShaking}
          />
          <CategoryChips
            categories={categories}
            selected={selectedCategory}
            onSelect={setSelectedCategory}
          />
          <ProductGrid
            products={filteredProducts}
            loading={loadingProducts}
            viewMode={viewMode}
            onViewModeChange={setViewMode}
            onSelectProduct={handleSelectProduct}
            onResetFilters={() => {
              setSearchQuery('');
              setSelectedCategory('All');
            }}
          />
        </section>

        {/* DRAGGABLE VERTICAL DIVIDER (Desktop & Tablet) */}
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize product and cart panels"
          aria-valuenow={Math.round(leftPanelPct)}
          tabIndex={0}
          onMouseDown={(e) => {
            e.preventDefault();
            startResizing(e.clientX);
          }}
          onTouchStart={(e) => {
            if (e.touches[0]) startResizing(e.touches[0].clientX);
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowLeft') {
              e.preventDefault();
              const next = clampSplitPct(leftPanelPct - 2);
              setLeftPanelPct(next);
              persistSplitPct(next);
            } else if (e.key === 'ArrowRight') {
              e.preventDefault();
              const next = clampSplitPct(leftPanelPct + 2);
              setLeftPanelPct(next);
              persistSplitPct(next);
            }
          }}
          className="hidden md:flex w-3 shrink-0 items-center justify-center cursor-col-resize group focus:outline-none"
          title="Drag to resize panels"
        >
          <div
            className={`w-1 h-14 rounded-full transition-colors ${
              isResizing
                ? 'bg-accent h-24'
                : 'bg-border group-hover:bg-accent group-focus:bg-accent'
            }`}
          />
        </div>

        {/* RIGHT: CART PANEL (Desktop & Tablet) */}
        <aside className="hidden md:flex flex-1 min-w-0 flex-col min-h-0 p-3 rounded-xl border border-border bg-surface shadow-card overflow-hidden">
          <div className="shrink-0 pb-2.5 mb-2 border-b border-border">
            <CustomerSelector
              customers={customers}
              selectedCustomerId={selectedCustomerId}
              onSelect={setSelectedCustomerId}
              onOpenQuickAdd={() => setQuickAddCustomerOpen(true)}
            canCreate={canCreateCustomers}
              searchInputRef={customerSearchRef}
            />
          </div>
          <Cart
            items={cart}
            selectedIndex={selectedCartIdx}
            lastAddedProductId={lastAddedProductId}
            onSelectIndex={setSelectedCartIdx}
            onUpdateQty={handleUpdateQty}
            onUpdateItemDiscount={(idx, type, value) =>
              setCart((prev) =>
                prev.map((c, i) => (i === idx ? { ...c, discountType: type, discountValue: value } : c)),
              )
            }
            onRemoveItem={handleRemoveItem}
            billDiscountType={billDiscountType}
            billDiscountValue={billDiscountValue}
            onBillDiscountChange={(type, val) => {
              setBillDiscountType(type);
              setBillDiscountValue(val);
            }}
            billDiscountInputRef={billDiscountInputRef}
            cartContainerRef={cartContainerRef}
            totals={totals}
            onHoldBill={holdCurrentBill}
            onClearBill={resetCurrentBill}
            onOpenPayment={() => setPaymentOpen(true)}
            canHold={canHoldBills}
            canCheckout={canCheckout}
          />
        </aside>
      </div>

      {/* BOTTOM STRIP: HELD BILLS (Desktop/Tablet) */}
      {canHoldBills && <footer className="hidden md:block shrink-0">
        <HeldBillsBar
          heldBills={heldBills}
          onRecall={handleRecallHeldBill}
          onDiscard={(id) => {
             if (!activeBusiness?.id) {
               toast({ type: 'error', title: 'Business Unavailable', message: 'Select an active business before discarding a held bill.' });
               return;
             }
            const next = heldBills.filter((x) => x.id !== id);
            setHeldBills(next);
             PosService.saveHeldBills(activeBusiness.id, next);
          }}
        />
      </footer>}

      {/* MOBILE STICKY BOTTOM BAR + SLIDE-UP CART */}
      <div className="md:hidden shrink-0">
        <button
          type="button"
          onClick={() => setMobileCartOpen(true)}
          className="w-full min-h-[52px] px-4 rounded-xl bg-accent text-white flex items-center justify-between shadow-card"
        >
          <div className="flex items-center gap-2 text-xs font-bold">
            <ShoppingBag className="w-4 h-4" />
            <span>{cart.reduce((s, i) => s + i.qty, 0)} items</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-lg font-extrabold font-mono">₹{totals.grandTotal}</span>
            <ChevronUp className="w-4 h-4" />
          </div>
        </button>

        {mobileCartOpen && (
          <div className="fixed inset-0 z-[var(--z-modal)] bg-black/50 flex flex-col justify-end overscroll-contain">
            <div className="h-[85vh] bg-surface rounded-t-2xl p-4 flex flex-col gap-3 shadow-2xl">
              <div className="flex items-center justify-between border-b border-border pb-2">
                <span className="text-sm font-bold text-text-primary">Current Bill</span>
                <button
                  type="button"
                  onClick={() => setMobileCartOpen(false)}
                  className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-text-secondary"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <CustomerSelector
                customers={customers}
                selectedCustomerId={selectedCustomerId}
                onSelect={setSelectedCustomerId}
                onOpenQuickAdd={() => setQuickAddCustomerOpen(true)}
                canCreate={canCreateCustomers}
              />
              <Cart
                items={cart}
                selectedIndex={selectedCartIdx}
                lastAddedProductId={lastAddedProductId}
                onSelectIndex={setSelectedCartIdx}
                onUpdateQty={handleUpdateQty}
                onUpdateItemDiscount={(idx, type, value) =>
                  setCart((prev) =>
                    prev.map((c, i) => (i === idx ? { ...c, discountType: type, discountValue: value } : c)),
                  )
                }
                onRemoveItem={handleRemoveItem}
                billDiscountType={billDiscountType}
                billDiscountValue={billDiscountValue}
                onBillDiscountChange={(type, val) => {
                  setBillDiscountType(type);
                  setBillDiscountValue(val);
                }}
                billDiscountInputRef={billDiscountInputRef}
                totals={totals}
                onHoldBill={holdCurrentBill}
                onClearBill={resetCurrentBill}
                onOpenPayment={() => {
                  setMobileCartOpen(false);
                  setPaymentOpen(true);
                }}
                canHold={canHoldBills}
                canCheckout={canCheckout}
              />
            </div>
          </div>
        )}
      </div>

      {/* UNDO REMOVE TOAST */}
      {undoState && (
        <div className="fixed bottom-16 right-6 z-50 flex items-center gap-3 px-4 py-3 rounded-xl border border-border bg-surface shadow-2xl text-xs">
          <span className="text-text-primary">
            Removed <strong>{undoState.item.name}</strong>
          </span>
          <button
            type="button"
            onClick={handleUndoRemove}
            className="min-h-[36px] px-3 rounded-lg bg-accent text-white font-bold"
          >
            Undo
          </button>
          <button
            type="button"
            onClick={() => setUndoState(null)}
            className="text-text-tertiary hover:text-text-primary p-1"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* OUT OF STOCK / LOW STOCK CONFIRMATION */}
      <Modal
        isOpen={Boolean(stockConfirm)}
        onClose={() => setStockConfirm(null)}
        title="Insufficient Stock Warning"
        maxWidth="sm"
      >
        {stockConfirm && (
          <div className="space-y-4">
            <div className="p-3 rounded-xl bg-warning/10 border border-warning/40 text-xs text-warning flex items-start gap-2.5">
              <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
              <div>
                <strong>{stockConfirm.product.name}</strong>{' '}
                {stockConfirm.product.stock <= 0
                  ? 'is currently out of stock (0 available).'
                  : `only has ${stockConfirm.product.stock} in stock (requested ${stockConfirm.nextQty}).`}
              </div>
            </div>
            <p className="text-xs text-text-secondary">
              Do you still want to add this item to the current bill?
            </p>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setStockConfirm(null)} className="min-h-[44px]">
                Cancel
              </Button>
              <Button
                type="button"
                variant="primary"
                onClick={() => {
                  commitAddToCart(stockConfirm.product);
                  setStockConfirm(null);
                }}
                className="min-h-[44px]"
              >
                Proceed Anyway
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* RECALL HELD BILL CONFIRMATION */}
      <Modal
        isOpen={Boolean(recallConfirm)}
        onClose={() => setRecallConfirm(null)}
        title="Current Cart Has Items"
        maxWidth="sm"
      >
        {recallConfirm && (
          <div className="space-y-4 text-xs">
            <p className="text-text-secondary">
              Hold the current bill before recalling <strong>{recallConfirm.label}</strong>?
            </p>
            <div className="flex flex-wrap justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setRecallConfirm(null)} className="min-h-[44px]">
                Cancel
              </Button>
              <Button
                type="button"
                variant="secondary"
                onClick={() => {
                  const target = recallConfirm;
                  setRecallConfirm(null);
                  loadHeldBill(target);
                }}
                className="min-h-[44px]"
              >
                Discard Current & Recall
              </Button>
              <Button
                type="button"
                variant="primary"
                onClick={() => {
                  const target = recallConfirm;
                  setRecallConfirm(null);
                  holdCurrentBill();
                  loadHeldBill(target);
                }}
                className="min-h-[44px]"
              >
                Hold Current & Recall
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* MODALS */}
      <ShiftOpenModal
        isOpen={!shift}
        storeName={settings.storeName}
        defaultCashierName={user?.firstName ? `${user.firstName} ${user.lastName || ''}`.trim() : 'Aarav'}
        onOpenShift={(name, openingCash) => {
          const opened = PosService.openShift(name, openingCash);
          setShift(opened);
          setBills([]);
          setHeldBills([]);
          if (activeBusiness?.id) {
            PosService.saveHeldBills(activeBusiness.id, []);
          }
          setReceiptBill(null);
          resetCurrentBill();
          if (canSalesHistory) {
            void PosService.getBills(opened.id)
              .then((shiftBills) => setBills(shiftBills))
              .catch(() => setBills([]));
          }
          toast({ type: 'success', title: 'Shift Opened', message: `Welcome ${opened.cashierName}!` });
        }}
      />

      <QuickAddCustomerModal
        isOpen={quickAddCustomerOpen}
        onClose={() => setQuickAddCustomerOpen(false)}
        onCreate={async (data) => {
          const created = await PosService.createCustomer(data);
          setCustomers((prev) => [...prev, created]);
          setSelectedCustomerId(created.id);
          toast({ type: 'success', title: 'Customer Added', message: created.name });
        }}
      />

      <PaymentModal
        isOpen={paymentOpen}
        onClose={() => setPaymentOpen(false)}
        grandTotal={totals.grandTotal}
        customer={selectedCustomer}
        onConfirmPayment={handleConfirmPayment}
          onPrintReceipt={(bill) => { if (canPrintReceipt) setReceiptBill(bill); }}
        onNewBill={() => {
          setPaymentOpen(false);
          resetCurrentBill();
        }}
      />

      <ReceiptPreview
        isOpen={Boolean(receiptBill)}
        onClose={() => setReceiptBill(null)}
        bill={receiptBill}
        settings={settings}
      />

      <ReturnScreen
        isOpen={returnOpen}
        onClose={() => setReturnOpen(false)}
        bills={bills}
        onProcessReturn={async (payload) => {
          const res = await PosService.processReturn({
            ...payload,
            products,
            shiftId: shift?.id,
            cashierName: shift?.cashierName || 'Cashier',
          });
          setProducts(res.products);
          setBills(res.bills);
          toast({ type: 'success', title: 'Refund Processed', message: res.refundBill.billNumber });
          return res.refundBill;
        }}
        onPrintRefundReceipt={(refundBill) => { if (canPrintReceipt) setReceiptBill(refundBill); }}
      />

      <ShiftCloseScreen
        isOpen={closeShiftOpen}
        onClose={() => setCloseShiftOpen(false)}
        shift={shift}
        bills={bills}
        settings={settings}
        onConfirmCloseShift={(countedCash) => {
          PosService.closeShift(countedCash);
          setShift(null);
          setBills([]);
          setHeldBills([]);
          if (activeBusiness?.id) {
            PosService.saveHeldBills(activeBusiness.id, []);
          }
          setReceiptBill(null);
          setReturnOpen(false);
          setPaymentOpen(false);
          setCloseShiftOpen(false);
          resetCurrentBill();
          toast({ type: 'info', title: 'Shift Closed', message: 'End-of-day shift closed.' });
        }}
      />

      <ShortcutsHelp isOpen={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />

      <BarcodeScannerModal
        isOpen={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onDetected={handleBarcodeEnter}
        onError={(message) =>
          toast({ type: 'error', title: 'Camera Unavailable', message })
        }
      />

      <SettingsModal
        isOpen={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        settings={settings}
        onSave={(next) => {
          setSettings(PosService.saveSettings(next));
          toast({ type: 'success', title: 'Settings Saved', message: 'POS preferences updated.' });
        }}
      />
    </div>
  );
}
