import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { focusManager } from "@tanstack/react-query";
import { Link, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TransactionsPage } from "@/routes/TransactionsPage";
import { listAllAccounts } from "@/features/accounts/api";
import {
  createTransaction,
  deleteTransaction,
  listTransactions,
  updateTransaction,
} from "@/features/transactions/api";
import { ApiError, GENERIC_ERROR } from "@/lib/api/errors";
import { makeAccount } from "@tests/features/accounts/factories";
import { makeTransaction } from "@tests/features/transactions/factories";
import { makePage } from "@tests/lib/api/factories";
import { LocationDisplay } from "@tests/LocationDisplay";
import { renderWithProviders } from "@tests/render";
import {
  mockMobileViewport,
  resizeToDesktopViewport,
  resizeToMobileViewport,
} from "@tests/viewport";

vi.mock("@/features/transactions/api");

vi.mock("@/features/accounts/api");

const mockedListTransactions = vi.mocked(listTransactions);
const mockedCreateTransaction = vi.mocked(createTransaction);
const mockedUpdateTransaction = vi.mocked(updateTransaction);
const mockedDeleteTransaction = vi.mocked(deleteTransaction);
const mockedListAllAccounts = vi.mocked(listAllAccounts);

function renderPage(route = "/") {
  return renderWithProviders(<TransactionsPage />, { route });
}

function save() {
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
}

function clickOutside() {
  fireEvent.click(screen.getByRole("heading", { name: "Transactions" }));
}

async function finishOpeningClick() {
  await act(() => new Promise((resolve) => setTimeout(resolve)));
}

const COLUMN_HEADERS = ["Date", "Account", "Description", "Outflow", "Inflow"];

function columnHeaders() {
  return screen
    .getAllByRole("columnheader")
    .map((header) => header.textContent);
}

function columnSpan(row: HTMLTableRowElement) {
  return Array.from(row.cells).reduce((span, cell) => span + cell.colSpan, 0);
}

it("shows the transaction columns", async () => {
  mockedListTransactions.mockResolvedValueOnce(
    makePage([makeTransaction({ description: "Groceries" })]),
  );

  renderPage();

  await screen.findByText("Groceries");
  expect(columnHeaders()).toEqual(COLUMN_HEADERS);
});

it("shows a loading skeleton that spans every column", () => {
  mockedListTransactions.mockReturnValueOnce(new Promise(() => {}));

  renderPage();

  expect(columnHeaders()).toEqual(COLUMN_HEADERS);
  const [, ...skeletonRows] = screen.getAllByRole<HTMLTableRowElement>("row");
  expect(skeletonRows.length).toBeGreaterThan(0);
  for (const row of skeletonRows) {
    expect(columnSpan(row)).toBe(COLUMN_HEADERS.length);
  }
});

it("shows each transaction's date, account, description, and amount", async () => {
  mockedListTransactions.mockResolvedValueOnce(
    makePage([
      makeTransaction({
        id: "1",
        account: { id: "a", name: "Starbucks", type: "gift_card" },
        amount: "-4.75",
        description: "Latte",
        occurred_on: "2026-09-28",
      }),
      makeTransaction({
        id: "2",
        account: { id: "b", name: "Delta", type: "flight_credit" },
        amount: "150.00",
        description: "Refund",
        occurred_on: "2026-09-27",
      }),
    ]),
  );

  renderPage();

  const latteRow = (await screen.findByText("Latte")).closest("tr")!;
  const refundRow = screen.getByText("Refund").closest("tr")!;
  const cells = (row: HTMLElement) =>
    within(row)
      .getAllByRole("cell")
      .map((cell) => cell.textContent);

  expect(cells(latteRow)).toEqual([
    "Sep 28, 2026",
    "Starbucks",
    "Latte",
    "$4.75",
    "",
  ]);
  expect(cells(refundRow)).toEqual([
    "Sep 27, 2026",
    "Delta",
    "Refund",
    "",
    "$150.00",
  ]);
  expect(mockedListTransactions).toHaveBeenCalledWith({ page: 1 });
  expect(screen.queryByRole("button", { name: "2" })).toBeNull();
});

it("labels each transaction's account from the account list", async () => {
  mockedListTransactions.mockResolvedValueOnce(
    makePage([
      makeTransaction({
        description: "Latte",
        account: { id: "a", name: "Starbucks", type: "gift_card" },
      }),
    ]),
  );
  mockedListAllAccounts.mockResolvedValueOnce(
    makePage([makeAccount({ id: "a", name: "Starbucks Reserve" })]),
  );

  renderPage();

  const latteRow = (await screen.findByText("Latte")).closest("tr")!;
  expect(await within(latteRow).findByText("Starbucks Reserve")).toBeTruthy();
});

it("distinguishes accounts that share a name in the table", async () => {
  const description = "Chase Visa companion credit from Feb trip";
  mockedListTransactions.mockResolvedValueOnce(
    makePage([
      makeTransaction({
        id: "1",
        description: "Change fee",
        account: { id: "a", name: "Southwest", type: "flight_credit" },
      }),
      makeTransaction({
        id: "2",
        description: "Carry-on bag",
        account: { id: "b", name: "Southwest", type: "flight_credit" },
      }),
    ]),
  );
  mockedListAllAccounts.mockResolvedValueOnce(
    makePage([
      makeAccount({ id: "a", name: "Southwest", description }),
      makeAccount({ id: "b", name: "Southwest", expires_on: "2027-03-14" }),
    ]),
  );

  renderPage();

  const feeRow = (await screen.findByText("Change fee")).closest("tr")!;
  const bagRow = screen.getByText("Carry-on bag").closest("tr")!;
  const feeLabel = await within(feeRow).findByText(
    "(Chase Visa companion credit fr…)",
  );
  expect(feeLabel.parentElement!.textContent).toBe(
    "Southwest (Chase Visa companion credit fr…)",
  );
  expect(feeLabel.parentElement!.getAttribute("title")).toBe(description);
  expect(within(bagRow).getByText("Southwest").textContent).toBe("Southwest");
});

it("shows an empty message when there are no transactions", async () => {
  mockedListTransactions.mockResolvedValueOnce(makePage([]));

  renderPage();

  expect(await screen.findByText("No transactions yet.")).toBeTruthy();
  expect(screen.queryByRole("table")).toBeNull();
});

it("shows an error state and can retry", async () => {
  mockedListTransactions.mockRejectedValueOnce(new Error("network down"));

  renderPage();

  expect(
    await screen.findByText("Couldn't load your transactions"),
  ).toBeTruthy();

  mockedListTransactions.mockResolvedValueOnce(
    makePage([makeTransaction({ description: "Groceries" })]),
  );
  fireEvent.click(screen.getByRole("button", { name: /try again/i }));

  expect(await screen.findByText("Groceries")).toBeTruthy();
});

it("disables adding a transaction until the list has loaded", async () => {
  mockedListTransactions.mockReturnValueOnce(new Promise(() => {}));
  renderPage();

  expect(
    screen
      .getByRole("button", { name: "Add transaction" })
      .hasAttribute("disabled"),
  ).toBe(true);
});

