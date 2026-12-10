import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  addDays,
  buildSummaryText,
  formatDateLabel,
  formatLongDate,
  formatMoney,
  formatRangeLabel,
  getInventoryStats,
  getOutstandingSales,
  getSaleBalance,
  getSaleBalances,
  getSoldQuantities,
  isDateKey,
  isLegacyPaymentMethod,
  itemStockLevel,
  movementsForDay,
  normalizeAmount,
  parseAmount,
  PAYMENT_METHOD_EMOJI,
  PAYMENT_METHOD_LABELS,
  PAYMENT_METHODS,
  QUICK_CONCEPTS,
  saleItemsConcept,
  saleItemsLabel,
  saleLineTotal,
  saleLinesTotal,
  STORE_NAME,
  summarizeDay,
  summarizeRange,
  todayKey,
  weekRange,
  type DateRange,
  type InventoryItem,
  type Movement,
  type MovementStatus,
  type MovementType,
  type PaymentMethod,
  type SaleBalance,
  type SaleLine,
} from '@core';
import { useLedger } from './lib/useLedger';
import type { InventoryItemInput } from './db/repository';
import {
  daysSince,
  exportBackup,
  getLastBackupAt,
  importBackup,
  pickBackupFile,
} from './lib/backup';
import {
  formatBytes,
  isIOS,
  isSafari,
  isStandaloneMode,
  requestPersistentStorage,
  refreshStorageEstimate,
  type StorageStatus,
} from './lib/storageStatus';
import logoUrl from './assets/logo.webp';
import {
  IconAlert,
  IconArrowDown,
  IconArrowUp,
  IconBook,
  IconBox,
  IconChart,
  IconCheck,
  IconChevronLeft,
  IconChevronRight,
  IconClose,
  IconDownload,
  IconEdit,
  IconMinus,
  IconPlus,
  IconSearch,
  IconShare,
  IconShield,
  IconTrash,
  IconUpload,
  IconWallet,
} from './components/Icons';

type Tab = 'hoy' | 'inventario' | 'cuadre' | 'pendientes';

const METHOD_OPTIONS = PAYMENT_METHODS.map((m) => ({
  value: m,
  label: PAYMENT_METHOD_LABELS[m],
  emoji: PAYMENT_METHOD_EMOJI[m],
}));

const CONCEPT_OPTIONS = QUICK_CONCEPTS.filter((c) => c !== 'Otro');

function cn(...parts: Array<string | false | null | undefined>) {
  return parts.filter(Boolean).join(' ');
}

function initials(name: string | null): string {
  if (!name) return '?';
  return name.trim().split(/\s+/).slice(0, 2).map((p) => p.charAt(0).toUpperCase()).join('');
}

