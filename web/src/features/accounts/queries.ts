import {
  keepPreviousData,
  queryOptions,
  useMutation,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import { ignoreNotFound } from "@/lib/api/errors";
import { toPage } from "@/lib/api/pagination";
import {
  ACCOUNTS_QUERY_KEY,
  invalidateAccountsAndTransactions,
} from "@/lib/api/query-keys";
import {
  createAccount,
  deleteAccount,
  listAccounts,
  listAllAccounts,
  updateAccount,
} from "./api";
import type { AccountUpdate } from "./types";

function invalidateAccounts(queryClient: QueryClient) {
  return queryClient.invalidateQueries({ queryKey: ACCOUNTS_QUERY_KEY });
}

export function accountsQuery(page: number) {
  return queryOptions({
    queryKey: [...ACCOUNTS_QUERY_KEY, page],
    queryFn: async () => toPage(await listAccounts(page), page),
    placeholderData: keepPreviousData,
  });
}

export function allAccountsQuery() {
  return queryOptions({
    queryKey: [...ACCOUNTS_QUERY_KEY, "all"],
    queryFn: async () => (await listAllAccounts()).results,
  });
}

export function useCreateAccount() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: createAccount,
    onSuccess: () => invalidateAccounts(queryClient),
  });
}

export function useUpdateAccount() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, changes }: { id: string; changes: AccountUpdate }) =>
      updateAccount(id, changes),
    onSettled: () => invalidateAccountsAndTransactions(queryClient),
  });
}

export function useDeleteAccount() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => ignoreNotFound(deleteAccount(id)),
    onSettled: () => {
      void invalidateAccounts(queryClient);
    },
  });
}