it("paginates through the transactions", async () => {
  mockedListTransactions
    .mockResolvedValueOnce(
      makePage([makeTransaction({ description: "Groceries" })], {
        count: 3,
        hasNext: true,
      }),
    )
    .mockResolvedValueOnce(
      makePage([makeTransaction({ id: "2", description: "Movies" })], {
        count: 3,
      }),
    );

  renderPage();

  expect(await screen.findByText("Groceries")).toBeTruthy();
  expect(screen.getByRole("button", { name: "3" })).toBeTruthy();

  fireEvent.click(screen.getByRole("button", { name: "2" }));

  expect(await screen.findByText("Movies")).toBeTruthy();
  expect(mockedListTransactions).toHaveBeenLastCalledWith({ page: 2 });
});

it("falls back to the first page when the requested page doesn't exist", async () => {
  mockedListTransactions
    .mockRejectedValueOnce(new ApiError("Not found", { status: 404 }))
    .mockResolvedValueOnce(
      makePage([makeTransaction({ description: "Groceries" })]),
    );

  renderPage("/?page=9");

  expect(await screen.findByText("Groceries")).toBeTruthy();
  expect(mockedListTransactions).toHaveBeenNthCalledWith(1, { page: 9 });
  expect(mockedListTransactions).toHaveBeenLastCalledWith({ page: 1 });
  expect(screen.queryByText("Couldn't load your transactions")).toBeNull();
});

