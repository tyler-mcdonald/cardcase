import type { QueryClient } from "@tanstack/react-query";

export const ACCOUNTS_QUERY_KEY = ["accounts"] as const;
export const TRANSACTIONS_QUERY_KEY = ["transactions"] as const;

/** Refreshes the accounts and transactions caches, which every account or transaction write affects. */
export function invalidateAccountsAndTransactions(queryClient: QueryClient) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: ACCOUNTS_QUERY_KEY }),
    queryClient.invalidateQueries({ queryKey: TRANSACTIONS_QUERY_KEY }),
  ]);
}