export default function App() {
  const ledger = useLedger();
  const { movements, payments, inventory, loading, error, refresh } = ledger;

  const [tab, setTab] = useState<Tab>('hoy');
  const [today, setToday] = useState(todayKey());

  // Storage / PWA status
  const [storage, setStorage] = useState<StorageStatus | null>(null);
  const [standalone, setStandalone] = useState(false);
  const [showInstallBanner, setShowInstallBanner] = useState(false);

  // Backup reminder
  const [lastBackupAt, setLastBackupAt] = useState<Date | null>(null);
  const [backupBusy, setBackupBusy] = useState<'export' | 'import' | null>(null);
  const [bannerDismissed, setBannerDismissed] = useState(false);

  // Movement modal
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Movement | null>(null);
  const [seedItems, setSeedItems] = useState<SaleLine[] | null>(null);

  // Inventory product modal
  const [productFormOpen, setProductFormOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<InventoryItem | null>(null);

  // Payment modal
  const [paymentTarget, setPaymentTarget] = useState<SaleBalance | null>(null);
  const [paymentMode, setPaymentMode] = useState<'abono' | 'settle'>('abono');

  // Toast
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    setStandalone(isStandaloneMode());
    setShowInstallBanner(!isStandaloneMode());
    void (async () => {
      const s = await requestPersistentStorage();
      setStorage(s);
      const lb = await getLastBackupAt();
      setLastBackupAt(lb);
    })();
  }, []);

  // Refresh "today" when app becomes visible again (important for PWA kept open)
  useEffect(() => {
    const onVis = () => {
      if (document.visibilityState === 'visible') {
        setToday(todayKey());
        void refreshStorageEstimate().then((est) =>
          setStorage((prev) => (prev ? { ...prev, ...est } : prev)),
        );
        void getLastBackupAt().then(setLastBackupAt);
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2600);
    return () => clearTimeout(t);
  }, [toast]);

  const showToast = (msg: string) => setToast(msg);

  const handleExport = useCallback(async () => {
    setBackupBusy('export');
    try {
      const r = await exportBackup();
      if (r.result === 'shared') {
        showToast('Respaldo listo para guardar/compartir.');
      } else if (r.result === 'downloaded') {
        showToast(`Copia descargada: ${r.filename}`);
      } else {
        showToast('Exportación cancelada.');
      }
      const lb = await getLastBackupAt();
      setLastBackupAt(lb);
    } catch (e) {
      alert(e instanceof Error ? e.message : 'No se pudo exportar el respaldo.');
    } finally {
      setBackupBusy(null);
    }
  }, []);

  const handleImport = useCallback(async () => {
    setBackupBusy('import');
    try {
      const picked = await pickBackupFile();
      if (!picked) return;
      const backupInventory = picked.payload.inventory;
      const inventoryText = backupInventory
        ? `${inventory.length} productos de inventario por ${backupInventory.length}`
        : 'el inventario actual se conserva';
      const ok = window.confirm(
        `Importar "${picked.name}" reemplazará TODOS los datos actuales (${movements.length} movimientos, ${payments.length} abonos, ${inventoryText}).\n\n¿Continuar?`,
      );
      if (!ok) return;
      await importBackup(picked.payload);
      await refresh();
      showToast('Respaldo importado correctamente.');
      const lb = await getLastBackupAt();
      // importing doesn't count as a backup export; keep last backup as-is
      setLastBackupAt(lb);
    } catch (e) {
      alert(e instanceof Error ? e.message : 'No se pudo importar el respaldo.');
    } finally {
      setBackupBusy(null);
    }
  }, [movements.length, payments.length, inventory.length, refresh]);

  const backupAgeDays = daysSince(lastBackupAt);
  const needsBackup =
    !bannerDismissed && (lastBackupAt === null || (backupAgeDays !== null && backupAgeDays >= 7));

  const daySummary = useMemo(() => summarizeDay(movements, payments, today), [movements, payments, today]);
  const dayMovements = useMemo(() => movementsForDay(movements, today), [movements, today]);
  const balanceById = useMemo(() => {
    const map = new Map<string, SaleBalance>();
    for (const b of getSaleBalances(movements, payments)) map.set(b.movement.id, b);
    return map;
  }, [movements, payments]);

  const openNew = () => { setEditing(null); setSeedItems(null); setFormOpen(true); };
  const openEdit = (m: Movement) => { setEditing(m); setSeedItems(null); setFormOpen(true); };
  const openSell = (item: InventoryItem) => {
    setEditing(null);
    setSeedItems([{ itemId: item.id, name: item.name, quantity: 1, unitPrice: item.price }]);
    setFormOpen(true);
  };
  const openNewProduct = () => { setEditingItem(null); setProductFormOpen(true); };
  const openEditProduct = (item: InventoryItem) => { setEditingItem(item); setProductFormOpen(true); };

  // When a movement is saved/deleted, also refresh storage estimate lightly
  const wrapMutation = async <T,>(fn: () => Promise<T>): Promise<T> => {
    const r = await fn();
    void refreshStorageEstimate().then((est) => setStorage((prev) => (prev ? { ...prev, ...est } : prev)));
    return r;
  };

  return (
    <div className="min-h-full bg-bg text-ink">
      <div className="mx-auto flex min-h-screen max-w-xl flex-col">
        {/* Top safe area + banners */}
        <div className="safe-top px-4">
          {/* Install banner (Safari non-standalone) */}
          {showInstallBanner && (
            <div className="mt-2 rounded-2xl border border-border bg-surface p-3 shadow-card fade-enter">
              <div className="flex items-start gap-3">
                <div className="mt-0.5 flex h-9 w-9 flex-none items-center justify-center rounded-full bg-accentsoft text-accent">
                  <IconShare size={18} />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-extrabold text-ink">Instálala en tu iPhone</p>
                  <p className="mt-0.5 text-[13px] leading-5 text-muted">
                    Para proteger tus datos y usarla a pantalla completa: en <span className="font-semibold text-ink">Safari</span> toca{' '}
                    <span className="font-semibold text-ink">Compartir</span>{' '}
                    <span className="inline-block align-middle text-accent">↑</span> y luego{' '}
                    <span className="font-semibold text-ink">“Agregar a inicio”</span>.
                  </p>
                  {isIOS() && isSafari() && (
                    <p className="mt-1 text-[12px] text-warning">
                      En pestaña normal, Safari puede borrar datos si no se usa por varios días.
                    </p>
                  )}
                </div>
                <button
                  onClick={() => setShowInstallBanner(false)}
                  className="flex h-9 w-9 flex-none items-center justify-center rounded-full border border-border bg-bg text-muted"
                  aria-label="Cerrar aviso de instalación"
                >
                  <IconClose size={18} />
                </button>
              </div>
            </div>
          )}

          {/* Backup reminder */}
          {needsBackup && (
            <div className="mt-2 rounded-2xl border border-[#F0D9A8] bg-warningsoft p-3 shadow-card fade-enter">
              <div className="flex items-start gap-3">
                <div className="mt-0.5 flex h-9 w-9 flex-none items-center justify-center rounded-full bg-white text-warning">
                  <IconAlert size={18} />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-extrabold text-ink">
                    {lastBackupAt === null ? 'Haz tu primera copia de seguridad' : `Llevas ${backupAgeDays} días sin respaldo`}
                  </p>
                  <p className="mt-0.5 text-[13px] leading-5 text-inksoft">
                    Guarda un <span className="font-semibold">.json</span> en Archivos/iCloud o WhatsApp. Así no pierdes la libreta aunque Safari limpie datos.
                  </p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <button
                      onClick={() => void handleExport()}
                      disabled={backupBusy !== null}
                      className="inline-flex min-h-[40px] items-center gap-2 rounded-full bg-ink px-4 text-sm font-bold text-white disabled:opacity-60"
                    >
                      <IconDownload size={16} /> Guardar copia (.json)
                    </button>
                    <button
                      onClick={() => setBannerDismissed(true)}
                      className="min-h-[40px] rounded-full px-3 text-sm font-semibold text-muted"
                    >
                      Ahora no
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Main content */}
        <main className="flex-1 px-4 pb-28 pt-3">
          {loading ? (
            <div className="flex flex-col items-center justify-center py-24 text-muted">
              <div className="h-10 w-10 animate-spin rounded-full border-4 border-border border-t-accent" />
              <p className="mt-4 text-sm font-semibold">Abriendo la libreta…</p>
            </div>
          ) : (
            <>
              {error && (
                <div className="mb-4 rounded-2xl border border-[#F2C9C6] bg-dangersoft p-3 text-sm text-danger">
                  <div className="flex items-center gap-2 font-semibold"><IconAlert size={16} /> {error}</div>
                  <button onClick={() => void refresh()} className="mt-2 font-bold underline">Reintentar</button>
                </div>
              )}

              {tab === 'hoy' && (
                <HoyTab
                  today={today}
                  summary={daySummary}
                  movements={dayMovements}
                  balanceById={balanceById}
                  onNew={openNew}
                  onEdit={openEdit}
                />
              )}
              {tab === 'inventario' && (
                <InventoryTab
                  inventory={inventory}
                  movements={movements}
                  onNew={openNewProduct}
                  onEdit={openEditProduct}
                  onSell={openSell}
                />
              )}
              {tab === 'cuadre' && (
                <CuadreTab
                  movements={movements}
                  payments={payments}
                  onExport={handleExport}
                  onImport={handleImport}
                  backupBusy={backupBusy}
                  lastBackupAt={lastBackupAt}
                  storage={storage}
                  standalone={standalone}
                />
              )}
              {tab === 'pendientes' && (
                <PendientesTab
                  movements={movements}
                  payments={payments}
                  onAbono={(sale) => { setPaymentTarget(sale); setPaymentMode('abono'); }}
                  onSettle={(sale) => { setPaymentTarget(sale); setPaymentMode('settle'); }}
                />
              )}
            </>
          )}
        </main>

        {/* Bottom tab bar */}
        <nav className="tabbar-safe fixed inset-x-0 bottom-0 z-30 border-t border-border bg-[#F4F8FC]/95 backdrop-blur">
          <div className="mx-auto grid max-w-xl grid-cols-4 gap-1 px-3 pt-2">
            <TabButton active={tab === 'hoy'} onClick={() => setTab('hoy')} icon={<IconBook size={22} />} label="Libreta" />
            <TabButton active={tab === 'inventario'} onClick={() => setTab('inventario')} icon={<IconBox size={22} />} label="Inventario" />
            <TabButton active={tab === 'cuadre'} onClick={() => setTab('cuadre')} icon={<IconChart size={22} />} label="Cuadre" />
            <TabButton active={tab === 'pendientes'} onClick={() => setTab('pendientes')} icon={<IconWallet size={22} />} label="Pendientes" />
          </div>
        </nav>
      </div>

      {/* Movement modal */}
      {formOpen && (
        <MovementModal
          initial={editing}
          inventory={inventory}
          seedItems={seedItems}
          onClose={() => setFormOpen(false)}
          onSave={async (input, id) => {
            await wrapMutation(async () => {
              if (id) await ledger.updateMovement(id, input);
              else await ledger.createMovement(input);
            });
            setFormOpen(false);
            showToast(id ? 'Movimiento actualizado.' : 'Movimiento anotado.');
          }}
          onDelete={editing ? async () => {
            if (!window.confirm('¿Eliminar esta anotación? Si es una venta con productos, las unidades vuelven al inventario.')) return;
            await wrapMutation(() => ledger.deleteMovement(editing.id));
            setFormOpen(false);
            showToast('Movimiento eliminado.');
          } : undefined}
        />
      )}

      {/* Inventory product modal */}
      {productFormOpen && (
        <ProductModal
          initial={editingItem}
          onClose={() => setProductFormOpen(false)}
          onSave={async (input, id) => {
            await wrapMutation(async () => {
              if (id) await ledger.updateInventoryItem(id, input);
              else await ledger.createInventoryItem(input);
            });
            setProductFormOpen(false);
            showToast(id ? 'Producto actualizado.' : 'Producto agregado al inventario.');
          }}
          onDelete={editingItem ? async () => {
            if (!window.confirm('¿Eliminar este producto del inventario? Las ventas ya anotadas conservan su historial.')) return;
            await wrapMutation(() => ledger.deleteInventoryItem(editingItem.id));
            setProductFormOpen(false);
            showToast('Producto eliminado del inventario.');
          } : undefined}
        />
      )}

      {/* Payment modal */}
      {paymentTarget && (
        <PaymentModal
          sale={paymentTarget}
          mode={paymentMode}
          onClose={() => setPaymentTarget(null)}
          onSubmit={async ({ amount, method }) => {
            await wrapMutation(async () => {
              if (paymentMode === 'settle') {
                await ledger.settleMovement(paymentTarget.movement.id, method);
              } else {
                await ledger.registerPayment(paymentTarget.movement.id, { amount, paymentMethod: method });
              }
            });
            setPaymentTarget(null);
            showToast(paymentMode === 'settle' ? 'Saldo cobrado completo.' : 'Abono registrado.');
          }}
        />
      )}

      {/* Toast */}
      {toast && (
        <div className="pointer-events-none fixed inset-x-0 bottom-24 z-50 flex justify-center px-4">
          <div className="rounded-full bg-ink px-4 py-2 text-sm font-semibold text-white shadow-float fade-enter">
            {toast}
          </div>
        </div>
      )}
    </div>
  );
}

function TabButton({
  active,
  onClick,
  icon,
  label,
}: {
  active: boolean;
  onClick: () => void;
  icon: import('react').ReactNode;
  label: string;
}) {
  return (
    <button
      onClick={onClick}
      className={cn(
        'flex min-h-[56px] flex-col items-center justify-center gap-1 rounded-2xl px-2 text-[11px] font-bold transition-colors',
        active ? 'text-accent' : 'text-muted',
      )}
      aria-current={active ? 'page' : undefined}
    >
      <span className={cn('rounded-full px-4 py-1', active && 'bg-accentsoft')}>{icon}</span>
      <span>{label}</span>
    </button>
  );
}

function BrandEyebrow({ children }: { children: string }) {
  return (
    <p className="flex items-center gap-2 text-[11px] font-extrabold uppercase tracking-[0.16em] text-accent">
      <img
        src={logoUrl}
        alt=""
        aria-hidden="true"
        className="h-6 w-6 flex-none rounded-[7px] object-cover shadow-[0_1px_3px_rgba(21,28,42,0.25)]"
      />
      <span className="min-w-0 truncate">{children}</span>
    </p>
  );
}

/* -------------------------------- Hoy / Libreta -------------------------------- */
function HoyTab({
  today,
  summary,
  movements,
  balanceById,
  onNew,
  onEdit,
}: {
  today: string;
  summary: ReturnType<typeof summarizeDay>;
  movements: Movement[];
  balanceById: Map<string, SaleBalance>;
  onNew: () => void;
  onEdit: (m: Movement) => void;
}) {
  return (
    <div className="space-y-4">
      <header className="flex items-start justify-between gap-3">
        <div>
          <BrandEyebrow>{STORE_NAME}</BrandEyebrow>
          <h1 className="mt-0.5 text-[32px] font-extrabold leading-none tracking-tight text-ink">Libreta</h1>
          <p className="mt-1 text-sm font-semibold capitalize text-muted">{formatLongDate(today)}</p>
        </div>
        <div className="mt-1 rounded-full border border-border bg-surface px-3 py-1.5 text-[11px] font-extrabold capitalize text-inksoft">
          {formatDateLabel(today)}
        </div>
      </header>

      <section className="rounded-[26px] bg-ink p-5 text-white shadow-float">
        <p className="text-[12px] font-extrabold uppercase tracking-[0.1em] text-white/65">Cobrado hoy</p>
        <p className="mt-1 text-[42px] font-extrabold leading-none tracking-tight">{formatMoney(summary.collected)}</p>
        <div className="mt-4 h-px bg-white/15" />
        <div className="mt-4 grid grid-cols-2 gap-4">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wide text-white/60">Balance del día</p>
            <p className={cn('mt-1 text-xl font-extrabold', summary.net >= 0 ? 'text-[#8FE3B0]' : 'text-[#FFB4AB]')}>
              {formatMoney(summary.net)}
            </p>
          </div>
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wide text-white/60">Fiado de hoy</p>
            <p className="mt-1 text-xl font-extrabold text-white">{formatMoney(summary.pending)}</p>
          </div>
        </div>
      </section>

      <button
        onClick={onNew}
        className="flex min-h-[56px] w-full items-center justify-center gap-3 rounded-2xl bg-accent px-4 text-base font-extrabold text-white shadow-card active:scale-[0.99]"
      >
        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-white/20">
          <IconPlus size={20} />
        </span>
        + Anotar Movimiento
      </button>

      <section>
        <div className="mb-2 flex items-end justify-between gap-3 px-1">
          <h2 className="text-base font-extrabold text-ink">Movimientos de hoy</h2>
          <span className="text-xs font-semibold text-muted">
            {movements.length} {movements.length === 1 ? 'anotación' : 'anotaciones'}
          </span>
        </div>

        {movements.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-borderstrong bg-surface p-6 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-bg text-muted">
              <IconBook size={24} />
            </div>
            <p className="mt-3 text-base font-extrabold text-ink">La libreta está limpia</p>
            <p className="mt-1 text-sm text-muted">Anota la primera venta o gasto del día con el botón de arriba.</p>
          </div>
        ) : (
          <div className="overflow-hidden rounded-2xl border border-border bg-surface shadow-card">
            {movements.map((m, idx) => {
              const bal = balanceById.get(m.id);
              return (
                <MovementRow
                  key={m.id}
                  movement={m}
                  balance={bal}
                  onClick={() => onEdit(m)}
                  showBorder={idx < movements.length - 1}
                />
              );
            })}
          </div>
        )}
        {movements.length > 0 && (
          <p className="mt-3 px-1 text-center text-xs text-faint">Toca una anotación para corregirla o eliminarla.</p>
        )}
      </section>
    </div>
  );
}

