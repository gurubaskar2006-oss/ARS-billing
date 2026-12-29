import Dexie, { type EntityTable } from 'dexie';
import type { BillType, FunctionEventType, PaymentMethod } from '@/types/database';

export interface OfflineDraftItem {
  productId: string;
  productName: string;
  tamilName?: string | null;
  unit?: string;
  quantity: number;
  quantityMilli?: number;
  bagCount?: number;
  bagWeightsKg?: string[];
  pricingBasis?: 'per_kg' | 'per_unit';
  unitPricePaise: number;
  savePreferredPrice?: boolean;
}

export interface OfflineInvoiceDraft {
  id: string; // Client UUID (also usable as localTransactionId)
  idempotencyKey: string;
  businessId: string;
  billType: BillType; // Strictly isolated: 'onion' | 'function'
  customerId: string;
  customerName: string;
  customerPhone?: string;
  items: OfflineDraftItem[];
  amountReceivedPaise: number;
  weighingChargePaise?: number;
  weighingChargePerSackPaise?: number;
  paymentMethod: PaymentMethod | null;
  discountPaise: number;
  notes: string;
  // Optional Marriage & Function metadata
  eventType?: FunctionEventType | null;
  functionName?: string;
  functionDate?: string;
  deliveryDate?: string;
  deliveryLocation?: string;
  isAutoDraft?: boolean;
  syncStatus: 'unsynchronized' | 'syncing' | 'failed';
  lastError?: string;
  retryCount: number;
  createdAt: string;
  updatedAt: string;
}

class OnionWholesaleOfflineDB extends Dexie {
  invoiceDrafts!: EntityTable<OfflineInvoiceDraft, 'id'>;

  constructor() {
    super('OnionWholesaleOfflineDB');
    this.version(1).stores({
      invoiceDrafts: 'id, businessId, customerId, syncStatus, updatedAt',
    });
    this.version(2)
      .stores({
        invoiceDrafts: 'id, businessId, billType, customerId, syncStatus, updatedAt',
      })
      .upgrade((tx) => {
        return tx
          .table('invoiceDrafts')
          .toCollection()
          .modify((draft: Partial<OfflineInvoiceDraft>) => {
            if (!draft.billType) draft.billType = 'onion';
          });
      });
  }
}

export const offlineDb = typeof window !== 'undefined' ? new OnionWholesaleOfflineDB() : null;

export async function saveOfflineInvoiceDraft(
  draft: Omit<OfflineInvoiceDraft, 'syncStatus' | 'retryCount' | 'createdAt' | 'updatedAt' | 'billType'> & {
    billType?: BillType;
  }
): Promise<OfflineInvoiceDraft> {
  if (!offlineDb) {
    throw new Error('Offline storage is only available in the browser');
  }
  const now = new Date().toISOString();
  const record: OfflineInvoiceDraft = {
    ...draft,
    billType: draft.billType === 'function' ? 'function' : 'onion',
    syncStatus: 'unsynchronized',
    retryCount: 0,
    createdAt: now,
    updatedAt: now,
  };
  await offlineDb.invoiceDrafts.put(record);
  return record;
}

export async function listOfflineInvoiceDrafts(
  businessId: string,
  billType?: BillType
): Promise<OfflineInvoiceDraft[]> {
  if (!offlineDb) return [];
  const all = await offlineDb.invoiceDrafts
    .where('businessId')
    .equals(businessId)
    .reverse()
    .sortBy('updatedAt');
  if (!billType) return all;
  return all.filter((d) => (d.billType ?? 'onion') === billType);
}

export async function getActiveAutoDraft(
  businessId: string,
  billType: BillType
): Promise<OfflineInvoiceDraft | null> {
  if (!offlineDb) return null;
  const id = `auto-${businessId}-${billType}`;
  const found = await offlineDb.invoiceDrafts.get(id);
  if (!found || found.billType !== billType) return null;
  return found;
}

export async function saveActiveAutoDraft(
  businessId: string,
  billType: BillType,
  draft: Omit<
    OfflineInvoiceDraft,
    'id' | 'businessId' | 'billType' | 'isAutoDraft' | 'syncStatus' | 'retryCount' | 'createdAt' | 'updatedAt'
  >
): Promise<OfflineInvoiceDraft> {
  return saveOfflineInvoiceDraft({
    ...draft,
    id: `auto-${businessId}-${billType}`,
    businessId,
    billType,
    isAutoDraft: true,
  });
}

export async function clearActiveAutoDraft(businessId: string, billType: BillType): Promise<void> {
  if (!offlineDb) return;
  await offlineDb.invoiceDrafts.delete(`auto-${businessId}-${billType}`);
}

export async function deleteOfflineInvoiceDraft(id: string): Promise<void> {
  if (!offlineDb) return;
  await offlineDb.invoiceDrafts.delete(id);
}
