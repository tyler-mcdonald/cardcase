import type { Account, AccountLabel } from "@/features/accounts/types";
import type { PageParams } from "@/lib/api/types";

export type Transaction = {
  id: string;
  account: Pick<Account, "id" | "name" | "type">;
  amount: string;
  description: string;
  occurred_on: string;
  created_at: string;
  updated_at: string;
};

export type TransactionInput = Pick<
  Transaction,
  "amount" | "description" | "occurred_on"
>;

export type AccountLabelFor = (account: Transaction["account"]) => AccountLabel;

export type TransactionUpdate = Partial<TransactionInput>;

export type TransactionFilters = {
  account?: string;
};

export type TransactionListParams = PageParams & TransactionFilters;

export type TransactionField =
  "accountId" | "occurredOn" | "description" | "outflow" | "inflow";

export type EditTarget = { id: string; focusField: TransactionField };