describe("adding a transaction", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 8, 30, 12));
    mockedListTransactions.mockResolvedValue(
      makePage([makeTransaction({ description: "Groceries" })]),
    );
    mockedListAllAccounts.mockResolvedValue(
      makePage([
        makeAccount({ id: "starbucks-id", name: "Starbucks" }),
        makeAccount({ id: "delta-id", name: "Delta" }),
      ]),
    );
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  async function openNewTransactionForm() {
    renderPage();
    await screen.findByText("Groceries");
    fireEvent.click(screen.getByRole("button", { name: "Add transaction" }));
  }

  async function chooseAccount(name: string) {
    fireEvent.click(screen.getByRole("combobox", { name: "Account" }));
    fireEvent.click(await screen.findByRole("option", { name }));
  }

  function enterOutflow(amount: string) {
    fireEvent.change(screen.getByRole("textbox", { name: "Outflow" }), {
      target: { value: amount },
    });
  }

  it("lays the editor out across every column", async () => {
    await openNewTransactionForm();

    const editorRow = screen
      .getByRole("textbox", { name: "Description" })
      .closest("tr")!;
    const actionsRow = screen
      .getByRole("button", { name: "Save" })
      .closest("tr")!;
    expect(columnSpan(editorRow)).toBe(COLUMN_HEADERS.length);
    expect(columnSpan(actionsRow)).toBe(COLUMN_HEADERS.length);
  });

  it("saves an outflow as a negative amount", async () => {
    mockedCreateTransaction.mockResolvedValueOnce(makeTransaction());
    await openNewTransactionForm();

    await chooseAccount("Starbucks");
    enterOutflow("4.75");
    save();

    await waitFor(() =>
      expect(mockedCreateTransaction).toHaveBeenCalledWith("starbucks-id", {
        amount: "-4.75",
        description: "",
        occurred_on: "2026-09-30",
      }),
    );
  });

  it("trims the description", async () => {
    mockedCreateTransaction.mockResolvedValueOnce(makeTransaction());
    await openNewTransactionForm();

    await chooseAccount("Starbucks");
    fireEvent.change(screen.getByRole("textbox", { name: "Description" }), {
      target: { value: "  Latte  " },
    });
    enterOutflow("4.75");
    save();

    await waitFor(() =>
      expect(mockedCreateTransaction).toHaveBeenCalledWith(
        "starbucks-id",
        expect.objectContaining({ description: "Latte" }),
      ),
    );
  });

  it("closes and refreshes the list after saving", async () => {
    mockedCreateTransaction.mockResolvedValueOnce(makeTransaction());
    await openNewTransactionForm();

    await chooseAccount("Starbucks");
    enterOutflow("4.75");
    mockedListTransactions.mockResolvedValueOnce(
      makePage([makeTransaction({ id: "2", description: "Latte" })]),
    );
    save();

    expect(await screen.findByText("Latte")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
  });

  it("refreshes the account labels after saving", async () => {
    const account = { id: "a", name: "Starbucks", type: "gift_card" } as const;
    mockedListAllAccounts.mockResolvedValue(
      makePage([
        makeAccount({ ...account, balance: "10.00" }),
        makeAccount({ id: "b", name: "Starbucks", balance: "20.00" }),
      ]),
    );
    mockedCreateTransaction.mockResolvedValueOnce(makeTransaction());
    await openNewTransactionForm();

    await chooseAccount("Starbucks ($10.00)");
    enterOutflow("4.75");
    mockedListTransactions.mockResolvedValue(
      makePage([makeTransaction({ id: "2", description: "Latte", account })]),
    );
    mockedListAllAccounts.mockResolvedValue(
      makePage([
        makeAccount({ ...account, balance: "5.25" }),
        makeAccount({ id: "b", name: "Starbucks", balance: "20.00" }),
      ]),
    );
    save();

    const latteRow = (await screen.findByText("Latte")).closest("tr")!;
    expect(await within(latteRow).findByText("($5.25)")).toBeTruthy();
  });

  it("saves an inflow as a positive amount", async () => {
    mockedCreateTransaction.mockResolvedValueOnce(makeTransaction());
    await openNewTransactionForm();

    await chooseAccount("Delta");
    fireEvent.change(screen.getByRole("textbox", { name: "Inflow" }), {
      target: { value: "150" },
    });
    save();

    await waitFor(() =>
      expect(mockedCreateTransaction).toHaveBeenCalledWith("delta-id", {
        amount: "150.00",
        description: "",
        occurred_on: "2026-09-30",
      }),
    );
  });

  it("saves when Enter is pressed", async () => {
    mockedCreateTransaction.mockResolvedValueOnce(makeTransaction());
    await openNewTransactionForm();

    await chooseAccount("Delta");
    const inflow = screen.getByRole("textbox", { name: "Inflow" });
    fireEvent.change(inflow, { target: { value: "150" } });
    fireEvent.keyDown(inflow, { key: "Enter" });

    await waitFor(() => expect(mockedCreateTransaction).toHaveBeenCalled());
  });

  it("clears the other amount when one is entered", async () => {
    await openNewTransactionForm();

    const outflow = screen.getByRole("textbox", { name: "Outflow" });
    const inflow = screen.getByRole("textbox", { name: "Inflow" });
    fireEvent.change(outflow, { target: { value: "10" } });
    fireEvent.change(inflow, { target: { value: "20" } });

    expect((outflow as HTMLInputElement).value).toBe("");
    expect((inflow as HTMLInputElement).value).toBe("$20");
  });

  it("formats an amount when it loses focus", async () => {
    await openNewTransactionForm();

    const outflow = screen.getByRole("textbox", { name: "Outflow" });
    fireEvent.change(outflow, { target: { value: "4.5" } });
    expect((outflow as HTMLInputElement).value).toBe("$4.5");
    fireEvent.blur(outflow);

    expect((outflow as HTMLInputElement).value).toBe("$4.50");
  });

  it("opens the account dropdown when tabbed into and closes it when tabbing away", async () => {
    await openNewTransactionForm();

    const account = screen.getByRole("combobox", { name: "Account" });
    act(() => account.focus());
    fireEvent.keyUp(account, { key: "Tab" });
    await screen.findByRole("option", { name: "Starbucks" });
    fireEvent.blur(account);

    await waitFor(() =>
      expect(screen.queryByRole("option", { name: "Starbucks" })).toBeNull(),
    );
  });

  it("requires an account", async () => {
    await openNewTransactionForm();

    enterOutflow("5");
    save();

    expect((await screen.findByRole("alert")).textContent).toBe(
      "Account is required",
    );
    expect(
      screen
        .getByRole("combobox", { name: "Account" })
        .getAttribute("aria-invalid"),
    ).toBe("true");
    expect(mockedCreateTransaction).not.toHaveBeenCalled();
  });

  it("requires a date", async () => {
    await openNewTransactionForm();

    await chooseAccount("Starbucks");
    enterOutflow("5");
    const date = screen.getByRole("textbox", { name: "Date" });
    fireEvent.change(date, { target: { value: "" } });
    fireEvent.blur(date);
    save();

    expect((await screen.findByRole("alert")).textContent).toBe(
      "Date is required",
    );
    expect(mockedCreateTransaction).not.toHaveBeenCalled();
  });

  it("requires an outflow or an inflow", async () => {
    await openNewTransactionForm();

    await chooseAccount("Starbucks");
    save();

    expect((await screen.findByRole("alert")).textContent).toBe(
      "Enter either an outflow or an inflow",
    );
    expect(mockedCreateTransaction).not.toHaveBeenCalled();
  });

  it("shows an error and stays open when saving fails", async () => {
    mockedCreateTransaction.mockRejectedValueOnce(
      new ApiError("Request failed (500)", { status: 500 }),
    );
    await openNewTransactionForm();

    await chooseAccount("Starbucks");
    enterOutflow("5");
    save();

    expect((await screen.findByRole("alert")).textContent).toBe(GENERIC_ERROR);
    expect(screen.getByRole("button", { name: "Save" })).toBeTruthy();
  });

  it("focuses the date when opened", async () => {
    await openNewTransactionForm();

    expect(document.activeElement).toBe(
      screen.getByRole("textbox", { name: "Date" }),
    );
  });

  it("discards unsaved changes when opened again", async () => {
    await openNewTransactionForm();

    fireEvent.change(screen.getByRole("textbox", { name: "Description" }), {
      target: { value: "Latte" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add transaction" }));

    expect(
      (screen.getByRole("textbox", { name: "Description" }) as HTMLInputElement)
        .value,
    ).toBe("");
  });

  it("can't be reopened while a save is pending", async () => {
    mockedCreateTransaction.mockReturnValueOnce(new Promise(() => {}));
    await openNewTransactionForm();

    await chooseAccount("Starbucks");
    enterOutflow("5");
    save();

    await waitFor(() =>
      expect(
        screen
          .getByRole("button", { name: "Add transaction" })
          .hasAttribute("disabled"),
      ).toBe(true),
    );
  });

  it("closes without saving on cancel", async () => {
    await openNewTransactionForm();

    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

    expect(screen.queryByRole("textbox", { name: "Description" })).toBeNull();
    expect(mockedCreateTransaction).not.toHaveBeenCalled();
  });

  it("closes without saving when clicking outside", async () => {
    await openNewTransactionForm();

    fireEvent.click(screen.getByRole("combobox", { name: "Account" }));
    const option = await screen.findByRole("option", { name: "Starbucks" });
    fireEvent.mouseDown(option);
    fireEvent.click(option);
    expect(screen.getByRole("textbox", { name: "Description" })).toBeTruthy();

    await finishOpeningClick();
    clickOutside();

    expect(screen.queryByRole("textbox", { name: "Description" })).toBeNull();
    expect(mockedCreateTransaction).not.toHaveBeenCalled();
  });

  it("stays open through the click that opened it", async () => {
    await openNewTransactionForm();

    clickOutside();

    expect(screen.getByRole("textbox", { name: "Description" })).toBeTruthy();
  });

  it("closes without saving when Escape is pressed", async () => {
    await openNewTransactionForm();

    const description = screen.getByRole("textbox", { name: "Description" });
    act(() => description.focus());
    fireEvent.keyDown(description, { key: "Escape" });

    expect(screen.queryByRole("textbox", { name: "Description" })).toBeNull();
    expect(mockedCreateTransaction).not.toHaveBeenCalled();
  });

  it("only closes the account dropdown when Escape is pressed in it", async () => {
    await openNewTransactionForm();

    const account = screen.getByRole("combobox", { name: "Account" });
    fireEvent.click(account);
    await screen.findByRole("option", { name: "Starbucks" });
    fireEvent.keyDown(account, { key: "Escape" });

    expect(screen.getByRole("textbox", { name: "Description" })).toBeTruthy();
  });

  it("only closes the calendar when Escape is pressed in the date", async () => {
    await openNewTransactionForm();

    fireEvent.keyDown(screen.getByRole("textbox", { name: "Date" }), {
      key: "Escape",
    });

    expect(screen.getByRole("textbox", { name: "Description" })).toBeTruthy();
  });

  it("opens in place of the empty state", async () => {
    mockedListTransactions.mockResolvedValueOnce(makePage([]));
    renderPage();
    await screen.findByText("No transactions yet.");

    fireEvent.click(screen.getByRole("button", { name: "Add transaction" }));

    expect(screen.queryByText("No transactions yet.")).toBeNull();
    expect(screen.getByRole("textbox", { name: "Description" })).toBeTruthy();
  });
});

describe("editing a transaction", () => {
  const latte = makeTransaction({
    id: "latte-id",
    account: { id: "starbucks-id", name: "Starbucks", type: "gift_card" },
    amount: "-4.75",
    description: "Latte",
    occurred_on: "2026-09-28",
  });
  const refund = makeTransaction({
    id: "refund-id",
    account: { id: "delta-id", name: "Delta", type: "flight_credit" },
    amount: "150.00",
    description: "Refund",
    occurred_on: "2026-09-27",
  });

  beforeEach(() => {
    mockedListTransactions.mockResolvedValue(makePage([latte, refund]));
    mockedListAllAccounts.mockResolvedValue(makePage([]));
  });

  async function openEditor(description: string) {
    renderPage();
    fireEvent.click(await screen.findByText(description));
  }

  function inputValue(name: string) {
    return (screen.getByRole("textbox", { name }) as HTMLInputElement).value;
  }

  it("prefills an outflow with the transaction's values", async () => {
    await openEditor(latte.description);

    expect(inputValue("Date")).toBe("Sep 28, 2026");
    expect(inputValue("Description")).toBe(latte.description);
    expect(inputValue("Outflow")).toBe("$4.75");
    expect(inputValue("Inflow")).toBe("");
  });

  it("prefills an inflow under Inflow", async () => {
    await openEditor(refund.description);

    expect(inputValue("Outflow")).toBe("");
    expect(inputValue("Inflow")).toBe("$150.00");
  });

  it("focuses the field that was clicked", async () => {
    renderPage();

    fireEvent.click(await screen.findByText("$150.00"));

    expect(document.activeElement).toBe(
      screen.getByRole("textbox", { name: "Inflow" }),
    );
  });

  it("focuses the date when the account was clicked", async () => {
    renderPage();

    fireEvent.click(await screen.findByText(latte.account.name));

    expect(document.activeElement).toBe(
      screen.getByRole("textbox", { name: "Date" }),
    );
  });

  it("disables Save while saving", async () => {
    mockedUpdateTransaction.mockReturnValueOnce(new Promise(() => {}));
    await openEditor(latte.description);

    fireEvent.change(screen.getByRole("textbox", { name: "Description" }), {
      target: { value: "Mocha" },
    });
    save();

    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "Save" }).hasAttribute("disabled"),
      ).toBe(true),
    );
  });

  it("closes without saving when clicking outside", async () => {
    await openEditor(latte.description);

    fireEvent.change(screen.getByRole("textbox", { name: "Description" }), {
      target: { value: "Mocha" },
    });
    await finishOpeningClick();
    clickOutside();

    expect(screen.queryByRole("textbox", { name: "Description" })).toBeNull();
    expect(mockedUpdateTransaction).not.toHaveBeenCalled();
  });

  it("shows the account but doesn't allow changing it", async () => {
    await openEditor(latte.description);

    const account = screen.getByRole("textbox", { name: "Account" });
    expect(account.textContent).toBe(latte.account.name);
    expect(account.getAttribute("aria-disabled")).toBe("true");
  });

  it("labels the locked account from the account list", async () => {
    mockedListAllAccounts.mockResolvedValue(
      makePage([
        makeAccount({ id: "starbucks-id", name: "Starbucks Reserve" }),
      ]),
    );
    renderPage();
    const latteRow = (await screen.findByText(latte.description)).closest(
      "tr",
    )!;
    await within(latteRow).findByText("Starbucks Reserve");
    fireEvent.click(within(latteRow).getByText(latte.description));

    expect(screen.getByRole("textbox", { name: "Account" }).textContent).toBe(
      "Starbucks Reserve",
    );
  });

  it("distinguishes a locked account that shares a name", async () => {
    mockedListAllAccounts.mockResolvedValue(
      makePage([
        makeAccount({ id: "starbucks-id", name: "Starbucks", balance: "25" }),
        makeAccount({ id: "other-id", name: "starbucks" }),
      ]),
    );
    renderPage();
    const latteRow = (await screen.findByText(latte.description)).closest(
      "tr",
    )!;
    await within(latteRow).findByText("($25.00)");
    fireEvent.click(within(latteRow).getByText(latte.description));

    expect(screen.getByRole("textbox", { name: "Account" }).textContent).toBe(
      "Starbucks ($25.00)",
    );
  });

  it("sends only the changed fields", async () => {
    mockedUpdateTransaction.mockResolvedValueOnce(latte);
    await openEditor(latte.description);

    fireEvent.change(screen.getByRole("textbox", { name: "Description" }), {
      target: { value: "Mocha" },
    });
    save();

    await waitFor(() =>
      expect(mockedUpdateTransaction).toHaveBeenCalledWith(
        latte.account.id,
        latte.id,
        { description: "Mocha" },
      ),
    );
  });

  it("moves an amount from Outflow to Inflow", async () => {
    mockedUpdateTransaction.mockResolvedValueOnce(latte);
    await openEditor(latte.description);

    fireEvent.change(screen.getByRole("textbox", { name: "Inflow" }), {
      target: { value: "4.75" },
    });
    save();

    await waitFor(() =>
      expect(mockedUpdateTransaction).toHaveBeenCalledWith(
        latte.account.id,
        latte.id,
        { amount: "4.75" },
      ),
    );
  });

  it("closes without a request when nothing changed", async () => {
    await openEditor(latte.description);

    save();

    expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
    expect(mockedUpdateTransaction).not.toHaveBeenCalled();
  });

  it("saves when Enter is pressed", async () => {
    mockedUpdateTransaction.mockResolvedValueOnce(latte);
    await openEditor(latte.description);

    const description = screen.getByRole("textbox", { name: "Description" });
    fireEvent.change(description, { target: { value: "Mocha" } });
    fireEvent.keyDown(description, { key: "Enter" });

    await waitFor(() => expect(mockedUpdateTransaction).toHaveBeenCalled());
  });

  it("closes and shows the updated row after saving", async () => {
    mockedUpdateTransaction.mockResolvedValueOnce(latte);
    await openEditor(latte.description);

    fireEvent.change(screen.getByRole("textbox", { name: "Description" }), {
      target: { value: "Mocha" },
    });
    mockedListTransactions.mockResolvedValue(
      makePage([{ ...latte, description: "Mocha" }, refund]),
    );
    save();

    expect(await screen.findByText("Mocha")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
  });

  it("stays on the current page after saving", async () => {
    mockedListTransactions.mockResolvedValue(
      makePage([latte], { count: 2, hasNext: true }),
    );
    mockedUpdateTransaction.mockResolvedValueOnce(latte);
    renderPage("/?page=2");
    fireEvent.click(await screen.findByText(latte.description));

    fireEvent.change(screen.getByRole("textbox", { name: "Description" }), {
      target: { value: "Mocha" },
    });
    save();

    await waitFor(() =>
      expect(screen.queryByRole("button", { name: "Save" })).toBeNull(),
    );
    expect(mockedListTransactions).toHaveBeenLastCalledWith({ page: 2 });
  });

  it("doesn't reopen the editor after leaving its page", async () => {
    const coffee = makeTransaction({ id: "coffee-id", description: "Coffee" });
    mockedListTransactions.mockImplementation(async ({ page }) =>
      page === 1
        ? makePage([latte, refund], { count: 3, hasNext: true })
        : makePage([coffee], { count: 3 }),
    );
    await openEditor(latte.description);

    fireEvent.click(screen.getByRole("button", { name: "2" }));
    expect(await screen.findByText(coffee.description)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "1" }));

    expect(await screen.findByText(latte.description)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
  });

  it("sends only the fields changed since the editor opened", async () => {
    mockedUpdateTransaction.mockResolvedValueOnce(latte);
    await openEditor(latte.description);
    mockedListTransactions.mockResolvedValue(
      makePage([
        { ...latte, description: "Renamed elsewhere" },
        { ...refund, description: "Partial refund" },
      ]),
    );

    try {
      act(() => {
        focusManager.setFocused(false);
        focusManager.setFocused(true);
      });
      expect(await screen.findByText("Partial refund")).toBeTruthy();
    } finally {
      focusManager.setFocused(undefined);
    }
    fireEvent.change(screen.getByRole("textbox", { name: "Outflow" }), {
      target: { value: "5.00" },
    });
    save();

    await waitFor(() =>
      expect(mockedUpdateTransaction).toHaveBeenCalledWith(
        latte.account.id,
        latte.id,
        { amount: "-5.00" },
      ),
    );
  });

  it("refreshes the account labels after saving", async () => {
    mockedListAllAccounts.mockResolvedValue(
      makePage([
        makeAccount({ id: "starbucks-id", name: "Starbucks", balance: "10" }),
        makeAccount({ id: "other-id", name: "Starbucks", balance: "20" }),
      ]),
    );
    mockedUpdateTransaction.mockResolvedValueOnce(latte);
    renderPage();
    const latteRow = (await screen.findByText(latte.description)).closest(
      "tr",
    )!;
    await within(latteRow).findByText("($10.00)");
    fireEvent.click(within(latteRow).getByText(latte.description));

    fireEvent.change(screen.getByRole("textbox", { name: "Outflow" }), {
      target: { value: "5.00" },
    });
    mockedListAllAccounts.mockResolvedValue(
      makePage([
        makeAccount({ id: "starbucks-id", name: "Starbucks", balance: "5" }),
        makeAccount({ id: "other-id", name: "Starbucks", balance: "20" }),
      ]),
    );
    save();

    await waitFor(() =>
      expect(screen.queryByRole("button", { name: "Save" })).toBeNull(),
    );
    const updatedRow = screen.getByText(latte.description).closest("tr")!;
    expect(await within(updatedRow).findByText("($5.00)")).toBeTruthy();
  });

  it("requires a date", async () => {
    await openEditor(latte.description);

    const date = screen.getByRole("textbox", { name: "Date" });
    fireEvent.change(date, { target: { value: "" } });
    fireEvent.blur(date);
    save();

    expect((await screen.findByRole("alert")).textContent).toBe(
      "Date is required",
    );
    expect(mockedUpdateTransaction).not.toHaveBeenCalled();
  });

  it("requires an outflow or an inflow", async () => {
    await openEditor(latte.description);

    fireEvent.change(screen.getByRole("textbox", { name: "Outflow" }), {
      target: { value: "" },
    });
    save();

    expect((await screen.findByRole("alert")).textContent).toBe(
      "Enter either an outflow or an inflow",
    );
    expect(mockedUpdateTransaction).not.toHaveBeenCalled();
  });

  it("shows an error and stays open when saving fails", async () => {
    mockedUpdateTransaction.mockRejectedValueOnce(
      new ApiError("Request failed (500)", { status: 500 }),
    );
    await openEditor(latte.description);

    fireEvent.change(screen.getByRole("textbox", { name: "Description" }), {
      target: { value: "Mocha" },
    });
    save();

    expect((await screen.findByRole("alert")).textContent).toBe(GENERIC_ERROR);
    expect(screen.getByRole("button", { name: "Save" })).toBeTruthy();
  });

  it("discards unsaved changes when another row is clicked", async () => {
    await openEditor(latte.description);

    fireEvent.change(screen.getByRole("textbox", { name: "Description" }), {
      target: { value: "Mocha" },
    });
    fireEvent.click(screen.getByText(refund.description));

    expect(inputValue("Description")).toBe(refund.description);
    expect(screen.getByText(latte.description)).toBeTruthy();
    expect(mockedUpdateTransaction).not.toHaveBeenCalled();
  });

  it("discards unsaved changes when adding a transaction", async () => {
    await openEditor(latte.description);

    fireEvent.change(screen.getByRole("textbox", { name: "Description" }), {
      target: { value: "Mocha" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add transaction" }));

    expect(inputValue("Description")).toBe("");
    expect(screen.getByText(latte.description)).toBeTruthy();
    expect(
      screen.getAllByRole("textbox", { name: "Description" }),
    ).toHaveLength(1);
  });

  it("keeps the editor and its input when the viewport narrows", async () => {
    await openEditor(latte.description);

    fireEvent.change(screen.getByRole("textbox", { name: "Description" }), {
      target: { value: "Mocha" },
    });
    act(() => resizeToMobileViewport());

    expect(inputValue("Description")).toBe("Mocha");
    expect(screen.getByRole("table")).toBeTruthy();
  });

  it("shows a failed save's error after the viewport narrows", async () => {
    mockedUpdateTransaction.mockRejectedValueOnce(
      new ApiError("Request failed (500)", { status: 500 }),
    );
    await openEditor(latte.description);

    fireEvent.change(screen.getByRole("textbox", { name: "Description" }), {
      target: { value: "Mocha" },
    });
    save();
    act(() => resizeToMobileViewport());

    expect((await screen.findByRole("alert")).textContent).toBe(GENERIC_ERROR);
    expect(inputValue("Description")).toBe("Mocha");
  });

  it("shows the list once the editor closes on a narrowed viewport", async () => {
    await openEditor(latte.description);

    act(() => resizeToMobileViewport());
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

    await waitFor(() => expect(screen.queryByRole("table")).toBeNull());
    expect(screen.getByRole("button", { name: /Latte/ })).toBeTruthy();
  });
});

describe("deleting a transaction", () => {
  const latte = makeTransaction({
    id: "latte-id",
    account: { id: "starbucks-id", name: "Starbucks", type: "gift_card" },
    description: "Latte",
  });
  const refund = makeTransaction({ id: "refund-id", description: "Refund" });

  beforeEach(() => {
    mockedListTransactions.mockResolvedValue(makePage([latte, refund]));
  });

  async function startDelete(route = "/") {
    renderPage(route);
    fireEvent.click(await screen.findByText(latte.description));
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    return screen.findByRole("dialog", { name: "Delete this transaction?" });
  }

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

    await waitFor(() =>
      expect(screen.queryByText(latte.description)).toBeNull(),
    );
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

    await waitFor(() =>
      expect(screen.queryByText(latte.description)).toBeNull(),
    );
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

    await waitFor(() =>
      expect(screen.queryByText(latte.description)).toBeNull(),
    );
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
});

describe("filtering by account", () => {
  const latte = makeTransaction({
    id: "latte-id",
    account: { id: "starbucks-id", name: "Starbucks", type: "gift_card" },
    description: "Latte",
  });
  const flight = makeTransaction({
    id: "flight-id",
    account: { id: "delta-id", name: "Delta", type: "flight_credit" },
    description: "Flight",
  });

  beforeEach(() => {
    mockedListTransactions.mockImplementation(async ({ account }) =>
      makePage(
        [latte, flight].filter(
          (transaction) => !account || transaction.account.id === account,
        ),
      ),
    );
    mockedListAllAccounts.mockResolvedValue(
      makePage([
        makeAccount({ id: "starbucks-id", name: "Starbucks" }),
        makeAccount({ id: "delta-id", name: "Delta" }),
      ]),
    );
  });

  function renderFilterablePage(route = "/") {
    return renderWithProviders(
      <>
        <TransactionsPage />
        <LocationDisplay />
      </>,
      { route },
    );
  }

  function accountFilter() {
    return screen.getByRole<HTMLInputElement>("combobox", {
      name: "Filter by account",
    });
  }

  function clearAccountFilter() {
    fireEvent.click(screen.getByLabelText("Clear account filter"));
  }

  function location() {
    return screen.getByTestId("location").textContent;
  }

  async function filterBy(name: string) {
    fireEvent.click(accountFilter());
    fireEvent.click(await screen.findByRole("option", { name }));
  }

  it("filters the list to the selected account", async () => {
    renderFilterablePage();
    await screen.findByText(flight.description);

    await filterBy("Starbucks");

    await waitFor(() =>
      expect(screen.queryByText(flight.description)).toBeNull(),
    );
    expect(screen.getByText(latte.description)).toBeTruthy();
    expect(location()).toBe("?account=starbucks-id");
    expect(mockedListTransactions).toHaveBeenLastCalledWith({
      page: 1,
      account: "starbucks-id",
    });
  });

  it("distinguishes accounts that share a name", async () => {
    mockedListAllAccounts.mockResolvedValue(
      makePage([
        makeAccount({ id: "starbucks-id", name: "Starbucks", balance: "25" }),
        makeAccount({ id: "other-id", name: "Starbucks", description: "Work" }),
      ]),
    );
    renderFilterablePage();
    await screen.findByText(flight.description);

    fireEvent.click(accountFilter());
    expect(
      await screen.findByRole("option", { name: "Starbucks" }),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("option", { name: "Starbucks (Work)" }));

    expect(accountFilter().value).toBe("Starbucks (Work)");
    expect(location()).toBe("?account=other-id");
  });

  it("shows every account's transactions when cleared", async () => {
    renderFilterablePage("/?account=starbucks-id");
    await screen.findByText(latte.description);
    await waitFor(() => expect(accountFilter().value).toBe("Starbucks"));

    clearAccountFilter();

    expect(await screen.findByText(flight.description)).toBeTruthy();
    expect(location()).toBe("");
    expect(mockedListTransactions).toHaveBeenLastCalledWith({ page: 1 });
  });

  it("returns to the first page when the filter changes", async () => {
    renderFilterablePage("/?page=2&sort=date");
    await screen.findByText(flight.description);

    await filterBy("Delta");

    await waitFor(() => expect(location()).toBe("?sort=date&account=delta-id"));
    expect(mockedListTransactions).toHaveBeenLastCalledWith({
      page: 1,
      account: "delta-id",
    });
  });

  it("closes an open editor when the filter changes", async () => {
    renderFilterablePage();
    fireEvent.click(await screen.findByText(latte.description));
    expect(screen.getByRole("button", { name: "Save" })).toBeTruthy();

    await filterBy("Starbucks");

    await waitFor(() =>
      expect(screen.queryByRole("button", { name: "Save" })).toBeNull(),
    );
  });

  it("closes an open new row when the filter changes in the URL", async () => {
    renderWithProviders(
      <>
        <TransactionsPage />
        <Link to="?account=starbucks-id">Show Starbucks</Link>
      </>,
      { route: "/?account=delta-id" },
    );
    await screen.findByText(flight.description);
    await waitFor(() => expect(accountFilter().value).toBe("Delta"));
    fireEvent.click(screen.getByRole("button", { name: "Add transaction" }));

    fireEvent.click(screen.getByRole("link", { name: "Show Starbucks" }));

    await screen.findByText(latte.description);
    expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
  });

  it("can't change the filter while a save is pending", async () => {
    mockedUpdateTransaction.mockReturnValueOnce(new Promise(() => {}));
    renderFilterablePage();
    fireEvent.click(await screen.findByText(latte.description));
    fireEvent.change(screen.getByRole("textbox", { name: "Description" }), {
      target: { value: "Mocha" },
    });

    save();

    await waitFor(() =>
      expect(accountFilter().hasAttribute("disabled")).toBe(true),
    );
  });

  it("can't add a filtered transaction until the accounts load", async () => {
    mockedListAllAccounts.mockReturnValue(new Promise(() => {}));

    renderFilterablePage("/?account=delta-id");

    await screen.findByText(flight.description);
    expect(
      screen
        .getByRole("button", { name: "Add transaction" })
        .hasAttribute("disabled"),
    ).toBe(true);
  });

  it("can add a transaction when the accounts fail to load", async () => {
    mockedListAllAccounts.mockRejectedValue(new Error("network down"));

    renderFilterablePage("/?account=delta-id");

    await screen.findByText(flight.description);
    await waitFor(() =>
      expect(
        screen
          .getByRole("button", { name: "Add transaction" })
          .hasAttribute("disabled"),
      ).toBe(false),
    );
  });

  it("shows a filtered empty message when the account has no transactions", async () => {
    mockedListTransactions.mockResolvedValue(makePage([]));

    renderFilterablePage("/?account=delta-id");

    expect(
      await screen.findByText("No transactions for this account"),
    ).toBeTruthy();
    expect(screen.queryByText("No transactions yet.")).toBeNull();
  });

  it("clears an unknown account from the URL once accounts load", async () => {
    renderFilterablePage("/?account=gone-id");

    await waitFor(() => expect(location()).toBe(""));
    expect(accountFilter().value).toBe("");
    await waitFor(() =>
      expect(mockedListTransactions).toHaveBeenLastCalledWith({ page: 1 }),
    );
  });

  it("keeps an account filter missing from cached accounts until they refresh", async () => {
    const vouchers = makeAccount({ id: "vouchers-id", name: "Vouchers" });
    renderWithProviders(
      <>
        <Routes>
          <Route
            path="/"
            element={
              <>
                <TransactionsPage />
                <Link to="/away">Leave</Link>
              </>
            }
          />
          <Route
            path="/away"
            element={<Link to="/?account=vouchers-id">Show Vouchers</Link>}
          />
        </Routes>
        <LocationDisplay />
      </>,
    );
    await screen.findByText(latte.description);
    await waitFor(() => expect(mockedListAllAccounts).toHaveBeenCalled());
    fireEvent.click(screen.getByRole("link", { name: "Leave" }));
    let resolveAccounts!: () => void;
    mockedListAllAccounts.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveAccounts = () =>
          resolve(
            makePage([
              makeAccount({ id: "starbucks-id", name: "Starbucks" }),
              makeAccount({ id: "delta-id", name: "Delta" }),
              vouchers,
            ]),
          );
      }),
    );

    fireEvent.click(screen.getByRole("link", { name: "Show Vouchers" }));
    await waitFor(() => expect(mockedListAllAccounts).toHaveBeenCalledTimes(2));
    expect(location()).toBe("?account=vouchers-id");
    act(() => resolveAccounts());

    await waitFor(() => expect(accountFilter().value).toBe("Vouchers"));
    expect(location()).toBe("?account=vouchers-id");
  });

  it("keeps the account filter when accounts fail to load", async () => {
    mockedListAllAccounts.mockRejectedValue(
      new ApiError("Server error", { status: 500 }),
    );
    renderFilterablePage("/?account=starbucks-id");
    await screen.findByText(latte.description);

    expect(location()).toBe("?account=starbucks-id");
    expect(mockedListTransactions).toHaveBeenLastCalledWith({
      page: 1,
      account: "starbucks-id",
    });
  });

  it("pre-selects the filtered account when adding a transaction", async () => {
    renderFilterablePage("/?account=delta-id");
    await screen.findByText(flight.description);
    await waitFor(() => expect(accountFilter().value).toBe("Delta"));

    fireEvent.click(screen.getByRole("button", { name: "Add transaction" }));

    expect(
      screen.getByRole<HTMLInputElement>("combobox", { name: "Account" }).value,
    ).toBe("Delta");
  });
});

