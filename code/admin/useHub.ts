import type { FetchError } from 'ofetch';

/** Reads from the Hub API (through this app's server) and refreshes when the query changes. */
export function useHub<T>(
  path: MaybeRefOrGetter<string>,
  query?: MaybeRefOrGetter<Record<string, unknown>>,
) {
  return useFetch<T>(() => `/api/hub${toValue(path)}`, {
    query: computed(() => clean(toValue(query) ?? {})),
    key: computed(
      () =>
        `hub:${toValue(path)}:${JSON.stringify(clean(toValue(query) ?? {}))}`,
    ),
    onResponseError({ response }) {
      if (response.status === 401) void sessionExpired();
    },
  });
}

/** A state-changing call with the CSRF header; shows a toast on success or failure. */
export function useHubAction() {
  const toast = useToast();
  const pending = ref(false);

  async function run<T>(
    method: 'POST' | 'PATCH' | 'DELETE',
    path: string,
    {
      body,
      success,
    }: { body?: Record<string, unknown>; success?: string } = {},
  ): Promise<T | undefined> {
    pending.value = true;
    try {
      const result = await $fetch<T>(`/api/hub${path}`, {
        method,
        body,
        headers: { 'x-admin-csrf': '1' },
      });
      if (success)
        toast.add({
          title: success,
          color: 'success',
          icon: 'i-lucide-circle-check',
        });
      // Nitro types `$fetch` by server route and unions in every route's response (the
      // files route returns bytes); the JSON proxy answers T.
      return result as T;
    } catch (error) {
      const e = error as FetchError<{
        statusMessage?: string;
        message?: string;
      }>;
      if (e.response?.status === 401) {
        await sessionExpired();
        return undefined;
      }
      toast.add({
        title:
          e.response?.status === 403 ? 'Недостаточно прав' : 'Не получилось',
        description: e.data?.statusMessage ?? e.data?.message ?? e.message,
        color: 'error',
        icon: 'i-lucide-circle-alert',
      });
      return undefined;
    } finally {
      pending.value = false;
    }
  }

  return { run, pending };
}

/** Drops empty filters ('', undefined, 'all') so URLs stay clean. */
function clean(query: Record<string, unknown>) {
  return Object.fromEntries(
    Object.entries(query).filter(
      ([, v]) => v !== '' && v !== undefined && v !== null && v !== 'all',
    ),
  );
}

/** The Hub refused the session (expired, ended by an admin): back to sign-in, with a reason. */
async function sessionExpired() {
  const { operator } = useOperator();
  operator.value = null;
  const route = useRoute();
  await navigateTo({
    path: '/login',
    query: { reason: 'expired', redirect: route.fullPath },
  });
}
