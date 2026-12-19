import { useEffect, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button, Stack, Text, Title } from "@mantine/core";
import { AccountSelect } from "@/features/accounts/AccountSelect";
import { hasAccount } from "@/features/accounts/lookup";
import { allAccountsQuery } from "@/features/accounts/queries";
import type { Account } from "@/features/accounts/types";
import { accountLabeler, accountLabels } from "@/features/accounts/labels";
import { LoadErrorAlert } from "@/components/LoadErrorAlert";
import { Pager } from "@/components/Pager";
import { EditTransactionModal } from "@/features/transactions/EditTransactionModal";
import { NewTransactionModal } from "@/features/transactions/NewTransactionModal";
import { NewTransactionRow } from "@/features/transactions/NewTransactionRow";
import {
  TransactionsList,
  TransactionsListSkeleton,
} from "@/features/transactions/TransactionsList";
import {
  TransactionsTable,
  TransactionsTableSkeleton,
} from "@/features/transactions/TransactionsTable";
import {
  transactionsQuery,
  useIsSavingTransaction,
} from "@/features/transactions/queries";
import type {
  AccountLabelFor,
  EditTarget,
  Transaction,
} from "@/features/transactions/types";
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

// True when the accounts have loaded and `id` isn't one of them, e.g. a stale
// link to a deleted account.
function isUnknownAccount(
  accounts: Account[] | undefined,
  id: string | undefined,
): boolean {
  return (
    accounts !== undefined && id !== undefined && !hasAccount(accounts, id)
  );
}

// The filtered account's id, once it's confirmed to be one of the user's
// accounts; new transactions default to it.
function knownAccountId(
  accounts: Account[] | undefined,
  id: string | undefined,
): string | undefined {
  return accounts && id && hasAccount(accounts, id) ? id : undefined;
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

/** The desktop transactions table, with its inline new and edit rows. */
function DesktopTransactions({
  isPending,
  transactions,
  accountLabel,
  editRow,
  newRowKey,
  filteredAccountId,
  onEdit,
  onEditorClose,
}: {
  isPending: boolean;
  transactions: Transaction[] | undefined;
  accountLabel: AccountLabelFor;
  editRow: EditTarget | null;
  newRowKey: number | undefined;
  filteredAccountId: string | undefined;
  onEdit?: (target: EditTarget) => void;
  onEditorClose: () => void;
}) {
  if (isPending) {
    return <TransactionsTableSkeleton />;
  }
  if (!transactions) {
    return null;
  }
  return (
    <TransactionsTable
      transactions={transactions}
      accountLabel={accountLabel}
      editTarget={editRow}
      onEdit={onEdit}
      onEditClose={onEditorClose}
      newRow={
        newRowKey !== undefined && (
          <NewTransactionRow
            key={newRowKey}
            accountId={filteredAccountId}
            onClose={onEditorClose}
          />
        )
      }
    />
  );
}

function MobileTransactions({
  isPending,
  transactions,
  accountLabel,
  onSelect,
}: {
  isPending: boolean;
  transactions: Transaction[] | undefined;
  accountLabel: AccountLabelFor;
  onSelect: (transaction: Transaction) => void;
}) {
  if (isPending) {
    return <TransactionsListSkeleton />;
  }
  if (!transactions) {
    return null;
  }
  return (
    <TransactionsList
      transactions={transactions}
      accountLabel={accountLabel}
      onSelect={onSelect}
    />
  );
}

export function TransactionsPage() {
  const { page, goToPage } = usePageParam();
  const isMobile = useIsMobile();
  const { filters, setFilters } = useTransactionFilters();
  const { data, loadError, isPending, isFetching, refetch } = usePaginatedQuery(
    (page) => transactionsQuery({ page, ...filters }),
  );
  const {
    data: accounts,
    isPending: isAccountsPending,
    isSuccess: isAccountsLoaded,
    isFetching: isAccountsFetching,
  } = useQuery(allAccountsQuery());
  const labels = useMemo(() => accounts && accountLabels(accounts), [accounts]);
  const accountLabel = useMemo(() => accountLabeler(labels), [labels]);
  const filteredAccountId = knownAccountId(accounts, filters.account);
  // Only a settled, successful fetch can rule the filter out: cached accounts
  // shown during a refetch may predate the filtered account.
  const isFilterUnknown =
    isAccountsLoaded &&
    !isAccountsFetching &&
    isUnknownAccount(accounts, filters.account);
  useEffect(() => {
    if (isFilterUnknown) {
      setFilters({ account: undefined }, { replace: true });
    }
  }, [isFilterUnknown, setFilters]);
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
    isAccountsPending,
    isSaving,
  });
  const isEmpty = isPageEmpty(data?.items, editor.newRowKey !== undefined);
  const transactions = isEmpty ? undefined : data?.items;
  const showList = isMobile && !editor.isEditingInRow;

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
          labels={labels}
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

      {showList ? (
        <MobileTransactions
          isPending={isPending}
          transactions={transactions}
          accountLabel={accountLabel}
          onSelect={editor.openEditModal}
        />
      ) : (
        <DesktopTransactions
          isPending={isPending}
          transactions={transactions}
          accountLabel={accountLabel}
          editRow={editor.editRow}
          newRowKey={editor.newRowKey}
          filteredAccountId={filteredAccountId}
          onEdit={editor.canEdit ? editor.openEditRow : undefined}
          onEditorClose={editor.close}
        />
      )}

      {editor.newModal && (
        <NewTransactionModal
          key={editor.newModal.key}
          accountId={filteredAccountId}
          onClose={editor.close}
        />
      )}

      {editor.editedTransaction && (
        <EditTransactionModal
          key={editor.editedTransaction.id}
          transaction={editor.editedTransaction}
          accountLabel={accountLabel(editor.editedTransaction.account)}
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
