import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  INITIAL_BRANCHES,
  INITIAL_DISTRIBUTORS,
  INITIAL_KHATA,
  INITIAL_NOTIFICATIONS,
  INITIAL_PRODUCTS,
  INITIAL_PURCHASES,
  INITIAL_SALES,
} from '@/services/mockServices';
import {
  clearAllHaalkhataStorage,
  readStorage,
  writeStorage,
  type AppNotification,
  type Branch,
  type CreditCustomer,
  type Distributor,
  type Language,
  type NotificationPrefs,
  type OwnerAccount,
  type Product,
  type PurchaseRecord,
  type SaleTransaction,
  type ThemePreference,
  type ToastItem,
} from '@/lib/core';

interface AppContextValue {
  owner: OwnerAccount | null;
  isAuthenticated: boolean;
  branches: Branch[];
  activeBranchId: string;
  activeBranch: Branch | undefined;
  products: Product[];
  sales: SaleTransaction[];
  purchases: PurchaseRecord[];
  khata: CreditCustomer[];
  distributors: Distributor[];
  notifications: AppNotification[];
  notificationPrefs: NotificationPrefs;
  theme: ThemePreference;
  resolvedTheme: 'light' | 'dark';
  language: Language;
  toasts: ToastItem[];
  railPinned: boolean;
  setRailPinned: (pinned: boolean) => void;
  setTheme: (t: ThemePreference) => void;
  setLanguage: (l: Language) => void;
  setActiveBranchId: (id: string) => void;
  setOwnerSession: (account: OwnerAccount, initialBranches?: Branch[]) => void;
  updateOwnerProgress: (patch: Partial<OwnerAccount>) => void;
  logout: () => void;
  addBranch: (branch: Branch) => void;
  updateBranch: (branch: Branch) => void;
  removeBranch: (branchId: string) => void;
  saveBranches: (nextBranches: Branch[]) => void;
  addProduct: (product: Product) => void;
  addMultipleProducts: (newProducts: Product[]) => void;
  updateProduct: (product: Product) => void;
  deleteProduct: (productId: string) => void;
  recordSale: (tx: SaleTransaction, updatedProducts: Product[]) => void;
  addPurchase: (po: PurchaseRecord) => void;
  addKhataCustomer: (c: CreditCustomer) => void;
  updateKhataBalance: (id: string, delta: number) => void;
  markKhataReminded: (id: string) => void;
  markNotificationRead: (id: string) => void;
  removeNotification: (id: string) => void;
  restoreNotifications: (snapshot: AppNotification[]) => void;
  setNotificationPrefs: (prefs: NotificationPrefs) => void;
  pushToast: (toast: Omit<ToastItem, 'id'>) => string;
  dismissToast: (id: string) => void;
  resetDemoData: () => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [owner, setOwner] = useState<OwnerAccount | null>(() =>
    readStorage<OwnerAccount | null>('owner', null)
  );
  const [branches, setBranches] = useState<Branch[]>(() =>
    readStorage<Branch[]>('branches', INITIAL_BRANCHES)
  );
  const [activeBranchId, setActiveBranchIdState] = useState<string>(() =>
    readStorage<string>('active_branch_id', INITIAL_BRANCHES[0].id)
  );
  const [products, setProducts] = useState<Product[]>(() =>
    readStorage<Product[]>('products', INITIAL_PRODUCTS)
  );
  const [sales, setSales] = useState<SaleTransaction[]>(() =>
    readStorage<SaleTransaction[]>('sales', INITIAL_SALES)
  );
  const [purchases, setPurchases] = useState<PurchaseRecord[]>(() =>
    readStorage<PurchaseRecord[]>('purchases', INITIAL_PURCHASES)
  );
  const [khata, setKhata] = useState<CreditCustomer[]>(() =>
    readStorage<CreditCustomer[]>('khata', INITIAL_KHATA)
  );
  const [distributors] = useState<Distributor[]>(INITIAL_DISTRIBUTORS);
  const [notifications, setNotifications] = useState<AppNotification[]>(() =>
    readStorage<AppNotification[]>('notifications', INITIAL_NOTIFICATIONS)
  );
  const [notificationPrefs, setNotificationPrefsState] = useState<NotificationPrefs>(() =>
    readStorage<NotificationPrefs>('notif_prefs', {
      lowStockAlerts: true,
      expiryAlerts: true,
      dailySummary: true,
    })
  );
  const [language, setLanguageState] = useState<Language>(() =>
    readStorage<Language>('language', 'bn')
  );
  const [theme, setThemeState] = useState<ThemePreference>(() => {
    try {
      const t = localStorage.getItem('haalkhata_theme') as ThemePreference | null;
      return t === 'light' || t === 'dark' || t === 'system' ? t : 'system';
    } catch {
      return 'system';
    }
  });
  const [systemDark, setSystemDark] = useState<boolean>(() =>
    typeof window !== 'undefined'
      ? window.matchMedia('(prefers-color-scheme: dark)').matches
      : false
  );
  const [railPinned, setRailPinnedState] = useState<boolean>(() =>
    readStorage<boolean>('rail_pinned', false)
  );
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handler = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);

  const resolvedTheme: 'light' | 'dark' =
    theme === 'system' ? (systemDark ? 'dark' : 'light') : theme;

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', resolvedTheme);
    document.documentElement.style.colorScheme = resolvedTheme;
  }, [resolvedTheme]);

  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  const setTheme = useCallback((next: ThemePreference) => {
    setThemeState(next);
    try {
      localStorage.setItem('haalkhata_theme', next);
    } catch {
      // Ignore
    }
  }, []);

  const setLanguage = useCallback((next: Language) => {
    setLanguageState(next);
    writeStorage('language', next);
  }, []);

  const setRailPinned = useCallback((pinned: boolean) => {
    setRailPinnedState(pinned);
    writeStorage('rail_pinned', pinned);
  }, []);

  const setActiveBranchId = useCallback((id: string) => {
    setActiveBranchIdState(id);
    writeStorage('active_branch_id', id);
  }, []);

  const setOwnerSession = useCallback(
    (account: OwnerAccount, initialBranches?: Branch[]) => {
      setOwner(account);
      writeStorage('owner', account);
      if (initialBranches && initialBranches.length > 0) {
        setBranches(initialBranches);
        writeStorage('branches', initialBranches);
        setActiveBranchIdState(initialBranches[0].id);
        writeStorage('active_branch_id', initialBranches[0].id);

        // Ensure new user sees initial products mapped cleanly if existing owner, or fresh if new owner
        if (account.journey === 'new_owner' && !account.onboardingCompleted) {
          setProducts([]);
          writeStorage('products', []);
          setSales([]);
          writeStorage('sales', []);
        } else {
          // Remap demo batch branchIds to first branch if newly registered existing owner
          const remapped = INITIAL_PRODUCTS.map((p) => ({
            ...p,
            batches: p.batches.map((b, idx) =>
              idx === 0 || b.branchId === 'branch-main-1'
                ? { ...b, branchId: initialBranches[0].id }
                : b
            ),
          }));
          setProducts(remapped);
          writeStorage('products', remapped);
        }
      }
    },
    []
  );

  const updateOwnerProgress = useCallback((patch: Partial<OwnerAccount>) => {
    setOwner((prev) => {
      if (!prev) return prev;
      const updated = { ...prev, ...patch };
      writeStorage('owner', updated);
      return updated;
    });
  }, []);

  const logout = useCallback(() => {
    setOwner(null);
    writeStorage('owner', null);
  }, []);

  const addBranch = useCallback((branch: Branch) => {
    setBranches((prev) => {
      const next = [...prev, branch];
      writeStorage('branches', next);
      return next;
    });
  }, []);

  const updateBranch = useCallback((branch: Branch) => {
    setBranches((prev) => {
      const next = prev.map((b) => (b.id === branch.id ? branch : b));
      writeStorage('branches', next);
      return next;
    });
  }, []);

  const removeBranch = useCallback(
    (branchId: string) => {
      setBranches((prev) => {
        const target = prev.find((b) => b.id === branchId);
        if (!target || target.isDefault) return prev;
        const next = prev.filter((b) => b.id !== branchId);
        writeStorage('branches', next);
        if (activeBranchId === branchId && next[0]) {
          setActiveBranchId(next[0].id);
        }
        return next;
      });
    },
    [activeBranchId, setActiveBranchId]
  );

  const saveBranches = useCallback(
    (nextBranches: Branch[]) => {
      setBranches(nextBranches);
      writeStorage('branches', nextBranches);
      if (!nextBranches.some((b) => b.id === activeBranchId) && nextBranches[0]) {
        setActiveBranchId(nextBranches[0].id);
      }
    },
    [activeBranchId, setActiveBranchId]
  );

  const addProduct = useCallback((product: Product) => {
    setProducts((prev) => {
      const next = [product, ...prev];
      writeStorage('products', next);
      return next;
    });
  }, []);

  const addMultipleProducts = useCallback((newProducts: Product[]) => {
    setProducts((prev) => {
      const existingNames = new Set(prev.map((p) => p.nameEn.toLowerCase()));
      const filtered = newProducts.filter((np) => !existingNames.has(np.nameEn.toLowerCase()));
      const next = [...filtered, ...prev];
      writeStorage('products', next);
      return next;
    });
  }, []);

  const updateProduct = useCallback((product: Product) => {
    setProducts((prev) => {
      const next = prev.map((p) => (p.id === product.id ? product : p));
      writeStorage('products', next);
      return next;
    });
  }, []);

  const deleteProduct = useCallback((productId: string) => {
    setProducts((prev) => {
      const next = prev.filter((p) => p.id !== productId);
      writeStorage('products', next);
      return next;
    });
  }, []);

  const recordSale = useCallback((tx: SaleTransaction, updatedProducts: Product[]) => {
    setProducts(updatedProducts);
    writeStorage('products', updatedProducts);
    setSales((prev) => {
      const next = [tx, ...prev];
      writeStorage('sales', next);
      return next;
    });
    if (tx.paymentMethod === 'credit_khata' && tx.customerName) {
      const itemsText = tx.items.map((i) => `${i.productNameBn} (${i.quantity})`).join(', ');
      setKhata((prev) => {
        const idx = prev.findIndex(
          (c) => c.name.toLowerCase() === tx.customerName!.toLowerCase()
        );
        let next: CreditCustomer[];
        if (idx >= 0) {
          next = prev.map((c, i) =>
            i === idx
              ? {
                  ...c,
                  itemsSummary: c.itemsSummary ? `${c.itemsSummary}; ${itemsText}` : itemsText,
                  dueAmount: c.dueAmount + tx.total,
                  lastUpdated: tx.createdAt.slice(0, 10),
                }
              : c
          );
        } else {
          next = [
            {
              id: `kh-${Date.now()}`,
              name: tx.customerName!,
              phone: '01700000000',
              area: 'স্থানীয় ক্রেতা',
              itemsSummary: itemsText,
              dueAmount: tx.total,
              creditDate: tx.createdAt.slice(0, 10),
              lastUpdated: tx.createdAt.slice(0, 10),
              notes: `POS ${tx.invoiceNo}`,
            },
            ...prev,
          ];
        }
        writeStorage('khata', next);
        return next;
      });
    }
  }, []);

  const addPurchase = useCallback((po: PurchaseRecord) => {
    setPurchases((prev) => {
      const next = [po, ...prev];
      writeStorage('purchases', next);
      return next;
    });
  }, []);

  const addKhataCustomer = useCallback((c: CreditCustomer) => {
    setKhata((prev) => {
      const next = [c, ...prev];
      writeStorage('khata', next);
      return next;
    });
  }, []);

  const updateKhataBalance = useCallback((id: string, delta: number) => {
    setKhata((prev) => {
      const next = prev.map((c) =>
        c.id === id
          ? {
              ...c,
              dueAmount: Math.max(0, c.dueAmount + delta),
              lastUpdated: new Date().toISOString().slice(0, 10),
            }
          : c
      );
      writeStorage('khata', next);
      return next;
    });
  }, []);

  const markKhataReminded = useCallback((id: string) => {
    const today = new Date().toISOString().slice(0, 10);
    setKhata((prev) => {
      const next = prev.map((c) =>
        c.id === id ? { ...c, lastRemindedAt: today, lastUpdated: today } : c
      );
      writeStorage('khata', next);
      return next;
    });
  }, []);

  const markNotificationRead = useCallback((id: string) => {
    setNotifications((prev) => {
      const next = prev.map((n) => (n.id === id ? { ...n, read: true } : n));
      writeStorage('notifications', next);
      return next;
    });
  }, []);

  const removeNotification = useCallback((id: string) => {
    setNotifications((prev) => {
      const next = prev.filter((n) => n.id !== id);
      writeStorage('notifications', next);
      return next;
    });
  }, []);

  const restoreNotifications = useCallback((snapshot: AppNotification[]) => {
    setNotifications(snapshot);
    writeStorage('notifications', snapshot);
  }, []);

  const setNotificationPrefs = useCallback((prefs: NotificationPrefs) => {
    setNotificationPrefsState(prefs);
    writeStorage('notif_prefs', prefs);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const pushToast = useCallback(
    (toast: Omit<ToastItem, 'id'>) => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev.slice(-3), { ...toast, id }]);
      const duration = toast.durationMs ?? (toast.tone === 'error' ? 5000 : 3800);
      if (toast.tone !== 'loading' && duration > 0) {
        setTimeout(() => {
          dismissToast(id);
        }, duration);
      }
      return id;
    },
    [dismissToast]
  );

  const resetDemoData = useCallback(() => {
    clearAllHaalkhataStorage();
    setOwner(null);
    setBranches(INITIAL_BRANCHES);
    setActiveBranchIdState(INITIAL_BRANCHES[0].id);
    setProducts(INITIAL_PRODUCTS);
    setSales(INITIAL_SALES);
    setPurchases(INITIAL_PURCHASES);
    setKhata(INITIAL_KHATA);
    setNotifications(INITIAL_NOTIFICATIONS);
    setLanguageState('bn');
    setThemeState('system');
  }, []);

  const activeBranch = useMemo(
    () => branches.find((b) => b.id === activeBranchId) ?? branches[0],
    [branches, activeBranchId]
  );

  const value: AppContextValue = {
    owner,
    isAuthenticated: Boolean(owner),
    branches,
    activeBranchId: activeBranch?.id ?? INITIAL_BRANCHES[0].id,
    activeBranch,
    products,
    sales,
    purchases,
    khata,
    distributors,
    notifications,
    notificationPrefs,
    theme,
    resolvedTheme,
    language,
    toasts,
    railPinned,
    setRailPinned,
    setTheme,
    setLanguage,
    setActiveBranchId,
    setOwnerSession,
    updateOwnerProgress,
    logout,
    addBranch,
    updateBranch,
    removeBranch,
    saveBranches,
    addProduct,
    addMultipleProducts,
    updateProduct,
    deleteProduct,
    recordSale,
    addPurchase,
    addKhataCustomer,
    updateKhataBalance,
    markKhataReminded,
    markNotificationRead,
    removeNotification,
    restoreNotifications,
    setNotificationPrefs,
    pushToast,
    dismissToast,
    resetDemoData,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
};

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