function MovementRow({
  movement,
  balance,
  onClick,
  showBorder,
}: {
  movement: Movement;
  balance?: SaleBalance;
  onClick: () => void;
  showBorder: boolean;
}) {
  const isSale = movement.type === 'sale';
  const pending = movement.status === 'pending';
  const remaining = balance?.remaining ?? 0;

  return (
    <button
      onClick={onClick}
      className={cn(
        'flex w-full items-center gap-3 px-4 py-3 text-left active:bg-bg',
        showBorder && 'border-b border-border',
      )}
    >
      <div className={cn('flex h-10 w-10 flex-none items-center justify-center rounded-full', isSale ? 'bg-successsoft text-success' : 'bg-dangersoft text-danger')}>
        {isSale ? <IconArrowUp size={18} /> : <IconArrowDown size={18} />}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-2">
          <p className="truncate text-[15px] font-bold text-ink">{movement.concept}</p>
          <p className={cn('flex-none text-[15px] font-extrabold', isSale ? 'text-success' : 'text-danger')}>
            {isSale ? '+' : '−'}{formatMoney(movement.amount)}
          </p>
        </div>
        {movement.items && movement.items.length > 0 && (
          <p className="mt-0.5 truncate text-xs font-medium text-inksoft">{saleItemsLabel(movement.items)}</p>
        )}
        <div className="mt-0.5 flex flex-wrap items-center gap-2">
          <span className="text-xs text-muted">
            {PAYMENT_METHOD_EMOJI[movement.paymentMethod]} {PAYMENT_METHOD_LABELS[movement.paymentMethod]}
          </span>
          {pending && <StatusPill status="pending" />}
        </div>
        {pending && movement.customerName && (
          <p className="mt-0.5 truncate text-xs font-medium text-warning">
            {movement.customerName}
            {remaining > 0 && remaining < movement.amount ? ` · debe ${formatMoney(remaining)}` : ''}
          </p>
        )}
      </div>
      <IconChevronRight size={16} className="flex-none text-faint" />
    </button>
  );
}

function StatusPill({ status }: { status: MovementStatus }) {
  const pending = status === 'pending';
  return (
    <span className={cn('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold', pending ? 'bg-warningsoft text-warning' : 'bg-successsoft text-success')}>
      <span className={cn('h-1.5 w-1.5 rounded-full', pending ? 'bg-warning' : 'bg-success')} />
      {pending ? 'Pendiente' : 'Pagado'}
    </span>
  );
}

/* -------------------------------- Inventario -------------------------------- */
type InventoryFilter = 'all' | 'low' | 'out';

function InventoryTab({
  inventory,
  movements,
  onNew,
  onEdit,
  onSell,
}: {
  inventory: InventoryItem[];
  movements: Movement[];
  onNew: () => void;
  onEdit: (item: InventoryItem) => void;
  onSell: (item: InventoryItem) => void;
}) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<InventoryFilter>('all');

  const stats = useMemo(() => getInventoryStats(inventory), [inventory]);
  const sold = useMemo(() => getSoldQuantities(movements), [movements]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return inventory.filter((item) => {
      const level = itemStockLevel(item);
      if (filter === 'low' && level === 'ok') return false;
      if (filter === 'out' && level !== 'out') return false;
      if (!q) return true;
      return [item.name, item.category ?? '', item.variant ?? ''].some((value) =>
        value.toLowerCase().includes(q),
      );
    });
  }, [inventory, query, filter]);

  return (
    <div className="space-y-4">
      <header className="flex items-start justify-between gap-3">
        <div>
          <BrandEyebrow>Tu tienda</BrandEyebrow>
          <h1 className="mt-0.5 text-[32px] font-extrabold leading-none tracking-tight text-ink">Inventario</h1>
          <p className="mt-1 text-sm text-muted">Lo que tienes, lo que queda y lo que vendes.</p>
        </div>
        <button
          onClick={onNew}
          className="mt-1 inline-flex min-h-[44px] flex-none items-center gap-2 rounded-full bg-accent px-4 text-sm font-extrabold text-white shadow-card active:scale-[0.98]"
        >
          <IconPlus size={18} /> Agregar
        </button>
      </header>

      <section className="rounded-[26px] bg-ink p-5 text-white shadow-float">
        <p className="text-[12px] font-extrabold uppercase tracking-[0.1em] text-white/65">Valor de venta del inventario</p>
        <p className="mt-1 text-[38px] font-extrabold leading-none tracking-tight">{formatMoney(stats.saleValue)}</p>
        <div className="mt-4 h-px bg-white/15" />
        <div className="mt-4 grid grid-cols-3 gap-3">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-wide text-white/60">Productos</p>
            <p className="mt-1 text-lg font-extrabold">{stats.itemCount}</p>
          </div>
          <div>
            <p className="text-[10px] font-bold uppercase tracking-wide text-white/60">Unidades</p>
            <p className="mt-1 text-lg font-extrabold">{stats.unitCount}</p>
          </div>
          <div>
            <p className="text-[10px] font-bold uppercase tracking-wide text-white/60">Al costo</p>
            <p className="mt-1 text-lg font-extrabold">{formatMoney(stats.costValue)}</p>
          </div>
        </div>
      </section>

      {stats.lowStockCount > 0 && (
        <button
          onClick={() => setFilter('low')}
          className="flex w-full items-center gap-3 rounded-2xl border border-[#F0D9A8] bg-warningsoft p-3 text-left shadow-card active:scale-[0.99]"
        >
          <span className="flex h-10 w-10 flex-none items-center justify-center rounded-full bg-white text-warning">
            <IconAlert size={18} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-extrabold text-ink">
              {stats.lowStockCount} {stats.lowStockCount === 1 ? 'producto' : 'productos'} por agotarse
            </p>
            <p className="text-xs text-inksoft">
              {stats.outOfStockCount > 0
                ? `${stats.outOfStockCount} agotado${stats.outOfStockCount === 1 ? '' : 's'} · toca para revisarlos`
                : 'Revisa qué te queda y repón a tiempo.'}
            </p>
          </div>
          <IconChevronRight size={16} className="flex-none text-warning" />
        </button>
      )}

      <div className="flex min-h-[50px] items-center gap-2 rounded-2xl border border-border bg-surface px-3 shadow-card">
        <IconSearch size={18} className="flex-none text-faint" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Buscar producto, categoría o talla…"
          className="min-h-[48px] w-full bg-transparent text-[16px] text-ink placeholder:text-faint outline-none"
          aria-label="Buscar en el inventario"
        />
        {query && (
          <button onClick={() => setQuery('')} className="flex h-9 w-9 items-center justify-center rounded-full text-faint" aria-label="Limpiar búsqueda">
            <IconClose size={18} />
          </button>
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        <Chip active={filter === 'all'} onClick={() => setFilter('all')}>Todos ({inventory.length})</Chip>
        <Chip active={filter === 'low'} onClick={() => setFilter('low')}>Bajo stock ({stats.lowStockCount})</Chip>
        <Chip active={filter === 'out'} onClick={() => setFilter('out')}>Agotados ({stats.outOfStockCount})</Chip>
      </div>

      {inventory.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-borderstrong bg-surface p-8 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-accentsoft text-accent">
            <IconBox size={24} />
          </div>
          <p className="mt-3 text-base font-extrabold text-ink">Tu inventario está vacío</p>
          <p className="mt-1 text-sm text-muted">Agrega los productos que tienes y controla lo que te queda.</p>
          <button
            onClick={onNew}
            className="mt-4 inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-accent px-5 text-sm font-extrabold text-white"
          >
            <IconPlus size={18} /> Agregar primer producto
          </button>
        </div>
      ) : visible.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-borderstrong bg-surface p-8 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-bg text-muted">
            <IconSearch size={24} />
          </div>
          <p className="mt-3 text-base font-extrabold text-ink">Sin resultados</p>
          <p className="mt-1 text-sm text-muted">Prueba con otro nombre o cambia el filtro.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {visible.map((item) => (
            <InventoryCard
              key={item.id}
              item={item}
              soldCount={sold[item.id] ?? 0}
              onSell={() => onSell(item)}
              onEdit={() => onEdit(item)}
            />
          ))}
        </div>
      )}

      {inventory.length > 0 && (
        <p className="px-1 text-center text-xs text-faint">
          Al vender, las unidades se descuentan solas del inventario.
        </p>
      )}
    </div>
  );
}

