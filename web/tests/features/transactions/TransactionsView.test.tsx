import { screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { TransactionsView } from "@/features/transactions/TransactionsView";
import { makeTransaction } from "@tests/features/transactions/factories";
import { renderWithProviders } from "@tests/render";

type Props = Parameters<typeof TransactionsView>[0];

const defaultProps: Props = {
  isMobile: false,
  isEditingInRow: false,
  isPending: false,
  transactions: [makeTransaction({ description: "Headphones" })],
  accountLabel: (account) => ({ name: account.name }),
  editRow: null,
  newRowKey: undefined,
  newRowAccountId: undefined,
  onSelect: vi.fn(),
  onEditorClose: vi.fn(),
};

/** Renders the view with defaults for a loaded desktop page. */
function renderView(overrides: Partial<Props> = {}) {
  return renderWithProviders(
    <TransactionsView {...defaultProps} {...overrides} />,
  );
}

describe("TransactionsView", () => {
  it("shows a table on desktop", () => {
    renderView();

    screen.getByRole("table");
  });

  it("shows a list on mobile", () => {
    renderView({ isMobile: true });

    expect(screen.queryByRole("table")).toBeNull();
    screen.getByRole("button", { name: /Headphones/ });
  });

  it("keeps the table on mobile while a row is being edited", () => {
    renderView({ isMobile: true, isEditingInRow: true });

    screen.getByRole("table");
  });

  it("shows nothing once loaded without transactions", () => {
    renderView({ transactions: undefined });

    expect(screen.queryByRole("table")).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
  });
});
