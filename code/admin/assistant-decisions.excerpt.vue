<script setup lang="ts">
import type { TableColumn } from '@nuxt/ui';
import type {
  ActionList,
  AssistantAction,
  JournalEntry,
  JournalList,
  PurchaseRequest,
  PurchaseRequestList,
} from '~/types/assistant';

/**
 * AI Business Assistant (project 03): what it proposed and who decided. The assistant changes
 * nothing by itself — a change runs only after an operator confirms it here, with that
 * operator's own rights, and everything is in the journal.
 */
const LIMIT = 20;
const { filters, page } = useQueryFilters({ tab: 'pending' });
const { can, operator } = useOperator();

const tabs = [
  { label: 'На подтверждение', value: 'pending', icon: 'i-lucide-hourglass' },
  { label: 'История действий', value: 'actions', icon: 'i-lucide-history' },
  { label: 'Журнал', value: 'journal', icon: 'i-lucide-scroll-text' },
  {
    label: 'Заявки на закупку',
    value: 'purchases',
    icon: 'i-lucide-clipboard-list',
  },
];

// Waiting for a decision: always loaded (the counter on the tab), refreshed every 10 s.
const {
  data: pending,
  refresh: refreshPending,
  error: pendingError,
  status: pendingStatus,
} = useAssistant<ActionList>('/actions', { status: 'pending', limit: 50 });
const timer = setInterval(() => void refreshPending(), 10_000);
onBeforeUnmount(() => clearInterval(timer));

const offset = computed(() => (page.value - 1) * LIMIT);
const { data: actions, refresh: refreshActions } = useAssistant<ActionList>(
  '/actions',
  () => ({ limit: LIMIT, offset: offset.value }),
);
const { data: journal, refresh: refreshJournal } = useAssistant<JournalList>(
  '/journal',
  () => ({ limit: LIMIT, offset: offset.value }),
);
const { data: purchases, refresh: refreshPurchases } =
  useAssistant<PurchaseRequestList>('/purchase-requests', () => ({
    limit: LIMIT,
    offset: offset.value,
  }));

function refreshAll() {
  void refreshPending();
  void refreshActions();
  void refreshJournal();
  void refreshPurchases();
}

const total = computed(
  () =>
    ({
      actions: actions.value?.total,
      journal: journal.value?.total,
      purchases: purchases.value?.total,
    })[filters.tab] ?? 0,
);

// ---- decisions -------------------------------------------------------------------------

const { decide, pending: deciding } = useAssistantDecision();
const toast = useToast();
const toReject = ref<AssistantAction | null>(null);
const rejectReason = ref('');

async function confirm(action: AssistantAction) {
  const result = await decide<AssistantAction>(action.id, 'confirm');
  if (result)
    toast.add(
      result.status === 'executed'
        ? {
            title: 'Подтверждено и выполнено',
            description: resultText(result),
            color: 'success',
            icon: 'i-lucide-circle-check',
          }
        : {
            title: 'Подтверждено, но не выполнено',
            description: result.error ?? undefined,
            color: 'error',
            icon: 'i-lucide-circle-alert',
          },
    );
  refreshAll();
}

async function reject() {
  if (!toReject.value) return;
  const result = await decide(toReject.value.id, 'reject', {
    reason: rejectReason.value.trim() || undefined,
  });
  if (result)
    toast.add({
      title: 'Отклонено',
      color: 'neutral',
      icon: 'i-lucide-x',
    });
  toReject.value = null;
  rejectReason.value = '';
  refreshAll();
}


// …
</script>

<template>
  <!-- … excerpt: the "waiting for a decision" tab -->
      <!-- Waiting for a decision -->
      <template v-if="filters.tab === 'pending'">
        <UAlert
          color="neutral"
          variant="subtle"
          icon="i-lucide-shield-check"
          title="Ассистент ничего не меняет сам"
          description="Он только предлагает: повторить выгрузку в 1С, создать заявку на закупку. Изменение выполнится после вашего подтверждения — с вашими правами в Hub, и попадёт в журнал. Неподтверждённое предложение истекает через 30 минут."
        />
        <p
          v-if="pending && !pending.items.length"
          class="text-sm text-muted py-8 text-center"
          data-testid="assistant-no-pending"
        >
          Нет предложений, ожидающих решения
        </p>
        <div class="grid gap-3">
          <UCard
            v-for="a in pending?.items ?? []"
            :key="a.id"
            data-testid="assistant-action"
          >
            <div class="flex flex-col gap-3 sm:flex-row sm:items-start">
              <div class="min-w-0 flex-1 space-y-1">
                <div class="flex flex-wrap items-center gap-2">
                  <UBadge
                    :label="TOOL_LABEL[a.tool] ?? a.tool"
                    color="warning"
                    variant="subtle"
                  />
                  <span class="text-xs text-muted"
                    >предложил {{ a.requested_by_email }} ·
                    {{ formatRelative(a.requested_at) }} · истекает
                    {{ formatRelative(a.expires_at) }}</span
                  >
                </div>
                <p class="text-sm" data-testid="assistant-action-summary">
                  {{ a.summary }}
                </p>
              </div>
              <div v-if="can('operator')" class="flex gap-2 shrink-0">
                <UButton
                  label="Подтвердить"
                  icon="i-lucide-check"
                  color="success"
                  :loading="deciding === a.id"
                  :disabled="!!deciding"
                  data-testid="assistant-confirm"
                  @click="confirm(a)"
                />
                <UButton
                  label="Отклонить"
                  icon="i-lucide-x"
                  color="neutral"
                  variant="outline"
                  :disabled="!!deciding"
                  data-testid="assistant-reject"
                  @click="toReject = a"
                />
              </div>
              <span v-else class="text-xs text-muted shrink-0"
                >Решение принимает оператор</span
              >
            </div>
          </UCard>
        </div>
      </template>
  <!-- … -->
</template>
