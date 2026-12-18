import { renderHook, waitFor } from "@testing-library/react";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";
import {
  accountsQuery,
  useCreateAccount,
  useDeleteAccount,
  useUpdateAccount,
} from "@/features/accounts/queries";
import {
  createAccount,
  deleteAccount,
  updateAccount,
} from "@/features/accounts/api";
import { transactionsQuery } from "@/features/transactions/queries";
import { toPage } from "@/lib/api/pagination";
import { makeAccount } from "@tests/features/accounts/factories";
import { makeTransaction } from "@tests/features/transactions/factories";
import { makePage } from "@tests/lib/api/factories";
import { TestProviders } from "@tests/TestProviders";

vi.mock("@/features/accounts/api");

const ACCOUNTS_KEY = accountsQuery(1).queryKey;
const TRANSACTIONS_KEY = transactionsQuery({ page: 1 }).queryKey;

/** Renders a hook alongside the query client it uses. */
function renderWithQueryClient<T>(useHook: () => T) {
  return renderHook(
    () => ({ hook: useHook(), queryClient: useQueryClient() }),
    { wrapper: TestProviders },
  );
}

/** Caches a page of accounts and a page of transactions. */
function seedCaches(queryClient: QueryClient) {
  queryClient.setQueryData(ACCOUNTS_KEY, toPage(makePage([makeAccount()]), 1));
  queryClient.setQueryData(
    TRANSACTIONS_KEY,
    toPage(makePage([makeTransaction()]), 1),
  );
}

/** Whether the cached query is marked for refresh. */
function isInvalidated(queryClient: QueryClient, queryKey: readonly unknown[]) {
  return queryClient.getQueryState(queryKey)?.isInvalidated;
}

describe("account queries", () => {
  it("refreshes the accounts and transactions after creating an account", async () => {
    vi.mocked(createAccount).mockResolvedValueOnce(makeAccount());
    const { result } = renderWithQueryClient(useCreateAccount);
    const queryClient = result.current.queryClient;
    seedCaches(queryClient);

    result.current.hook.mutate({
      name: "Amazon",
      description: "",
      type: "gift_card",
      brand_domain: "",
      expires_on: null,
      initial_balance: "10.00",
    });

    await waitFor(() => expect(result.current.hook.isSuccess).toBe(true));
    expect(isInvalidated(queryClient, ACCOUNTS_KEY)).toBe(true);
    expect(isInvalidated(queryClient, TRANSACTIONS_KEY)).toBe(true);
  });

  it("refreshes the accounts and transactions after updating an account", async () => {
    vi.mocked(updateAccount).mockResolvedValueOnce(makeAccount());
    const { result } = renderWithQueryClient(useUpdateAccount);
    const queryClient = result.current.queryClient;
    seedCaches(queryClient);

    result.current.hook.mutate({ id: "1", changes: { name: "Amazon" } });

    await waitFor(() => expect(result.current.hook.isSuccess).toBe(true));
    expect(isInvalidated(queryClient, ACCOUNTS_KEY)).toBe(true);
    expect(isInvalidated(queryClient, TRANSACTIONS_KEY)).toBe(true);
  });

  it("refreshes the accounts and drops cached transactions after deleting an account", async () => {
    vi.mocked(deleteAccount).mockResolvedValueOnce(undefined);
    const { result } = renderWithQueryClient(useDeleteAccount);
    const queryClient = result.current.queryClient;
    seedCaches(queryClient);

    result.current.hook.mutate("1");

    await waitFor(() => expect(result.current.hook.isSuccess).toBe(true));
    expect(isInvalidated(queryClient, ACCOUNTS_KEY)).toBe(true);
    expect(queryClient.getQueryData(TRANSACTIONS_KEY)).toBeUndefined();
  });
});
