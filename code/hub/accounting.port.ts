import type { OrderWithItems } from '../orders/orders.service.js';

/**
 * Port between the Hub's business logic and the accounting system (1C).
 *
 * The sync policy — when to sync, retries, statuses, operation log, manual retry —
 * lives in accounting-sync/ and depends only on this interface. How a particular
 * system stores orders (OData entities, catalog references, posting) lives in an
 * adapter under integrations/. Swapping the adapter does not touch the policy.
 *
 * Contract every adapter must keep:
 * - `syncOrder` brings the accounting document in line with the order's CURRENT state
 *   (state-based, not event-based) and is safe to call any number of times: the outbox
 *   delivers at least once and a write may succeed while its answer is lost.
 * - Failures are thrown as `AccountingError`, telling outages (retry) from rejections.
 */
export interface AccountingGateway {
  /** Short system name for the operation log, e.g. `onec`. */
  readonly system: string;
  syncOrder(
    order: OrderWithItems,
    signal?: AbortSignal,
  ): Promise<AccountingSyncResult>;
  /**
   * Contract 4.0: brings the supplier receipt to the accounting system as an UNPOSTED
   * document (the accountant posts it). Idempotent like `syncOrder`; a receipt the accountant
   * has already posted is left as it is (`unchanged-posted`).
   */
  syncReceipt(
    receipt: AccountingReceipt,
    signal?: AbortSignal,
  ): Promise<ReceiptSyncResult>;
}

/** A receipt of goods from a supplier, as the accounting port sees it (amounts as strings). */
export interface AccountingReceipt {
  id: string;
  docType: string;
  docNumber: string;
  /** YYYY-MM-DD — the supplier's document date. */
  docDate: string;
  supplierName: string;
  supplierBin: string;
  warehouseCode: string | null;
  currency: string;
  total: string;
  vatAmount: string | null;
  lines: Array<{
    sku: string;
    name: string;
    quantity: string;
    price: string;
    amount: string;
  }>;
}

export interface ReceiptSyncResult {
  action: 'created' | 'updated' | 'unchanged-posted';
  ref: string;
  number: string;
  posted: boolean;
}

export const ACCOUNTING_GATEWAY = Symbol('ACCOUNTING_GATEWAY');

export type AccountingSyncResult =
  | {
      action: 'created' | 'updated' | 'marked-for-deletion';
      /** The document's id in the accounting system (1C `Ref_Key`). */
      ref: string;
      /** The document number the accounting system assigned. */
      number: string;
    }
  | {
      /** The order is shipped: the accounting system has a posted sale document for it. */
      action: 'shipped';
      ref: string;
      number: string;
      shipment: { ref: string; number: string };
    }
  | { action: 'skipped'; reason: string };

/**
 * A failed sync. `retryable: true` — the system is unavailable (network, timeout, 5xx):
 * a later attempt may succeed. `false` — the system refused the data (validation,
 * unknown product): repeating the same request will not help; a person must look.
 */
export class AccountingError extends Error {
  constructor(
    message: string,
    readonly retryable: boolean,
    readonly details: Record<string, unknown> = {},
    options?: { cause?: unknown },
  ) {
    super(message, options);
    this.name = 'AccountingError';
  }
}
