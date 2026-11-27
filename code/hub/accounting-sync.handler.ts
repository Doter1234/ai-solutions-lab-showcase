import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDrizzle } from '@nestjs/drizzle';
import {
  NonRetryableMessageError,
  OnOutboxMessage,
  OutboxEvents,
  type OutboxDeadLetteredEvent,
  type OutboxHandlerContext,
} from '@nestjs/outbox';
import { eq } from 'drizzle-orm';
import { filter, type Subscription } from 'rxjs';
import { orderSyncFailed } from '../alerts/alert.js';
import { Alerts } from '../alerts/alerts.service.js';
import type { Env } from '../config/env.js';
import type { Database, Tx } from '../db/database.js';
import { orders } from '../db/schema.js';
import { OperationLogService } from '../operations/operation-log.service.js';
import { OrdersService } from '../orders/orders.service.js';
import {
  ACCOUNTING_GATEWAY,
  AccountingError,
  type AccountingGateway,
  type AccountingSyncResult,
} from './accounting.port.js';
import {
  ORDER_ACCOUNTING_SYNC,
  type OrderSyncPayload,
} from './accounting-sync.queue.js';

const errorText = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

/**
 * Sync policy (business logic), independent of how the accounting system is reached:
 * - Outage (`AccountingError` retryable, or any unexpected error): rethrow → the outbox
 *   retries with growing delays.
 * - Rejection (`AccountingError` not retryable, order gone): dead letter at once.
 * - Out of retries or rejected: the order is marked `failed` for manual retry.
 * Every attempt and outcome goes to the operation log.
 */
@Injectable()
export class AccountingSyncHandler implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(AccountingSyncHandler.name);
  private readonly maxAttempts: number;
  private subscription?: Subscription;

  constructor(
    @InjectDrizzle() private readonly db: Database,
    @Inject(ACCOUNTING_GATEWAY) private readonly gateway: AccountingGateway,
    private readonly ordersService: OrdersService,
    private readonly operations: OperationLogService,
    private readonly events: OutboxEvents,
    private readonly alerts: Alerts,
    config: ConfigService<Env, true>,
  ) {
    this.maxAttempts = config.get('OUTBOX_RETRY_ATTEMPTS', { infer: true });
  }

  @OnOutboxMessage(ORDER_ACCOUNTING_SYNC, { consumer: 'onec-order-sync' })
  async handle(
    payload: OrderSyncPayload,
    ctx: OutboxHandlerContext<Tx>,
  ): Promise<void> {
    const order = await this.ordersService.get(payload.orderId);
    if (!order)
      throw new NonRetryableMessageError(`order ${payload.orderId} not found`);

    let result: AccountingSyncResult;
    try {
      result = await this.gateway.syncOrder(order, ctx.signal);
    } catch (error) {
      const retryable = !(error instanceof AccountingError) || error.retryable;
      const message = errorText(error);
      const willRetry = retryable && ctx.attempt < this.maxAttempts;
      await this.db
        .update(orders)
        .set({ onecLastError: message })
        .where(eq(orders.id, order.id));
      await this.operations.record({
        operation: 'order.accounting_sync',
        system: this.gateway.system,
        direction: 'outbound',
        status: 'error',
        entityType: 'order',
        entityId: order.id,
        message: `Order ${order.externalId}, attempt ${ctx.attempt}/${this.maxAttempts}: ${message}${
          willRetry ? ' — will retry' : ''
        }`,
        details: {
          attempt: ctx.attempt,
          retryable,
          ...(error instanceof AccountingError ? error.details : {}),
        },
        correlationId: ctx.message.id,
      });
      if (!retryable)
        throw new NonRetryableMessageError(message, { cause: error });
      throw error;
    }

    await this.db.transaction(async (tx) => {
      await ctx.processInTransaction(tx, async () => {
        await tx
          .update(orders)
          .set(
            result.action === 'skipped'
              ? { onecSyncStatus: 'skipped', onecLastError: null }
              : {
                  onecSyncStatus: 'synced',
                  onecRef: result.ref,
                  onecNumber: result.number,
                  onecSyncedAt: new Date(),
                  onecLastError: null,
                  ...(result.action === 'shipped'
                    ? {
                        onecShipmentRef: result.shipment.ref,
                        onecShipmentNumber: result.shipment.number,
                      }
                    : {}),
                },
          )
          .where(eq(orders.id, order.id));
        await this.operations.record(
          {
            operation: 'order.accounting_sync',
            system: this.gateway.system,
            direction: 'outbound',
            status: result.action === 'skipped' ? 'skipped' : 'success',
            entityType: 'order',
            entityId: order.id,
            message:
              result.action === 'skipped'
                ? `Order ${order.externalId}: ${result.reason}`
                : result.action === 'shipped'
                  ? `Order ${order.externalId} → document ${result.number}, shipped: sale ${result.shipment.number}`
                  : `Order ${order.externalId} → document ${result.number} ${result.action}`,
            details: { action: result.action, attempt: ctx.attempt },
            correlationId: ctx.message.id,
          },
          tx,
        );
      });
    });
  }

  onModuleInit() {
    this.subscription = this.events.events$
      .pipe(
        filter(
          (e): e is OutboxDeadLetteredEvent =>
            e.type === 'dead-lettered' &&
            e.message.topic === ORDER_ACCOUNTING_SYNC,
        ),
      )
      .subscribe((event) => {
        // Subscribers must not throw (RxJS would rethrow as an uncaught exception).
        this.markFailed(event).catch((error: unknown) =>
          this.logger.error('failed to record dead-lettered sync', error),
        );
      });
  }

  onModuleDestroy() {
    this.subscription?.unsubscribe();
  }

  private async markFailed(event: OutboxDeadLetteredEvent) {
    const { orderId } = event.message.payload as OrderSyncPayload;
    const error = errorText(event.error);
    await this.db.transaction(async (tx) => {
      const [order] = await tx
        .update(orders)
        .set({ onecSyncStatus: 'failed', onecLastError: error })
        .where(eq(orders.id, orderId))
        .returning({
          id: orders.id,
          externalId: orders.externalId,
          customerName: orders.customerName,
          total: orders.total,
          currency: orders.currency,
        });
      // Operators hear about it (Telegram, email) — committed together with the status.
      if (order)
        await this.alerts.raise(tx, [
          orderSyncFailed(
            order,
            { error, reason: event.reason, attempts: event.attempt },
            this.alerts.adminUrl,
          ),
        ]);
      await this.operations.record(
        {
          operation: 'order.accounting_sync.failed',
          system: this.gateway.system,
          direction: 'outbound',
          status: 'error',
          entityType: 'order',
          entityId: orderId,
          message: `Order ${order?.externalId ?? orderId} not delivered (${
            event.reason === 'exhausted'
              ? `gave up after ${event.attempt} attempts`
              : 'rejected by the accounting system'
          }). Needs manual retry.`,
          details: { reason: event.reason, attempts: event.attempt },
          correlationId: event.message.id,
        },
        tx,
      );
    });
    this.alerts.notify();
  }
}