function InventoryCard({
  item,
  soldCount,
  onSell,
  onEdit,
}: {
  item: InventoryItem;
  soldCount: number;
  onSell: () => void;
  onEdit: () => void;
}) {
  const level = itemStockLevel(item);
  const stockTone =
    level === 'out'
      ? 'bg-dangersoft text-danger'
      : level === 'low'
        ? 'bg-warningsoft text-warning'
        : 'bg-successsoft text-success';
  const stockLabel =
    level === 'out' ? 'Agotado' : level === 'low' ? `Quedan ${item.stock}` : `${item.stock} disponibles`;
  const margin = normalizeAmount(item.price - item.cost);
  const meta = [item.category, item.variant].filter(Boolean).join(' · ');

  return (
    <article className="rounded-2xl border border-border bg-surface p-4 shadow-card">
      <div className="flex items-start gap-3">
        <div className="flex h-12 w-12 flex-none items-center justify-center rounded-2xl bg-[#E3EDF7] text-ink">
          <IconBox size={22} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate text-[16px] font-extrabold text-ink">{item.name}</p>
              <p className="truncate text-xs text-muted">{meta || 'Sin categoría'}</p>
            </div>
            <span className={cn('flex-none rounded-full px-2.5 py-1 text-[11px] font-extrabold', stockTone)}>
              {stockLabel}
            </span>
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
            <span className="text-[15px] font-extrabold text-ink">{formatMoney(item.price)}</span>
            {item.cost > 0 && <span>Costo {formatMoney(item.cost)}</span>}
            {soldCount > 0 && <span className="font-semibold text-success">Vendidos: {soldCount}</span>}
          </div>
          {item.cost > 0 && margin > 0 && (
            <p className="mt-1 text-[11px] text-faint">Ganancia por unidad: {formatMoney(margin)}</p>
          )}
        </div>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2">
        <button
          onClick={onSell}
          disabled={level === 'out'}
          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-ink px-3 text-sm font-bold text-white active:scale-[0.99] disabled:opacity-50"
        >
          <IconPlus size={16} /> {level === 'out' ? 'Sin stock' : 'Vender'}
        </button>
        <button
          onClick={onEdit}
          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-borderstrong bg-bg px-3 text-sm font-bold text-ink active:scale-[0.99]"
        >
          <IconEdit size={16} /> Editar
        </button>
      </div>

      {level !== 'ok' && (
        <p className="mt-2 text-[11px] font-semibold text-warning">
          Alerta de stock: {item.minStock} unidad{item.minStock === 1 ? '' : 'es'}.
        </p>
      )}
    </article>
  );
}

/* -------------------------------- Cuadre Semanal -------------------------------- */
function CuadreTab({
  movements,
  payments,
  onExport,
  onImport,
  backupBusy,
  lastBackupAt,
  storage,
  standalone,
}: {
  movements: Movement[];
  payments: import('@core').Payment[];
  onExport: () => Promise<void>;
  onImport: () => Promise<void>;
  backupBusy: 'export' | 'import' | null;
  lastBackupAt: Date | null;
  storage: StorageStatus | null;
  standalone: boolean;
}) {
  const [anchor, setAnchor] = useState(todayKey());
  const [mode, setMode] = useState<'week' | 'custom'>('week');
  const currentWeek = weekRange(todayKey());
  const [customStart, setCustomStart] = useState(currentWeek.start);
  const [customEnd, setCustomEnd] = useState(currentWeek.end);
  const [appliedRange, setAppliedRange] = useState<DateRange>(currentWeek);
  const [rangeError, setRangeError] = useState<string | null>(null);
  const [copyMsg, setCopyMsg] = useState<string | null>(null);

  const range = mode === 'week' ? weekRange(anchor) : appliedRange;
  const summary = useMemo(() => summarizeRange(movements, payments, range), [movements, payments, range]);
  const isCurrentWeek = mode === 'week' && range.start === currentWeek.start && range.end === currentWeek.end;

  const shiftWeek = (weeks: number) => setAnchor((c) => addDays(c, weeks * 7));

  const applyCustom = () => {
    if (!isDateKey(customStart) || !isDateKey(customEnd)) {
      setRangeError('Usa el formato AAAA-MM-DD. Ejemplo: 2026-12-01.');
      return;
    }
    if (customStart > customEnd) {
      setRangeError('La fecha "desde" no puede ser posterior a "hasta".');
      return;
    }
    setRangeError(null);
    setAppliedRange({ start: customStart, end: customEnd });
    setMode('custom');
  };

  const shareSummary = async () => {
    const text = buildSummaryText(summary);
    const nav = navigator as Navigator & { share?: (d: ShareData) => Promise<void> };
    if (typeof nav.share === 'function') {
      try {
        await nav.share({ title: 'Cuadre ToñoStore (COP)', text });
        return;
      } catch (e) {
        if (e instanceof DOMException && e.name === 'AbortError') return;
        // fallback to copy
      }
    }
    try {
      await navigator.clipboard.writeText(text);
      setCopyMsg('Resumen copiado. Pégalo en WhatsApp.');
      setTimeout(() => setCopyMsg(null), 2500);
    } catch {
      // last resort
      window.prompt('Copia el resumen:', text);
    }
  };

  return (
    <div className="space-y-4">
      <header>
        <BrandEyebrow>Cierre semanal · COP</BrandEyebrow>
        <h1 className="mt-0.5 text-[32px] font-extrabold leading-none tracking-tight text-ink">Cuadre</h1>
        <p className="mt-1 text-sm text-muted">Ventas, gastos y abonos en pesos colombianos, sin calculadora.</p>
      </header>

      {/* Range selector */}
      <section className="rounded-2xl border border-border bg-surface p-4 shadow-card">
        <div className="flex gap-1 rounded-full bg-[#E3EDF7] p-1">
          <button
            onClick={() => setMode('week')}
            className={cn('min-h-[40px] flex-1 rounded-full text-sm font-bold', mode === 'week' ? 'bg-ink text-white' : 'text-muted')}
          >
            Semana
          </button>
          <button
            onClick={() => { setCustomStart(range.start); setCustomEnd(range.end); setRangeError(null); setMode('custom'); }}
            className={cn('min-h-[40px] flex-1 rounded-full text-sm font-bold', mode === 'custom' ? 'bg-ink text-white' : 'text-muted')}
          >
            Rango
          </button>
        </div>

        {mode === 'week' ? (
          <div className="mt-4 flex items-center gap-2">
            <button onClick={() => shiftWeek(-1)} className="flex h-11 w-11 items-center justify-center rounded-full border border-border bg-bg text-ink active:scale-95" aria-label="Semana anterior">
              <IconChevronLeft size={20} />
            </button>
            <div className="min-w-0 flex-1 text-center">
              <p className="text-sm font-extrabold text-ink">{formatRangeLabel(range.start, range.end)}</p>
              <p className="text-xs text-muted">{isCurrentWeek ? 'Semana actual' : 'Semana seleccionada'}</p>
            </div>
            <button onClick={() => shiftWeek(1)} className="flex h-11 w-11 items-center justify-center rounded-full border border-border bg-bg text-ink active:scale-95" aria-label="Semana siguiente">
              <IconChevronRight size={20} />
            </button>
          </div>
        ) : (
          <div className="mt-4 space-y-3">
            <p className="text-center text-sm font-extrabold text-ink">{formatRangeLabel(appliedRange.start, appliedRange.end)}</p>
            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="mb-1 block text-[11px] font-extrabold uppercase tracking-wide text-muted">Desde</span>
                <input
                  type="date"
                  value={customStart}
                  onChange={(e) => setCustomStart(e.target.value)}
                  className="min-h-[48px] w-full rounded-xl border border-borderstrong bg-bg px-3 text-[16px] text-ink"
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-[11px] font-extrabold uppercase tracking-wide text-muted">Hasta</span>
                <input
                  type="date"
                  value={customEnd}
                  onChange={(e) => setCustomEnd(e.target.value)}
                  className="min-h-[48px] w-full rounded-xl border border-borderstrong bg-bg px-3 text-[16px] text-ink"
                />
              </label>
            </div>
            {rangeError && <p className="text-sm font-medium text-danger">{rangeError}</p>}
            <button onClick={applyCustom} className="min-h-[44px] w-full rounded-xl bg-ink text-sm font-bold text-white">Aplicar rango</button>
          </div>
        )}
      </section>

      {/* Summary cards */}
      <section className="grid grid-cols-2 gap-3">
        <MetricCard label="Ventas cobradas" value={formatMoney(summary.collected)} tone="success" />
        <MetricCard label="Gastos" value={formatMoney(summary.expenses)} tone="danger" />
        <MetricCard label="Resultado neto" value={formatMoney(summary.net)} tone={summary.net >= 0 ? 'ink' : 'danger'} large />
        <MetricCard label="Pendientes (rango)" value={formatMoney(summary.pending)} tone="warning" sub={summary.pendingCount > 0 ? `${summary.pendingCount} por cobrar` : 'Sin fiados'} />
      </section>

      {/* Breakdown by method */}
      <section className="rounded-2xl border border-border bg-surface p-4 shadow-card">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-extrabold text-ink">Por método de pago</h2>
          <span className="text-[11px] font-semibold text-muted">Entradas de dinero</span>
        </div>
        <div className="mt-3 space-y-2">
          {summary.byMethod.filter((m) => m.amount > 0 || !isLegacyPaymentMethod(m.method)).map((item) => (
            <div key={item.method} className="flex items-center justify-between gap-3 rounded-xl bg-bg px-3 py-2.5">
              <span className="text-sm text-inksoft">
                <span className="mr-2">{PAYMENT_METHOD_EMOJI[item.method]}</span>
                {PAYMENT_METHOD_LABELS[item.method]}
              </span>
              <span className={cn('text-sm font-extrabold', item.amount > 0 ? 'text-ink' : 'text-faint')}>
                {formatMoney(item.amount)}
              </span>
            </div>
          ))}
          {summary.byMethod.every((m) => m.amount === 0) && (
            <p className="py-2 text-center text-sm text-muted">No hay cobros en este rango.</p>
          )}
        </div>
        {summary.fromPayments > 0 && (
          <p className="mt-3 text-xs text-muted">
            Incluye <span className="font-semibold text-ink">{formatMoney(summary.fromPayments)}</span> en abonos de ventas anteriores.
          </p>
        )}
      </section>

      {/* Actions */}
      <section className="space-y-2">
        <button
          onClick={() => void shareSummary()}
          className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl bg-ink px-4 text-sm font-extrabold text-white shadow-card active:scale-[0.99]"
        >
          <IconShare size={18} /> Compartir Resumen
        </button>
        {copyMsg && <p className="text-center text-xs font-semibold text-success">{copyMsg}</p>}
      </section>

      {/* Backup & storage */}
      <section className="rounded-2xl border border-border bg-surface p-4 shadow-card">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-extrabold text-ink">Respaldo local</h2>
            <p className="mt-0.5 text-[13px] leading-5 text-muted">
              Exporta un .json a <span className="font-semibold text-inksoft">Archivos / iCloud / WhatsApp</span> o restaura una copia. Incluye movimientos, abonos e inventario.
            </p>
          </div>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-2">
          <button
            onClick={() => void onExport()}
            disabled={backupBusy !== null}
            className="flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-borderstrong bg-bg px-3 text-sm font-bold text-ink disabled:opacity-60"
          >
            <IconDownload size={17} /> {backupBusy === 'export' ? 'Guardando…' : 'Guardar copia'}
          </button>
          <button
            onClick={() => void onImport()}
            disabled={backupBusy !== null}
            className="flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-borderstrong bg-bg px-3 text-sm font-bold text-ink disabled:opacity-60"
          >
            <IconUpload size={17} /> {backupBusy === 'import' ? 'Importando…' : 'Importar copia'}
          </button>
        </div>

        <div className="mt-3 space-y-1.5 text-[12px] text-muted">
          <p>
            <span className="font-semibold text-inksoft">Último respaldo:</span>{' '}
            {lastBackupAt ? lastBackupAt.toLocaleString('es-CO') : 'Nunca'}
          </p>
        </div>
      </section>

      {/* Storage status (iOS protection) */}
      <section className="rounded-2xl border border-border bg-soft p-4">
        <div className="flex items-center gap-2">
          <span className={cn('flex h-8 w-8 items-center justify-center rounded-full', storage?.persisted ? 'bg-successsoft text-success' : 'bg-warningsoft text-warning')}>
            <IconShield size={16} />
          </span>
          <div>
            <h2 className="text-sm font-extrabold text-ink">Protección de datos (este dispositivo)</h2>
            <p className="text-[11px] text-muted">IndexedDB local · sin servidor</p>
          </div>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2 text-[12px]">
          <div className="rounded-xl bg-white px-3 py-2">
            <p className="text-muted">Modo instalado</p>
            <p className={cn('font-bold', standalone ? 'text-success' : 'text-warning')}>
              {standalone ? 'Sí (PWA)' : 'No (Safari)'}
            </p>
          </div>
          <div className="rounded-xl bg-white px-3 py-2">
            <p className="text-muted">Almacenamiento persistente</p>
            <p className={cn('font-bold', storage?.persisted ? 'text-success' : storage?.persisted === false ? 'text-warning' : 'text-muted')}>
              {storage?.persisted === true ? 'Concedido' : storage?.persisted === false ? 'No garantizado' : 'No disponible'}
            </p>
          </div>
          <div className="rounded-xl bg-white px-3 py-2">
            <p className="text-muted">Uso</p>
            <p className="font-bold text-ink">{formatBytes(storage?.usage ?? null)}</p>
          </div>
          <div className="rounded-xl bg-white px-3 py-2">
            <p className="text-muted">Cuota</p>
            <p className="font-bold text-ink">{formatBytes(storage?.quota ?? null)}</p>
          </div>
        </div>
        {!standalone && (
          <p className="mt-3 text-[12px] leading-5 text-warning">
            Tip: instala la app (Compartir → “Agregar a inicio”) para reducir el riesgo de limpieza automática de Safari.
          </p>
        )}
        {storage?.persisted === false && (
          <p className="mt-2 text-[12px] leading-5 text-muted">
            iOS/Safari puede no otorgar persistencia explícita. Tu mejor protección es: app instalada + respaldos .json frecuentes.
          </p>
        )}
      </section>
    </div>
  );
}

