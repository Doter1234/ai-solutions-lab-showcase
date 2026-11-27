import { Injectable } from '@nestjs/common';
import type {
  AccountingGateway,
  AccountingReceipt,
  AccountingSyncResult,
  ReceiptSyncResult,
} from '../../accounting-sync/accounting.port.js';
import type { OrderWithItems } from '../../orders/orders.service.js';
import { OneCCatalogs } from './onec-catalogs.js';
import { OneCODataClient } from './onec-odata.client.js';
import { toOneCOrder } from './onec-order.mapper.js';
import { toOneCReceipt } from './onec-receipt.mapper.js';

/**
 * 1C adapter of the accounting port, for the lab configuration «Управление торговлей
 * (учебная)» (contract 1.1). This is the production adapter: it runs unchanged against
 * real 1C; the MOCK only stands in for the server.
 *
 * - Catalogs over the OData standard interface: products by SKU (an unknown SKU rejects
 *   the order before anything is written), the counterparty looked up and created if missing.
 * - The document over the configuration's HTTP service `hub`: one idempotent PUT finds it
 *   by the Hub order id, writes and posts it in a 1C transaction; DELETE marks it for
 *   deletion (1C unposts it). A repeat after a lost answer reaches the same document.
 * - Shipped orders: after the order PUT, `PUT …/shipment` — 1C posts one sale document based
 *   on the order with stock control (not enough stock → 422, a rejection: no retry).
 * - Supplier receipts (contract 4.0): products by SKU, the supplier by BIN (created if missing),
 *   then `PUT …/receipts/{id}` — written unposted; one posted by the accountant stays as it is.
 */
@Injectable()
export class OneCOrderGateway implements AccountingGateway {
  readonly system = 'onec';

  constructor(
    private readonly onec: OneCODataClient,
    private readonly catalogs: OneCCatalogs,
  ) {}

  async syncOrder(
    order: OrderWithItems,
    signal?: AbortSignal,
  ): Promise<AccountingSyncResult> {
    if (order.status === 'cancelled') {
      const marked = await this.onec.deleteOrder(order.id, signal);
      if (!marked)
        return { action: 'skipped', reason: 'cancelled before reaching 1C' };
      return {
        action: 'marked-for-deletion',
        ref: marked.Ref_Key,
        number: marked.Number,
      };
    }

    const products = await this.catalogs.productRefs(
      order.items.map((i) => i.sku),
      signal,
    );
    const counterparty = await this.catalogs.counterpartyRef(
      {
        name: order.customerName,
        phone: order.customerPhone,
        email: order.customerEmail,
      },
      signal,
    );
    const warehouse = order.warehouseCode
      ? await this.catalogs.warehouseRef(order.warehouseCode, signal)
      : undefined;
    const doc = toOneCOrder(order, order.items, {
      counterparty,
      products,
      warehouse,
    });

    const { created, document } = await this.onec.putOrder(
      order.id,
      doc,
      signal,
    );
    if (order.status === 'shipped') {
      // The order document first (state-based: it may have never reached 1C), then the sale.
      const shipment = await this.onec.putShipment(order.id, signal);
      return {
        action: 'shipped',
        ref: document.Ref_Key,
        number: document.Number,
        shipment: {
          ref: shipment.document.Ref_Key,
          number: shipment.document.Number,
        },
      };
    }
    return {
      action: created ? 'created' : 'updated',
      ref: document.Ref_Key,
      number: document.Number,
    };
  }

  async syncReceipt(
    receipt: AccountingReceipt,
    signal?: AbortSignal,
  ): Promise<ReceiptSyncResult> {
    const products = await this.catalogs.productRefs(
      receipt.lines.map((l) => l.sku),
      signal,
    );
    const supplier = await this.catalogs.supplierRef(
      { name: receipt.supplierName, bin: receipt.supplierBin },
      signal,
    );
    const warehouse = receipt.warehouseCode
      ? await this.catalogs.warehouseRef(receipt.warehouseCode, signal)
      : undefined;
    const { created, document } = await this.onec.putReceipt(
      receipt.id,
      toOneCReceipt(receipt, { supplier, products, warehouse }),
      signal,
    );
    return {
      action: created
        ? 'created'
        : document.Posted
          ? 'unchanged-posted'
          : 'updated',
      ref: document.Ref_Key,
      number: document.Number,
      posted: document.Posted,
    };
  }
}