describe("adding a transaction on mobile", () => {
  beforeEach(() => {
    mockMobileViewport();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 8, 30, 12));
    mockedListTransactions.mockResolvedValue(
      makePage([makeTransaction({ description: "Groceries" })]),
    );
    mockedListAllAccounts.mockResolvedValue(
      makePage([
        makeAccount({ id: "starbucks-id", name: "Starbucks" }),
        makeAccount({ id: "delta-id", name: "Delta" }),
      ]),
    );
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  async function openNewTransactionForm(route = "/") {
    renderWithProviders(<TransactionsPage />, { route });
    await screen.findByText("Groceries");
    await waitFor(() =>
      expect(
        screen
          .getByRole("button", { name: "Add transaction" })
          .hasAttribute("disabled"),
      ).toBe(false),
    );
    fireEvent.click(screen.getByRole("button", { name: "Add transaction" }));
    return screen.findByRole("dialog", { name: "Add transaction" });
  }

  function form() {
    return within(screen.getByRole("dialog", { name: "Add transaction" }));
  }

  function accountInput() {
    return form().getByRole<HTMLInputElement>("combobox", { name: /^Account/ });
  }

  async function chooseAccount(name: string) {
    fireEvent.click(accountInput());
    fireEvent.click(await screen.findByRole("option", { name }));
  }

  function enterAmount(amount: string) {
    fireEvent.change(form().getByRole("textbox", { name: /^Amount/ }), {
      target: { value: amount },
    });
  }

  function chooseAmountField(name: "Outflow" | "Inflow") {
    fireEvent.click(form().getByRole("radio", { name }));
  }

  function saveForm() {
    fireEvent.click(form().getByRole("button", { name: "Save" }));
  }

  it("opens a full-screen form instead of a new row", async () => {
    const dialog = await openNewTransactionForm();

    expect(dialog.closest("[data-full-screen]")).toBeTruthy();
    expect(screen.queryByRole("textbox", { name: "Outflow" })).toBeNull();
    expect(
      form().getByRole<HTMLInputElement>("radio", { name: "Outflow" }).checked,
    ).toBe(true);
  });

  it("saves an outflow as a negative amount", async () => {
    mockedCreateTransaction.mockResolvedValueOnce(makeTransaction());
    await openNewTransactionForm();

    await chooseAccount("Starbucks");
    enterAmount("4.75");
    fireEvent.change(form().getByRole("textbox", { name: "Description" }), {
      target: { value: "Latte" },
    });
    saveForm();

    await waitFor(() =>
      expect(mockedCreateTransaction).toHaveBeenCalledWith("starbucks-id", {
        amount: "-4.75",
        description: "Latte",
        occurred_on: "2026-09-30",
      }),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("saves an inflow as a positive amount", async () => {
    mockedCreateTransaction.mockResolvedValueOnce(makeTransaction());
    await openNewTransactionForm();

    await chooseAccount("Starbucks");
    enterAmount("20");
    chooseAmountField("Inflow");
    saveForm();

    await waitFor(() =>
      expect(mockedCreateTransaction).toHaveBeenCalledWith("starbucks-id", {
        amount: "20.00",
        description: "",
        occurred_on: "2026-09-30",
      }),
    );
  });

  it("keeps the amount error when switching between outflow and inflow with no amount", async () => {
    await openNewTransactionForm();

    saveForm();
    await form().findByText("Enter either an outflow or an inflow");
    chooseAmountField("Inflow");

    expect(
      form().getByText("Enter either an outflow or an inflow"),
    ).toBeTruthy();
  });

  it("keeps the form and its input when the viewport widens", async () => {
    await openNewTransactionForm();

    enterAmount("4.75");
    act(() => resizeToDesktopViewport());

    expect(
      form().getByRole<HTMLInputElement>("textbox", { name: /^Amount/ }).value,
    ).toBe("$4.75");
    expect(screen.queryByRole("textbox", { name: "Outflow" })).toBeNull();
  });

  it("defaults the date to today with no clear button", async () => {
    await openNewTransactionForm();

    expect(form().getByLabelText<HTMLInputElement>(/^Date/).value).toBe(
      "2026-09-30",
    );
    expect(form().queryByRole("button", { name: "Clear date" })).toBeNull();
  });

  it("pre-selects the filtered account", async () => {
    await openNewTransactionForm("/?account=delta-id");

    expect(accountInput().value).toBe("Delta");
  });

  it("shows validation errors in the form", async () => {
    await openNewTransactionForm();

    saveForm();

    expect(await form().findByText("Account is required")).toBeTruthy();
    expect(
      form().getByText("Enter either an outflow or an inflow"),
    ).toBeTruthy();
    expect(mockedCreateTransaction).not.toHaveBeenCalled();
  });

  it("shows a save error in the form and stays open", async () => {
    mockedCreateTransaction.mockRejectedValueOnce(
      new ApiError("Request failed (500)", { status: 500 }),
    );
    await openNewTransactionForm();

    await chooseAccount("Starbucks");
    enterAmount("5");
    saveForm();

    expect((await form().findByRole("alert")).textContent).toBe(GENERIC_ERROR);
  });

  it("disables Save while saving", async () => {
    mockedCreateTransaction.mockReturnValueOnce(new Promise(() => {}));
    await openNewTransactionForm();

    await chooseAccount("Starbucks");
    enterAmount("5");
    saveForm();

    await waitFor(() =>
      expect(
        form().getByRole("button", { name: "Save" }).hasAttribute("disabled"),
      ).toBe(true),
    );
  });

  it("closes without saving on cancel", async () => {
    await openNewTransactionForm();

    fireEvent.click(form().getByRole("button", { name: "Cancel" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(mockedCreateTransaction).not.toHaveBeenCalled();
  });

  it("closes without saving from the close button", async () => {
    await openNewTransactionForm();

    fireEvent.click(form().getByRole("button", { name: "Close" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(mockedCreateTransaction).not.toHaveBeenCalled();
  });

  it("stays open when Escape is pressed", async () => {
    const dialog = await openNewTransactionForm();

    fireEvent.keyDown(dialog, { key: "Escape" });

    expect(screen.getByRole("dialog", { name: "Add transaction" })).toBe(
      dialog,
    );
  });

  it("keeps the empty state visible", async () => {
    mockedListTransactions.mockResolvedValue(makePage([]));
    renderWithProviders(<TransactionsPage />);
    await screen.findByText("No transactions yet.");

    fireEvent.click(screen.getByRole("button", { name: "Add transaction" }));

    expect(
      await screen.findByRole("dialog", { name: "Add transaction" }),
    ).toBeTruthy();
    expect(screen.getByText("No transactions yet.")).toBeTruthy();
  });
});

describe("the transactions list on mobile", () => {
  const latte = makeTransaction({
    id: "latte-id",
    account: { id: "starbucks-id", name: "Starbucks", type: "gift_card" },
    amount: "-4.75",
    description: "Latte",
    occurred_on: "2026-09-28",
  });
  const refund = makeTransaction({
    id: "refund-id",
    account: { id: "delta-id", name: "Delta", type: "flight_credit" },
    amount: "150.00",
    description: "Refund",
    occurred_on: "2026-09-27",
  });

  beforeEach(() => {
    mockMobileViewport();
    mockedListTransactions.mockResolvedValue(makePage([latte, refund]));
    mockedListAllAccounts.mockResolvedValue(makePage([]));
  });

  async function openEditForm(description = latte.description) {
    renderPage();
    fireEvent.click(await screen.findByText(description));
    return screen.findByRole("dialog", { name: "Edit transaction" });
  }

  function form() {
    return within(screen.getByRole("dialog", { name: "Edit transaction" }));
  }

  function amountInput() {
    return form().getByRole<HTMLInputElement>("textbox", { name: /^Amount/ });
  }

  function changeDescription(value: string) {
    fireEvent.change(form().getByRole("textbox", { name: "Description" }), {
      target: { value },
    });
  }

  function saveForm() {
    fireEvent.click(form().getByRole("button", { name: "Save" }));
  }

  it("shows the list instead of the table", async () => {
    renderPage();

    const row = await screen.findByRole("button", { name: /Latte/ });
    expect(row.closest("li")).toBeTruthy();
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("opens a full-screen edit form prefilled with an outflow", async () => {
    const dialog = await openEditForm();

    expect(dialog.closest("[data-full-screen]")).toBeTruthy();
    expect(amountInput().value).toBe("$4.75");
    expect(
      form().getByRole<HTMLInputElement>("radio", { name: "Outflow" }).checked,
    ).toBe(true);
    expect(form().getByLabelText<HTMLInputElement>(/^Date/).value).toBe(
      "2026-09-28",
    );
    expect(
      form().getByRole<HTMLInputElement>("textbox", { name: "Description" })
        .value,
    ).toBe(latte.description);
  });

  it("prefills an inflow with Inflow selected", async () => {
    await openEditForm(refund.description);

    expect(amountInput().value).toBe("$150.00");
    expect(
      form().getByRole<HTMLInputElement>("radio", { name: "Inflow" }).checked,
    ).toBe(true);
  });

  it("shows the account but doesn't allow changing it", async () => {
    await openEditForm();

    const account = form().getByRole("textbox", { name: "Account" });
    expect(account.textContent).toBe(latte.account.name);
    expect(account.getAttribute("aria-disabled")).toBe("true");
  });

  it("sends only the changed fields", async () => {
    mockedUpdateTransaction.mockResolvedValueOnce(latte);
    await openEditForm();

    changeDescription("Mocha");
    saveForm();

    await waitFor(() =>
      expect(mockedUpdateTransaction).toHaveBeenCalledWith(
        latte.account.id,
        latte.id,
        { description: "Mocha" },
      ),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("sends a date picked in the native date field", async () => {
    mockedUpdateTransaction.mockResolvedValueOnce(latte);
    await openEditForm();

    const date = form().getByLabelText<HTMLInputElement>(/^Date/);
    expect(date.type).toBe("date");
    fireEvent.change(date, { target: { value: "2026-09-25" } });
    saveForm();

    await waitFor(() =>
      expect(mockedUpdateTransaction).toHaveBeenCalledWith(
        latte.account.id,
        latte.id,
        { occurred_on: "2026-09-25" },
      ),
    );
  });

  it("sends switching outflow to inflow as a sign change", async () => {
    mockedUpdateTransaction.mockResolvedValueOnce(latte);
    await openEditForm();

    fireEvent.click(form().getByRole("radio", { name: "Inflow" }));
    saveForm();

    await waitFor(() =>
      expect(mockedUpdateTransaction).toHaveBeenCalledWith(
        latte.account.id,
        latte.id,
        { amount: "4.75" },
      ),
    );
  });

  it("closes without saving when nothing changed", async () => {
    await openEditForm();

    saveForm();

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(mockedUpdateTransaction).not.toHaveBeenCalled();
  });

  it("orders the actions Delete, Cancel, then Save", async () => {
    await openEditForm();

    const actions = ["Delete", "Cancel", "Save"];
    const names = form()
      .getAllByRole("button")
      .map((button) => button.textContent)
      .filter((name) => actions.includes(name ?? ""));
    expect(names).toEqual(actions);
  });

  it("closes without saving on cancel", async () => {
    await openEditForm();

    changeDescription("Mocha");
    fireEvent.click(form().getByRole("button", { name: "Cancel" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(mockedUpdateTransaction).not.toHaveBeenCalled();
  });

  it("deletes the transaction after confirmation", async () => {
    mockedDeleteTransaction.mockResolvedValueOnce(undefined);
    await openEditForm();

    fireEvent.click(form().getByRole("button", { name: "Delete" }));
    const confirmation = await screen.findByRole("dialog", {
      name: "Delete this transaction?",
    });
    expect(mockedDeleteTransaction).not.toHaveBeenCalled();
    mockedListTransactions.mockResolvedValue(makePage([refund]));
    fireEvent.click(
      within(confirmation).getByRole("button", { name: "Delete" }),
    );

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(mockedDeleteTransaction).toHaveBeenCalledWith(
      latte.account.id,
      latte.id,
    );
    expect(screen.queryByText(latte.description)).toBeNull();
  });

  it("disables paging while saving", async () => {
    mockedListTransactions.mockResolvedValue(
      makePage([latte, refund], { count: 3, hasNext: true }),
    );
    mockedUpdateTransaction.mockReturnValueOnce(new Promise(() => {}));
    await openEditForm();

    changeDescription("Mocha");
    saveForm();

    await waitFor(() =>
      expect(
        screen
          .getByRole("button", { name: "2", hidden: true })
          .hasAttribute("disabled"),
      ).toBe(true),
    );
  });

  it("closes when the transaction leaves the current page", async () => {
    await openEditForm();
    mockedListTransactions.mockResolvedValue(makePage([refund]));

    try {
      act(() => {
        focusManager.setFocused(false);
        focusManager.setFocused(true);
      });
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    } finally {
      focusManager.setFocused(undefined);
    }
  });

  it("keeps the form when the viewport widens", async () => {
    await openEditForm();

    changeDescription("Mocha");
    act(() => resizeToDesktopViewport());

    expect(
      form().getByRole<HTMLInputElement>("textbox", { name: "Description" })
        .value,
    ).toBe("Mocha");
    expect(screen.getByRole("table")).toBeTruthy();
    expect(screen.queryByRole("textbox", { name: "Outflow" })).toBeNull();
  });
});
