import {
  keepPreviousData,
  queryOptions,
  useIsMutating,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";
import { ignoreNotFound } from "@/lib/api/errors";
import { toPage } from "@/lib/api/pagination";
import {
  invalidateAccountsAndTransactions,
  TRANSACTIONS_QUERY_KEY,
} from "@/lib/api/query-keys";
import {
  createTransaction,
  deleteTransaction,
  listTransactions,
  updateTransaction,
} from "./api";
import type {
  TransactionInput,
  TransactionListParams,
  TransactionUpdate,
} from "./types";

const CREATE_TRANSACTION_MUTATION_KEY = [
  ...TRANSACTIONS_QUERY_KEY,
  "create",
] as const;
const UPDATE_TRANSACTION_MUTATION_KEY = [
  ...TRANSACTIONS_QUERY_KEY,
  "update",
] as const;
const DELETE_TRANSACTION_MUTATION_KEY = [
  ...TRANSACTIONS_QUERY_KEY,
  "delete",
] as const;

export function transactionsQuery(params: TransactionListParams) {
  return queryOptions({
    queryKey: [...TRANSACTIONS_QUERY_KEY, params],
    queryFn: async () => toPage(await listTransactions(params), params.page),
    placeholderData: keepPreviousData,
  });
}

export function useCreateTransaction() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: CREATE_TRANSACTION_MUTATION_KEY,
    mutationFn: ({
      accountId,
      input,
    }: {
      accountId: string;
      input: TransactionInput;
    }) => createTransaction(accountId, input),
    onSuccess: () => invalidateAccountsAndTransactions(queryClient),
  });
}

export function useUpdateTransaction() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: UPDATE_TRANSACTION_MUTATION_KEY,
    mutationFn: ({
      accountId,
      id,
      changes,
    }: {
      accountId: string;
      id: string;
      changes: TransactionUpdate;
    }) => updateTransaction(accountId, id, changes),
    onSuccess: () => invalidateAccountsAndTransactions(queryClient),
  });
}

export function useDeleteTransaction() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: DELETE_TRANSACTION_MUTATION_KEY,
    mutationFn: ({ accountId, id }: { accountId: string; id: string }) =>
      ignoreNotFound(deleteTransaction(accountId, id)),
    onSuccess: () => invalidateAccountsAndTransactions(queryClient),
  });
}

export function useIsSavingTransaction() {
  return useIsMutating({ mutationKey: TRANSACTIONS_QUERY_KEY }) > 0;
}
