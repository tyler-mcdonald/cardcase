import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { deleteTransaction } from "@/features/transactions/api";
import { ApiError, GENERIC_ERROR } from "@/lib/api/errors";
import { makeAccount } from "@tests/features/accounts/factories";
import { makePage } from "@tests/lib/api/factories";
import { mockMobileViewport } from "@tests/viewport";
import {
  latte,
  mockedListAllAccounts,
  mockedListTransactions,
  refund,
  renderPage,
} from "./helpers";

vi.mock("@/features/transactions/api");

vi.mock("@/features/accounts/api");

const mockedDeleteTransaction = vi.mocked(deleteTransaction);

beforeEach(() => {
  mockedListTransactions.mockResolvedValue(makePage([latte, refund]));
});

/** Opens the latte transaction's editor and asks to delete it; returns the confirmation dialog. */
async function startDelete(route = "/") {
  renderPage(route);
  fireEvent.click(await screen.findByText(latte.description));
  fireEvent.click(screen.getByRole("button", { name: "Delete" }));
  return screen.findByRole("dialog", { name: "Delete this transaction?" });
}

/** Confirms the delete in `dialog`. */
function confirmDelete(dialog: HTMLElement) {
  fireEvent.click(within(dialog).getByRole("button", { name: "Delete" }));
}

it("isn't offered when adding a transaction", async () => {
  mockedListAllAccounts.mockResolvedValue(makePage([]));
  renderPage();
  await screen.findByText(latte.description);

  fireEvent.click(screen.getByRole("button", { name: "Add transaction" }));

  expect(screen.queryByRole("button", { name: "Delete" })).toBeNull();
});

it("asks for confirmation before deleting", async () => {
  const dialog = await startDelete();

  expect(within(dialog).getByText("This can't be undone.")).toBeTruthy();
  expect(mockedDeleteTransaction).not.toHaveBeenCalled();
});

it("deletes the transaction and removes it from the table", async () => {
  mockedDeleteTransaction.mockResolvedValueOnce(undefined);
  const dialog = await startDelete();

  mockedListTransactions.mockResolvedValue(makePage([refund]));
  confirmDelete(dialog);

  await waitFor(() => expect(screen.queryByText(latte.description)).toBeNull());
  expect(mockedDeleteTransaction).toHaveBeenCalledWith(
    latte.account.id,
    latte.id,
  );
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
  expect(screen.getByText(refund.description)).toBeTruthy();
});

it("refreshes the account labels after deleting", async () => {
  mockedListAllAccounts.mockResolvedValue(
    makePage([
      makeAccount({ id: refund.account.id, name: "Amazon", balance: "10" }),
      makeAccount({ id: "other-id", name: "Amazon", balance: "20" }),
    ]),
  );
  mockedDeleteTransaction.mockResolvedValueOnce(undefined);
  const dialog = await startDelete();
  const refundRow = screen.getByText(refund.description).closest("tr")!;
  await within(refundRow).findByText("($10.00)");

  mockedListTransactions.mockResolvedValue(makePage([refund]));
  mockedListAllAccounts.mockResolvedValue(
    makePage([
      makeAccount({ id: refund.account.id, name: "Amazon", balance: "15" }),
      makeAccount({ id: "other-id", name: "Amazon", balance: "20" }),
    ]),
  );
  confirmDelete(dialog);

  await waitFor(() => expect(screen.queryByText(latte.description)).toBeNull());
  const updatedRow = screen.getByText(refund.description).closest("tr")!;
  expect(await within(updatedRow).findByText("($15.00)")).toBeTruthy();
});

it("returns to the editor when deleting is cancelled", async () => {
  const dialog = await startDelete();

  fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));

  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(screen.getByRole("button", { name: "Save" })).toBeTruthy();
  expect(mockedDeleteTransaction).not.toHaveBeenCalled();
});

it("returns to the first page after deleting the last transaction on a page", async () => {
  mockedListTransactions.mockImplementation(async ({ page }) => {
    if (page === 1) {
      return makePage([refund], { count: 2, hasNext: true });
    }
    if (mockedDeleteTransaction.mock.calls.length > 0) {
      throw new ApiError("Not found", { status: 404 });
    }
    return makePage([latte], { count: 2 });
  });
  mockedDeleteTransaction.mockResolvedValueOnce(undefined);
  const dialog = await startDelete("/?page=2");

  confirmDelete(dialog);

  expect(await screen.findByText(refund.description)).toBeTruthy();
  expect(screen.queryByText(latte.description)).toBeNull();
  expect(mockedListTransactions).toHaveBeenLastCalledWith({ page: 1 });
});

it("treats a transaction that's already gone as deleted", async () => {
  mockedDeleteTransaction.mockRejectedValueOnce(
    new ApiError("Not found", {
      status: 404,
      body: { detail: "Not found." },
    }),
  );
  const dialog = await startDelete();

  mockedListTransactions.mockResolvedValue(makePage([refund]));
  confirmDelete(dialog);

  await waitFor(() => expect(screen.queryByText(latte.description)).toBeNull());
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
});

it("shows an error in the dialog when deleting fails", async () => {
  mockedDeleteTransaction.mockRejectedValueOnce(
    new ApiError("Server error", { status: 500 }),
  );
  const dialog = await startDelete();

  confirmDelete(dialog);

  expect((await within(dialog).findByRole("alert")).textContent).toBe(
    GENERIC_ERROR,
  );
  expect(dialog.isConnected).toBe(true);
});

describe("on mobile", () => {
  beforeEach(() => {
    mockMobileViewport();
    mockedListAllAccounts.mockResolvedValue(makePage([]));
  });

  it("deletes the transaction after confirmation", async () => {
    mockedDeleteTransaction.mockResolvedValueOnce(undefined);
    const dialog = await startDelete();

    expect(mockedDeleteTransaction).not.toHaveBeenCalled();
    mockedListTransactions.mockResolvedValue(makePage([refund]));
    confirmDelete(dialog);

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(mockedDeleteTransaction).toHaveBeenCalledWith(
      latte.account.id,
      latte.id,
    );
    expect(screen.queryByText(latte.description)).toBeNull();
  });
});