function MetricCard({ label, value, tone, sub, large }: { label: string; value: string; tone: 'success' | 'danger' | 'warning' | 'ink'; sub?: string; large?: boolean }) {
  const toneMap = {
    success: 'bg-successsoft text-success',
    danger: 'bg-dangersoft text-danger',
    warning: 'bg-warningsoft text-warning',
    ink: 'bg-[#E3EDF7] text-ink',
  } as const;
  return (
    <div className={cn('rounded-2xl border border-border p-4 shadow-card', toneMap[tone])}>
      <p className="text-[11px] font-extrabold uppercase tracking-wide opacity-80">{label}</p>
      <p className={cn('mt-1 font-extrabold tracking-tight', large ? 'text-[26px]' : 'text-[24px]')}>{value}</p>
      {sub && <p className="mt-1 text-[11px] font-semibold opacity-80">{sub}</p>}
    </div>
  );
}

/* -------------------------------- Pendientes / Fiados -------------------------------- */
function PendientesTab({
  movements,
  payments,
  onAbono,
  onSettle,
}: {
  movements: Movement[];
  payments: import('@core').Payment[];
  onAbono: (sale: SaleBalance) => void;
  onSettle: (sale: SaleBalance) => void;
}) {
  const [query, setQuery] = useState('');
  const outstanding = useMemo(() => getOutstandingSales(movements, payments, query), [movements, payments, query]);

  return (
    <div className="space-y-4">
      <header>
        <BrandEyebrow>Fiados y apartados</BrandEyebrow>
        <h1 className="mt-0.5 text-[32px] font-extrabold leading-none tracking-tight text-ink">Pendientes</h1>
        <p className="mt-1 text-sm text-muted">Lo que falta por cobrar, con abonos al instante.</p>
      </header>

      <section className="flex items-center gap-3 rounded-[22px] bg-warningsoft p-4 shadow-card">
        <div className="flex h-12 w-12 flex-none items-center justify-center rounded-full bg-white text-ink">
          <IconWallet size={22} />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-extrabold uppercase tracking-wide text-warning">Total por cobrar</p>
          <p className="text-[28px] font-extrabold leading-tight tracking-tight text-ink">{formatMoney(outstanding.total)}</p>
        </div>
        <div className="text-center">
          <p className="text-2xl font-extrabold text-ink">{outstanding.count}</p>
          <p className="text-[10px] font-bold text-warning">{outstanding.count === 1 ? 'cliente' : 'clientes'}</p>
        </div>
      </section>

      <div className="flex min-h-[50px] items-center gap-2 rounded-2xl border border-border bg-surface px-3 shadow-card">
        <IconSearch size={18} className="flex-none text-faint" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Buscar cliente o concepto…"
          className="min-h-[48px] w-full bg-transparent text-[16px] text-ink placeholder:text-faint outline-none"
          aria-label="Buscar pendientes"
        />
        {query && (
          <button onClick={() => setQuery('')} className="flex h-9 w-9 items-center justify-center rounded-full text-faint" aria-label="Limpiar búsqueda">
            <IconClose size={18} />
          </button>
        )}
      </div>

      {outstanding.sales.length > 0 && (
        <p className="px-1 text-xs text-muted">Ordenados del más antiguo al más reciente.</p>
      )}

      {outstanding.sales.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-borderstrong bg-surface p-8 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-successsoft text-success">
            <IconCheck size={24} />
          </div>
          <p className="mt-3 text-base font-extrabold text-ink">{query ? 'Sin coincidencias' : 'Todo cobrado'}</p>
          <p className="mt-1 text-sm text-muted">
            {query ? `No encontramos pendientes para “${query}”.` : 'Cuando anotes una venta pendiente aparecerá aquí con su saldo.'}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {outstanding.sales.map((sale) => (
            <PendingCard key={sale.movement.id} sale={sale} onAbono={() => onAbono(sale)} onSettle={() => onSettle(sale)} />
          ))}
        </div>
      )}
    </div>
  );
}

function PendingCard({ sale, onAbono, onSettle }: { sale: SaleBalance; onAbono: () => void; onSettle: () => void }) {
  const { movement } = sale;
  const percent = movement.amount > 0 ? Math.round((sale.paid / movement.amount) * 100) : 0;
  return (
    <article className="rounded-2xl border border-border bg-surface p-4 shadow-card">
      <div className="flex items-start gap-3">
        <div className="flex h-11 w-11 flex-none items-center justify-center rounded-full bg-[#E3EDF7] text-sm font-extrabold text-ink">
          {initials(movement.customerName)}
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[16px] font-extrabold text-ink">{movement.customerName ?? 'Cliente sin nombre'}</p>
          <p className="truncate text-sm text-muted">{movement.concept}</p>
          <p className="mt-0.5 text-xs text-faint">Anotado el {formatDateLabel(movement.occurredOn)}</p>
        </div>
        <div className="text-right">
          <p className="text-lg font-extrabold text-ink">{formatMoney(sale.remaining)}</p>
          <div className="mt-1 flex justify-end"><StatusPill status="pending" /></div>
        </div>
      </div>

      <div className="mt-3">
        <div className="mb-1 flex items-center justify-between text-[11px] font-semibold text-muted">
          <span>Abonado {formatMoney(sale.paid)} de {formatMoney(movement.amount)}</span>
          <span>{percent}%</span>
        </div>
        <div className="h-2 overflow-hidden rounded-full bg-[#E3EDF7]">
          <div className="h-full rounded-full bg-success transition-all" style={{ width: `${percent}%` }} />
        </div>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2">
        <button onClick={onAbono} className="min-h-[46px] rounded-xl border border-borderstrong bg-bg px-3 text-sm font-bold text-ink active:scale-[0.99]">
          Abonar
        </button>
        <button onClick={onSettle} className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-success px-3 text-sm font-bold text-white active:scale-[0.99]">
          <IconCheck size={16} /> Cobrar todo
        </button>
      </div>
    </article>
  );
}

