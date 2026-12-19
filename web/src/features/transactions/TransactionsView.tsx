import { NewTransactionRow } from "./NewTransactionRow";
import { TransactionsList, TransactionsListSkeleton } from "./TransactionsList";
import {
  TransactionsTable,
  TransactionsTableSkeleton,
} from "./TransactionsTable";
import type { AccountLabelFor, EditTarget, Transaction } from "./types";

type ListedTransactions = {
  isPending: boolean;
  transactions: Transaction[] | undefined;
  accountLabel: AccountLabelFor;
};

type DesktopTransactionsProps = ListedTransactions & {
  editRow: EditTarget | null;
  newRowKey: number | undefined;
  newRowAccountId: string | undefined;
  onEdit?: (target: EditTarget) => void;
  onEditorClose: () => void;
};

/** The desktop transactions table, with its inline new and edit rows. */
function DesktopTransactions({
  isPending,
  transactions,
  accountLabel,
  editRow,
  newRowKey,
  newRowAccountId,
  onEdit,
  onEditorClose,
}: DesktopTransactionsProps) {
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
            accountId={newRowAccountId}
            onClose={onEditorClose}
          />
        )
      }
    />
  );
}

/** The mobile transactions list. */
function MobileTransactions({
  isPending,
  transactions,
  accountLabel,
  onSelect,
}: ListedTransactions & {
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

/** Shows transactions as a list on mobile, or as a table on desktop and while a row is being edited. */
export function TransactionsView({
  isMobile,
  isEditingInRow,
  onSelect,
  ...props
}: DesktopTransactionsProps & {
  isMobile: boolean;
  isEditingInRow: boolean;
  onSelect: (transaction: Transaction) => void;
}) {
  if (isMobile && !isEditingInRow) {
    const { isPending, transactions, accountLabel } = props;
    return (
      <MobileTransactions
        isPending={isPending}
        transactions={transactions}
        accountLabel={accountLabel}
        onSelect={onSelect}
      />
    );
  }
  return <DesktopTransactions {...props} />;
}
