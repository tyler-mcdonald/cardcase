import { Button, Stack, Text, Title } from "@mantine/core";
import { AccountSelect } from "@/features/accounts/AccountSelect";
import { useAccountFilter } from "@/features/accounts/use-account-filter";
import { LoadErrorAlert } from "@/components/LoadErrorAlert";
import { Pager } from "@/components/Pager";
import { EditTransactionModal } from "@/features/transactions/EditTransactionModal";
import { NewTransactionModal } from "@/features/transactions/NewTransactionModal";
import { TransactionsView } from "@/features/transactions/TransactionsView";
import {
  transactionsQuery,
  useIsSavingTransaction,
} from "@/features/transactions/queries";
import { useTransactionEditor } from "@/features/transactions/use-transaction-editor";
import { useTransactionFilters } from "@/features/transactions/use-transaction-filters";
import { useIsMobile } from "@/lib/hooks/use-is-mobile";
import { usePageParam } from "@/lib/hooks/use-page-param";
import { usePaginatedQuery } from "@/lib/hooks/use-paginated-query";
import classes from "./TransactionsPage.module.css";

function isPageEmpty(
  transactions: unknown[] | undefined,
  isAddingRow: boolean,
): boolean {
  return transactions?.length === 0 && !isAddingRow;
}

// A filtered page waits for accounts so the new row can default to the filter.
function canAddTransaction({
  isLoaded,
  isFiltered,
  isAccountsPending,
  isSaving,
}: {
  isLoaded: boolean;
  isFiltered: boolean;
  isAccountsPending: boolean;
  isSaving: boolean;
}): boolean {
  return isLoaded && !(isFiltered && isAccountsPending) && !isSaving;
}

function EmptyTransactions({ filtered }: { filtered: boolean }) {
  return (
    <Text fw={600}>
      {filtered ? "No transactions for this account" : "No transactions yet."}
    </Text>
  );
}

export function TransactionsPage() {
  const { page, goToPage } = usePageParam();
  const isMobile = useIsMobile();
  const { filters, setFilters } = useTransactionFilters();
  const { data, loadError, isPending, isFetching, refetch } = usePaginatedQuery(
    (page) => transactionsQuery({ page, ...filters }),
  );
  const accountFilter = useAccountFilter({
    accountId: filters.account,
    onUnknown: () => setFilters({ account: undefined }, { replace: true }),
  });
  const isSaving = useIsSavingTransaction();
  const editor = useTransactionEditor({
    transactions: data?.items,
    accountFilter: filters.account,
    isMobile,
    isSaving,
  });
  const isAddEnabled = canAddTransaction({
    isLoaded: data !== undefined,
    isFiltered: filters.account !== undefined,
    isAccountsPending: accountFilter.isAccountsPending,
    isSaving,
  });
  const isEmpty = isPageEmpty(data?.items, editor.newRowKey !== undefined);
  const transactions = isEmpty ? undefined : data?.items;

  /** Sets or clears the account filter. */
  function filterByAccount(accountId: string | null) {
    setFilters({ account: accountId ?? undefined });
  }

  return (
    <Stack gap="lg">
      <div className={classes.toolbar}>
        <Title order={1} size="h2" className={classes.title}>
          Transactions
        </Title>
        <Button
          onClick={editor.openNew}
          disabled={!isAddEnabled}
          className={classes.add}
          h={{ base: 44, sm: "var(--button-height)" }}
        >
          Add transaction
        </Button>
        <AccountSelect
          aria-label="Filter by account"
          placeholder="All accounts"
          searchable
          clearable
          clearButtonProps={{ "aria-label": "Clear account filter" }}
          labels={accountFilter.labels}
          value={filters.account ?? null}
          onChange={filterByAccount}
          disabled={isSaving}
          className={classes.filter}
          maw={{ sm: 280 }}
        />
      </div>

      {loadError && (
        <LoadErrorAlert
          title="Couldn't load your transactions"
          error={loadError}
          retrying={isFetching}
          onRetry={() => refetch()}
        />
      )}

      {isEmpty && (
        <EmptyTransactions filtered={filters.account !== undefined} />
      )}

      <TransactionsView
        isMobile={isMobile}
        isEditingInRow={editor.isEditingInRow}
        isPending={isPending}
        transactions={transactions}
        accountLabel={accountFilter.accountLabel}
        editRow={editor.editRow}
        newRowKey={editor.newRowKey}
        newRowAccountId={accountFilter.knownAccountId}
        onEdit={editor.canEdit ? editor.openEditRow : undefined}
        onSelect={editor.openEditModal}
        onEditorClose={editor.close}
      />

      {editor.newModal && (
        <NewTransactionModal
          key={editor.newModal.key}
          accountId={accountFilter.knownAccountId}
          onClose={editor.close}
        />
      )}

      {editor.editedTransaction && (
        <EditTransactionModal
          key={editor.editedTransaction.id}
          transaction={editor.editedTransaction}
          accountLabel={accountFilter.accountLabel(
            editor.editedTransaction.account,
          )}
          onClose={editor.close}
        />
      )}

      {data && (
        <Pager
          total={data.totalPages}
          page={page}
          onChange={goToPage}
          disabled={isSaving}
        />
      )}
    </Stack>
  );
}