/* -------------------------------- Movement Modal -------------------------------- */
function MovementModal({
  initial,
  inventory,
  seedItems,
  onClose,
  onSave,
  onDelete,
}: {
  initial: Movement | null;
  inventory: InventoryItem[];
  seedItems?: SaleLine[] | null;
  onClose: () => void;
  onSave: (input: {
    type: MovementType;
    amount: number;
    concept: string;
    paymentMethod: PaymentMethod;
    status: MovementStatus;
    customerName: string | null;
    items: SaleLine[] | null;
    occurredOn?: string;
  }, id?: string) => Promise<void>;
  onDelete?: () => Promise<void>;
}) {
  const startingLines = initial?.items ?? seedItems ?? [];
  const [type, setType] = useState<MovementType>(initial?.type ?? 'sale');
  const [lines, setLines] = useState<SaleLine[]>(startingLines);
  const [amountText, setAmountText] = useState(
    initial
      ? String(normalizeAmount(initial.amount))
      : seedItems && seedItems.length > 0
        ? String(saleLinesTotal(seedItems))
        : '',
  );
  const [concept, setConcept] = useState(
    initial?.concept ?? (seedItems && seedItems.length > 0 ? saleItemsConcept(seedItems) : ''),
  );
  const [method, setMethod] = useState<PaymentMethod>(initial?.paymentMethod ?? 'cash');
  const [status, setStatus] = useState<MovementStatus>(initial?.status ?? 'paid');
  const [customerName, setCustomerName] = useState(initial?.customerName ?? '');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerQuery, setPickerQuery] = useState('');

  const methodOptions =
    initial && isLegacyPaymentMethod(initial.paymentMethod)
      ? [...METHOD_OPTIONS, { value: initial.paymentMethod, label: PAYMENT_METHOD_LABELS[initial.paymentMethod], emoji: PAYMENT_METHOD_EMOJI[initial.paymentMethod] }]
      : METHOD_OPTIONS;

  // Unidades que la venta ya tenía descontadas: al editar se pueden volver a elegir.
  const baselineById = useMemo(() => {
    const map = new Map<string, number>();
    for (const line of initial?.items ?? []) {
      map.set(line.itemId, line.quantity);
    }
    return map;
  }, [initial]);

  const maxFor = (item: InventoryItem) =>
    Math.max(0, item.stock + (baselineById.get(item.id) ?? 0));

  const itemsTotal = saleLinesTotal(lines);
  const usesItems = type === 'sale' && lines.length > 0;
  const parsedAmount = usesItems ? itemsTotal : parseAmount(amountText);
  const isPendingSale = type === 'sale' && status === 'pending';

  const setItemQuantity = (item: InventoryItem, next: number) => {
    const quantity = Math.min(Math.max(0, Math.round(next)), maxFor(item));
    setLines((prev) => {
      if (quantity <= 0) {
        return prev.filter((line) => line.itemId !== item.id);
      }
      const existing = prev.find((line) => line.itemId === item.id);
      if (existing) {
        return prev.map((line) =>
          line.itemId === item.id
            ? { ...line, quantity, name: item.name, unitPrice: item.price }
            : line,
        );
      }
      return [...prev, { itemId: item.id, name: item.name, quantity, unitPrice: item.price }];
    });
    setError(null);
  };

  const changeLineQuantity = (line: SaleLine, delta: number) => {
    const item = inventory.find((candidate) => candidate.id === line.itemId);
    const max = item ? maxFor(item) : line.quantity;
    const next = Math.min(Math.max(0, line.quantity + delta), Math.max(max, line.quantity));
    setLines((prev) =>
      prev
        .map((candidate) =>
          candidate.itemId === line.itemId ? { ...candidate, quantity: next } : candidate,
        )
        .filter((candidate) => candidate.quantity > 0),
    );
  };

  const removeLine = (itemId: string) => {
    setLines((prev) => prev.filter((line) => line.itemId !== itemId));
  };

  const pickerItems = useMemo(() => {
    const q = pickerQuery.trim().toLowerCase();
    if (!q) return inventory;
    return inventory.filter((item) =>
      [item.name, item.category ?? '', item.variant ?? ''].some((value) =>
        value.toLowerCase().includes(q),
      ),
    );
  }, [inventory, pickerQuery]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const items = type === 'sale' && lines.length > 0 ? lines : null;
    const amount = items ? saleLinesTotal(items) : parseAmount(amountText);
    if (!amount) {
      setError(items ? 'Los productos elegidos no tienen un precio válido.' : 'Escribe un monto mayor que cero.');
      return;
    }
    const finalConcept = concept.trim() || (items ? saleItemsConcept(items) : '');
    if (!finalConcept) { setError('Escribe un concepto o elige uno rápido.'); return; }
    if (isPendingSale && !customerName.trim()) { setError('Un pendiente necesita el nombre del cliente.'); return; }

    setSaving(true);
    setError(null);
    try {
      await onSave({
        type,
        amount,
        concept: finalConcept,
        paymentMethod: method,
        status: type === 'expense' ? 'paid' : status,
        customerName: isPendingSale ? customerName.trim() : null,
        items,
        occurredOn: initial?.occurredOn,
      }, initial?.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar el movimiento.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalShell title={initial ? 'Editar movimiento' : 'Nuevo movimiento'} eyebrow={initial ? 'Corregir anotación' : 'Anotación rápida'} onClose={onClose}>
      <form onSubmit={submit} className="space-y-5">
        <div>
          <Label>Tipo</Label>
          <Segmented
            options={[{ value: 'sale', label: 'Venta' }, { value: 'expense', label: 'Gasto' }]}
            value={type}
            onChange={(v) => { setType(v); setError(null); }}
          />
        </div>

        {usesItems ? (
          <div>
            <Label>Total de la venta</Label>
            <div className="rounded-2xl border border-borderstrong bg-successsoft px-4 py-3">
              <p className="text-[28px] font-extrabold leading-tight tracking-tight text-ink">{formatMoney(itemsTotal)}</p>
              <p className="mt-0.5 text-xs text-inksoft">
                Se calcula con los productos elegidos. Al guardar se descuentan del inventario.
              </p>
            </div>
          </div>
        ) : (
          <div>
            <Label>Monto</Label>
            <div className="flex items-center gap-2 rounded-2xl border border-borderstrong bg-surface px-4 py-2 shadow-card">
              <span className="text-2xl font-extrabold text-muted">$</span>
              <input
                inputMode="numeric"
                pattern="[0-9]*"
                value={amountText}
                onChange={(e) => setAmountText(e.target.value.replace(/[^0-9.,]/g, ''))}
                placeholder="50000"
                className="min-h-[52px] w-full bg-transparent text-[28px] font-extrabold tracking-tight text-ink placeholder:text-faint outline-none"
                autoFocus
                aria-label="Monto del movimiento"
              />
            </div>
            {parsedAmount ? <p className="mt-1.5 text-sm font-semibold text-success">{formatMoney(parsedAmount)}</p> : null}
            <p className="mt-1 text-xs text-muted">Pesos colombianos (COP), sin centavos. Ej. 50000 = $ 50.000.</p>
          </div>
        )}

        {type === 'sale' && (
          <div>
            <Label>Productos del inventario (opcional)</Label>
            {inventory.length === 0 ? (
              <div className="rounded-xl border border-dashed border-borderstrong bg-surface px-4 py-3 text-sm leading-5 text-muted">
                Aún no tienes productos. Agrégalos en la pestaña <span className="font-bold text-ink">Inventario</span> para que se descuenten solos al vender.
              </div>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => setPickerOpen((open) => !open)}
                  className="flex min-h-[50px] w-full items-center justify-between gap-3 rounded-xl border border-dashed border-borderstrong bg-surface px-4 py-2 text-left"
                >
                  <span className="inline-flex min-w-0 items-center gap-2 text-sm font-bold text-ink">
                    <IconBox size={18} className="flex-none text-accent" />
                    <span className="truncate">
                      {lines.length > 0
                        ? `${lines.length} ${lines.length === 1 ? 'producto elegido' : 'productos elegidos'}`
                        : 'Elegir productos del inventario'}
                    </span>
                  </span>
                  <span className="flex-none text-xs font-bold text-accent">{pickerOpen ? 'Ocultar' : 'Abrir'}</span>
                </button>

                {lines.length > 0 && (
                  <div className="mt-2 space-y-2">
                    {lines.map((line) => {
                      const item = inventory.find((candidate) => candidate.id === line.itemId);
                      const max = item ? maxFor(item) : line.quantity;
                      return (
                        <div key={line.itemId} className="flex items-center gap-2 rounded-xl border border-border bg-surface px-3 py-2">
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-bold text-ink">{line.name}</p>
                            <p className="text-[11px] text-muted">
                              {formatMoney(line.unitPrice)} c/u · {formatMoney(saleLineTotal(line))}
                            </p>
                          </div>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => changeLineQuantity(line, -1)}
                              className="flex h-9 w-9 items-center justify-center rounded-full border border-border bg-bg text-ink active:scale-95"
                              aria-label={`Quitar una unidad de ${line.name}`}
                            >
                              <IconMinus size={16} />
                            </button>
                            <span className="w-7 text-center text-sm font-extrabold text-ink">{line.quantity}</span>
                            <button
                              type="button"
                              onClick={() => changeLineQuantity(line, 1)}
                              disabled={line.quantity >= max}
                              className="flex h-9 w-9 items-center justify-center rounded-full border border-border bg-bg text-ink active:scale-95 disabled:opacity-40"
                              aria-label={`Agregar una unidad de ${line.name}`}
                            >
                              <IconPlus size={16} />
                            </button>
                          </div>
                          <button
                            type="button"
                            onClick={() => removeLine(line.itemId)}
                            className="flex h-9 w-9 flex-none items-center justify-center rounded-full text-faint"
                            aria-label={`Quitar ${line.name}`}
                          >
                            <IconClose size={16} />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}

                {pickerOpen && (
                  <div className="mt-2 rounded-2xl border border-border bg-soft p-3">
                    <div className="flex items-center gap-2 rounded-xl border border-border bg-surface px-3">
                      <IconSearch size={16} className="flex-none text-faint" />
                      <input
                        value={pickerQuery}
                        onChange={(e) => setPickerQuery(e.target.value)}
                        placeholder="Buscar producto…"
                        className="min-h-[44px] w-full bg-transparent text-[15px] text-ink placeholder:text-faint outline-none"
                        aria-label="Buscar producto para vender"
                      />
                      {pickerQuery && (
                        <button type="button" onClick={() => setPickerQuery('')} className="flex h-8 w-8 items-center justify-center rounded-full text-faint" aria-label="Limpiar búsqueda">
                          <IconClose size={16} />
                        </button>
                      )}
                    </div>
                    <div className="mt-2 max-h-64 space-y-2 overflow-y-auto">
                      {pickerItems.map((item) => {
                        const qty = lines.find((line) => line.itemId === item.id)?.quantity ?? 0;
                        const max = maxFor(item);
                        const unavailable = max <= 0;
                        return (
                          <div key={item.id} className="flex items-center gap-2 rounded-xl bg-surface px-3 py-2">
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-sm font-bold text-ink">{item.name}</p>
                              <p className="text-[11px] text-muted">
                                {formatMoney(item.price)} · {unavailable ? 'sin stock' : `${max} disponibles`}
                                {qty > 0 ? ` · ${qty} elegido${qty === 1 ? '' : 's'}` : ''}
                              </p>
                            </div>
                            {qty > 0 ? (
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => setItemQuantity(item, qty - 1)}
                                  className="flex h-8 w-8 items-center justify-center rounded-full border border-border bg-bg text-ink"
                                  aria-label={`Quitar una unidad de ${item.name}`}
                                >
                                  <IconMinus size={14} />
                                </button>
                                <span className="w-6 text-center text-sm font-extrabold text-ink">{qty}</span>
                                <button
                                  type="button"
                                  onClick={() => setItemQuantity(item, qty + 1)}
                                  disabled={qty >= max}
                                  className="flex h-8 w-8 items-center justify-center rounded-full border border-border bg-bg text-ink disabled:opacity-40"
                                  aria-label={`Agregar una unidad de ${item.name}`}
                                >
                                  <IconPlus size={14} />
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setItemQuantity(item, 1)}
                                disabled={unavailable}
                                className="min-h-[36px] flex-none rounded-full bg-ink px-3 text-xs font-bold text-white disabled:opacity-40"
                              >
                                Agregar
                              </button>
                            )}
                          </div>
                        );
                      })}
                      {pickerItems.length === 0 && (
                        <p className="py-3 text-center text-sm text-muted">Sin coincidencias.</p>
                      )}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        )}

        <div>
          <Label>Concepto</Label>
          <input
            value={concept || (usesItems ? saleItemsConcept(lines) : '')}
            onChange={(e) => setConcept(e.target.value)}
            placeholder={usesItems ? 'Se completa con los productos' : 'Ej. Calzado, balón, transporte…'}
            maxLength={80}
            className="min-h-[50px] w-full rounded-xl border border-borderstrong bg-surface px-4 text-[16px] text-ink placeholder:text-faint outline-none"
          />
          <div className="mt-2 flex flex-wrap gap-2">
            {CONCEPT_OPTIONS.map((c) => (
              <Chip key={c} active={concept === c} onClick={() => setConcept(c)}>{c}</Chip>
            ))}
          </div>
        </div>

        <div>
          <Label>Método de pago</Label>
          <div className="flex flex-wrap gap-2">
            {methodOptions.map((opt) => (
              <Chip key={opt.value} active={method === opt.value} onClick={() => setMethod(opt.value as PaymentMethod)}>
                <span className="mr-1">{opt.emoji}</span>{opt.label}
              </Chip>
            ))}
          </div>
        </div>

        {type === 'sale' && (
          <div>
            <Label>Estado</Label>
            <Segmented
              options={[{ value: 'paid', label: 'Pagado' }, { value: 'pending', label: 'Pendiente' }]}
              value={status}
              onChange={(v) => { setStatus(v as MovementStatus); setError(null); }}
            />
            {isPendingSale && (
              <div className="mt-3">
                <Label>Cliente</Label>
                <input
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="Nombre de quien debe"
                  maxLength={60}
                  className="min-h-[50px] w-full rounded-xl border border-borderstrong bg-surface px-4 text-[16px] text-ink placeholder:text-faint outline-none"
                />
                <p className="mt-1 text-xs text-muted">Queda como fiado/apartado hasta registrar el abono. El stock se descuenta igual.</p>
              </div>
            )}
            {!isPendingSale && initial?.status === 'pending' && (
              <p className="mt-2 text-xs text-muted">Al guardar como pagado se cobrará hoy el saldo restante.</p>
            )}
          </div>
        )}

        {type === 'expense' && (
          <p className="text-xs text-muted">Los gastos se descuentan del balance del día en que se anotan.</p>
        )}

        {error && (
          <div className="flex items-start gap-2 rounded-xl bg-dangersoft px-3 py-2 text-sm font-medium text-danger">
            <IconAlert size={16} className="mt-0.5 flex-none" /> <span>{error}</span>
          </div>
        )}

        <button
          type="submit"
          disabled={saving}
          className="flex min-h-[54px] w-full items-center justify-center gap-2 rounded-2xl bg-accent px-4 text-base font-extrabold text-white shadow-card disabled:opacity-60"
        >
          <IconCheck size={20} />
          {saving ? 'Guardando…' : initial ? 'Guardar cambios' : type === 'sale' ? 'Anotar venta' : 'Anotar gasto'}
        </button>

        {onDelete && (
          <button
            type="button"
            onClick={() => void onDelete()}
            className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl px-4 text-sm font-bold text-danger"
          >
            <IconTrash size={16} /> Eliminar movimiento
          </button>
        )}
      </form>
    </ModalShell>
  );
}

/* -------------------------------- Product Modal -------------------------------- */
const PRODUCT_CATEGORIES = QUICK_CONCEPTS.filter((concept) => concept !== 'Otro');

function parseCount(raw: string): number {
  const cleaned = raw.replace(/[^\d]/g, '');
  if (!cleaned) return 0;
  const value = Number(cleaned);
  return Number.isFinite(value) ? value : 0;
}

function ProductModal({
  initial,
  onClose,
  onSave,
  onDelete,
}: {
  initial: InventoryItem | null;
  onClose: () => void;
  onSave: (input: InventoryItemInput, id?: string) => Promise<void>;
  onDelete?: () => Promise<void>;
}) {
  const [name, setName] = useState(initial?.name ?? '');
  const [category, setCategory] = useState(initial?.category ?? '');
  const [variant, setVariant] = useState(initial?.variant ?? '');
  const [costText, setCostText] = useState(
    initial && initial.cost > 0 ? String(normalizeAmount(initial.cost)) : '',
  );
  const [priceText, setPriceText] = useState(initial ? String(normalizeAmount(initial.price)) : '');
  const [stockText, setStockText] = useState(initial ? String(initial.stock) : '');
  const [minStockText, setMinStockText] = useState(initial ? String(initial.minStock) : '1');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const parsedPrice = parseAmount(priceText);
  const parsedCost = costText.trim() ? parseAmount(costText) : 0;
  const margin = parsedPrice !== null ? normalizeAmount(parsedPrice - (parsedCost ?? 0)) : null;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) { setError('Escribe el nombre del producto.'); return; }

    const price = parseAmount(priceText);
    if (!price) { setError('Escribe un precio de venta mayor que cero.'); return; }

    let cost = 0;
    if (costText.trim()) {
      const parsed = parseAmount(costText);
      if (parsed === null) {
        setError('El costo debe ser un monto válido (puedes dejarlo vacío).');
        return;
      }
      cost = parsed;
    }

    const stock = parseCount(stockText);
    const minStock = parseCount(minStockText);

    setSaving(true);
    setError(null);
    try {
      await onSave({
        name: name.trim(),
        category: category.trim() || null,
        variant: variant.trim() || null,
        cost,
        price,
        stock,
        minStock,
      }, initial?.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar el producto.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalShell title={initial ? 'Editar producto' : 'Nuevo producto'} eyebrow="Inventario" onClose={onClose}>
      <form onSubmit={submit} className="space-y-5">
        <div>
          <Label>Nombre del producto</Label>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Ej. Camisa manga corta, balón #5…"
            maxLength={80}
            autoFocus
            className="min-h-[50px] w-full rounded-xl border border-borderstrong bg-surface px-4 text-[16px] text-ink placeholder:text-faint outline-none"
          />
        </div>

        <div>
          <Label>Categoría</Label>
          <input
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            placeholder="Ej. Calzado, ropa, accesorio…"
            maxLength={40}
            className="min-h-[50px] w-full rounded-xl border border-borderstrong bg-surface px-4 text-[16px] text-ink placeholder:text-faint outline-none"
          />
          <div className="mt-2 flex flex-wrap gap-2">
            {PRODUCT_CATEGORIES.map((option) => (
              <Chip key={option} active={category === option} onClick={() => setCategory(option)}>{option}</Chip>
            ))}
          </div>
        </div>

        <div>
          <Label>Detalle o talla (opcional)</Label>
          <input
            value={variant}
            onChange={(e) => setVariant(e.target.value)}
            placeholder="Ej. Talla M, color negro, unidad…"
            maxLength={60}
            className="min-h-[50px] w-full rounded-xl border border-borderstrong bg-surface px-4 text-[16px] text-ink placeholder:text-faint outline-none"
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <Label>Costo (opcional)</Label>
            <div className="flex items-center gap-1 rounded-xl border border-borderstrong bg-surface px-3">
              <span className="text-sm font-extrabold text-muted">$</span>
              <input
                inputMode="numeric"
                value={costText}
                onChange={(e) => setCostText(e.target.value.replace(/[^0-9.,]/g, ''))}
                placeholder="0"
                className="min-h-[50px] w-full bg-transparent text-[16px] text-ink placeholder:text-faint outline-none"
                aria-label="Costo del producto"
              />
            </div>
          </label>
          <label className="block">
            <Label>Precio de venta</Label>
            <div className="flex items-center gap-1 rounded-xl border border-borderstrong bg-surface px-3">
              <span className="text-sm font-extrabold text-muted">$</span>
              <input
                inputMode="numeric"
                value={priceText}
                onChange={(e) => setPriceText(e.target.value.replace(/[^0-9.,]/g, ''))}
                placeholder="50000"
                className="min-h-[50px] w-full bg-transparent text-[16px] text-ink placeholder:text-faint outline-none"
                aria-label="Precio de venta"
              />
            </div>
          </label>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <Label>Cantidad disponible</Label>
            <input
              inputMode="numeric"
              value={stockText}
              onChange={(e) => setStockText(e.target.value.replace(/[^\d]/g, ''))}
              placeholder="0"
              className="min-h-[50px] w-full rounded-xl border border-borderstrong bg-surface px-4 text-[16px] text-ink placeholder:text-faint outline-none"
              aria-label="Cantidad disponible"
            />
          </label>
          <label className="block">
            <Label>Alerta de stock</Label>
            <input
              inputMode="numeric"
              value={minStockText}
              onChange={(e) => setMinStockText(e.target.value.replace(/[^\d]/g, ''))}
              placeholder="1"
              className="min-h-[50px] w-full rounded-xl border border-borderstrong bg-surface px-4 text-[16px] text-ink placeholder:text-faint outline-none"
              aria-label="Alertar cuando queden"
            />
          </label>
        </div>
        <p className="text-xs text-muted">
          Las ventas descuentan solas esta cantidad. Te avisamos cuando queden {parseCount(minStockText) || 0} o menos.
        </p>

        {parsedPrice !== null && (
          <div className="flex items-center justify-between rounded-xl bg-bg px-3 py-2 text-sm">
            <span className="text-muted">Ganancia por unidad</span>
            <span className={cn('font-extrabold', margin !== null && margin < 0 ? 'text-danger' : 'text-success')}>
              {formatMoney(margin ?? 0)}
            </span>
          </div>
        )}

        {error && (
          <div className="flex items-start gap-2 rounded-xl bg-dangersoft px-3 py-2 text-sm font-medium text-danger">
            <IconAlert size={16} className="mt-0.5 flex-none" /> <span>{error}</span>
          </div>
        )}

        <button
          type="submit"
          disabled={saving}
          className="flex min-h-[54px] w-full items-center justify-center gap-2 rounded-2xl bg-accent px-4 text-base font-extrabold text-white shadow-card disabled:opacity-60"
        >
          <IconCheck size={20} />
          {saving ? 'Guardando…' : initial ? 'Guardar cambios' : 'Agregar al inventario'}
        </button>

        {onDelete && (
          <button
            type="button"
            onClick={() => void onDelete()}
            className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl px-4 text-sm font-bold text-danger"
          >
            <IconTrash size={16} /> Eliminar producto
          </button>
        )}
      </form>
    </ModalShell>
  );
}

/* -------------------------------- Payment Modal -------------------------------- */
function PaymentModal({
  sale,
  mode,
  onClose,
  onSubmit,
}: {
  sale: SaleBalance;
  mode: 'abono' | 'settle';
  onClose: () => void;
  onSubmit: (data: { amount: number; method: PaymentMethod }) => Promise<void>;
}) {
  const [amountText, setAmountText] = useState(String(normalizeAmount(sale.remaining)));
  const [method, setMethod] = useState<PaymentMethod>(sale.movement.paymentMethod);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const methodOptions = isLegacyPaymentMethod(sale.movement.paymentMethod)
    ? [...METHOD_OPTIONS, { value: sale.movement.paymentMethod, label: PAYMENT_METHOD_LABELS[sale.movement.paymentMethod], emoji: PAYMENT_METHOD_EMOJI[sale.movement.paymentMethod] }]
    : METHOD_OPTIONS;

  const parsedAmount = parseAmount(amountText);
  const previewRemaining = parsedAmount ? Math.max(0, normalizeAmount(sale.remaining - parsedAmount)) : sale.remaining;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    let amount = sale.remaining;
    if (mode === 'abono') {
      const parsed = parseAmount(amountText);
      if (!parsed) { setError('Escribe un monto mayor que cero.'); return; }
      if (parsed > sale.remaining) { setError(`El saldo es de ${formatMoney(sale.remaining)}.`); return; }
      amount = parsed;
    }
    setSaving(true);
    setError(null);
    try {
      await onSubmit({ amount, method });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo registrar el pago.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalShell
      title={sale.movement.customerName ?? 'Cliente'}
      eyebrow={mode === 'settle' ? 'Cobrar saldo' : 'Abono parcial'}
      onClose={onClose}
      subtitle={`${sale.movement.concept} · debe ${formatMoney(sale.remaining)}`}
    >
      <form onSubmit={submit} className="space-y-5">
        {mode === 'abono' ? (
          <div>
            <Label>Monto del abono</Label>
            <div className="flex items-center gap-2 rounded-2xl border border-borderstrong bg-surface px-4 py-2 shadow-card">
              <span className="text-2xl font-extrabold text-muted">$</span>
              <input
                inputMode="numeric"
                pattern="[0-9]*"
                value={amountText}
                onChange={(e) => setAmountText(e.target.value.replace(/[^0-9.,]/g, ''))}
                placeholder="50000"
                className="min-h-[52px] w-full bg-transparent text-[28px] font-extrabold tracking-tight text-ink placeholder:text-faint outline-none"
                autoFocus
                aria-label="Monto del abono"
              />
            </div>
            <div className="mt-2 flex items-center justify-between rounded-xl bg-bg px-3 py-2 text-sm">
              <span className="text-muted">Quedaría debiendo</span>
              <span className="font-extrabold text-ink">{formatMoney(previewRemaining)}</span>
            </div>
          </div>
        ) : (
          <div className="rounded-2xl bg-successsoft p-4 text-center">
            <p className="text-[11px] font-extrabold uppercase tracking-wide text-success">Total a cobrar</p>
            <p className="mt-1 text-3xl font-extrabold text-ink">{formatMoney(sale.remaining)}</p>
            <p className="mt-1 text-xs text-inksoft">Se registrará hoy en tu libreta con el método que elijas.</p>
          </div>
        )}

        <div>
          <Label>Método de pago</Label>
          <div className="flex flex-wrap gap-2">
            {methodOptions.map((opt) => (
              <Chip key={opt.value} active={method === opt.value} onClick={() => setMethod(opt.value as PaymentMethod)}>
                <span className="mr-1">{opt.emoji}</span>{opt.label}
              </Chip>
            ))}
          </div>
        </div>

        {error && (
          <div className="flex items-start gap-2 rounded-xl bg-dangersoft px-3 py-2 text-sm font-medium text-danger">
            <IconAlert size={16} className="mt-0.5 flex-none" /> <span>{error}</span>
          </div>
        )}

        <button
          type="submit"
          disabled={saving}
          className="flex min-h-[54px] w-full items-center justify-center gap-2 rounded-2xl bg-success px-4 text-base font-extrabold text-white shadow-card disabled:opacity-60"
        >
          <IconCheck size={20} />
          {saving ? 'Registrando…' : mode === 'settle' ? 'Marcar como pagado' : 'Registrar abono'}
        </button>
      </form>
    </ModalShell>
  );
}

/* -------------------------------- UI primitives -------------------------------- */
function ModalShell({
  title,
  eyebrow,
  subtitle,
  onClose,
  children,
}: {
  title: string;
  eyebrow: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center sm:items-center">
      <button className="absolute inset-0 bg-ink/50 fade-enter" aria-label="Cerrar" onClick={onClose} />
      <div className="sheet-enter relative max-h-[92dvh] w-full max-w-xl overflow-y-auto rounded-t-[28px] bg-bg px-5 pb-8 pt-3 shadow-float sm:rounded-[28px]">
        <div className="mx-auto mb-3 h-1.5 w-11 rounded-full bg-borderstrong" />
        <div className="mb-5 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-extrabold uppercase tracking-[0.12em] text-accent">{eyebrow}</p>
            <h2 className="mt-0.5 text-2xl font-extrabold tracking-tight text-ink">{title}</h2>
            {subtitle && <p className="mt-0.5 text-sm text-muted">{subtitle}</p>}
          </div>
          <button onClick={onClose} className="flex h-10 w-10 flex-none items-center justify-center rounded-full border border-border bg-surface text-ink" aria-label="Cerrar">
            <IconClose size={20} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

function Label({ children }: { children: React.ReactNode }) {
  return <p className="mb-2 text-[12px] font-extrabold uppercase tracking-[0.08em] text-muted">{children}</p>;
}

function Segmented<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <div className="flex gap-1 rounded-full bg-accentsoft p-1">
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            onClick={() => onChange(opt.value)}
            className={cn('min-h-[44px] flex-1 rounded-full px-3 text-sm font-bold transition-colors', active ? 'bg-ink text-white' : 'text-inksoft')}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'min-h-[44px] rounded-full border px-4 text-sm font-semibold transition-colors',
        active ? 'border-ink bg-ink text-white' : 'border-borderstrong bg-surface text-inksoft',
      )}
    >
      {children}
    </button>
  );
}
