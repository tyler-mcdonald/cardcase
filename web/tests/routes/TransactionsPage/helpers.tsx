import { act, fireEvent, screen } from "@testing-library/react";
import { vi } from "vitest";
import { TransactionsPage } from "@/routes/TransactionsPage";
import { listAllAccounts } from "@/features/accounts/api";
import {
  createTransaction,
  deleteTransaction,
  listTransactions,
  updateTransaction,
} from "@/features/transactions/api";
import { makeAccount } from "@tests/features/accounts/factories";
import { makeTransaction } from "@tests/features/transactions/factories";
import { renderWithProviders } from "@tests/render";

export const mockedListTransactions = vi.mocked(listTransactions);
export const mockedCreateTransaction = vi.mocked(createTransaction);
export const mockedUpdateTransaction = vi.mocked(updateTransaction);
export const mockedDeleteTransaction = vi.mocked(deleteTransaction);
export const mockedListAllAccounts = vi.mocked(listAllAccounts);

export const latte = makeTransaction({
  id: "latte-id",
  account: { id: "starbucks-id", name: "Starbucks", type: "gift_card" },
  amount: "-4.75",
  description: "Latte",
  occurred_on: "2026-09-28",
});

export const refund = makeTransaction({
  id: "refund-id",
  account: { id: "delta-id", name: "Delta", type: "flight_credit" },
  amount: "150.00",
  description: "Refund",
  occurred_on: "2026-09-27",
});

export const starbucksAccount = makeAccount({
  id: "starbucks-id",
  name: "Starbucks",
});

export const deltaAccount = makeAccount({ id: "delta-id", name: "Delta" });

export const COLUMN_HEADERS = [
  "Date",
  "Account",
  "Description",
  "Outflow",
  "Inflow",
];

/** Renders the transactions page at `route`. */
export function renderPage(route = "/") {
  return renderWithProviders(<TransactionsPage />, { route });
}

/** Clicks the open editor's Save button. */
export function save() {
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
}

/** Clicks the page heading, outside any open editor. */
export function clickOutside() {
  fireEvent.click(screen.getByRole("heading", { name: "Transactions" }));
}

/** Lets the click that opened an editor finish, so a later click counts as outside it. */
export async function finishOpeningClick() {
  await act(() => new Promise((resolve) => setTimeout(resolve)));
}

/** The table's column header texts. */
export function columnHeaders() {
  return screen
    .getAllByRole("columnheader")
    .map((header) => header.textContent);
}

/** The number of columns a table row's cells span. */
export function columnSpan(row: HTMLTableRowElement) {
  return Array.from(row.cells).reduce((span, cell) => span + cell.colSpan, 0);
}
