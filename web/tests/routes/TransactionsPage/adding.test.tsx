import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createTransaction } from "@/features/transactions/api";
import { ApiError, GENERIC_ERROR } from "@/lib/api/errors";
import { makeAccount } from "@tests/features/accounts/factories";
import { makeTransaction } from "@tests/features/transactions/factories";
import { makePage } from "@tests/lib/api/factories";
import { mockMobileViewport, resizeToDesktopViewport } from "@tests/viewport";
import {
  clickOutside,
  COLUMN_HEADERS,
  columnSpan,
  deltaAccount,
  finishOpeningClick,
  mockedListAllAccounts,
  mockedListTransactions,
  renderPage,
  save,
  starbucksAccount,
} from "./helpers";

vi.mock("@/features/transactions/api");

vi.mock("@/features/accounts/api");

const mockedCreateTransaction = vi.mocked(createTransaction);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 8, 30, 12));
  mockedListTransactions.mockResolvedValue(
    makePage([makeTransaction({ description: "Groceries" })]),
  );
  mockedListAllAccounts.mockResolvedValue(
    makePage([starbucksAccount, deltaAccount]),
  );
});

afterEach(() => {
  vi.useRealTimers();
});

/** Opens the new transaction row. */
async function openNewTransactionForm() {
  renderPage();
  await screen.findByText("Groceries");
  fireEvent.click(screen.getByRole("button", { name: "Add transaction" }));
}

/** Picks the account named `name` in the new row. */
async function chooseAccount(name: string) {
  fireEvent.click(screen.getByRole("combobox", { name: "Account" }));
  fireEvent.click(await screen.findByRole("option", { name }));
}

/** Types `amount` into the outflow field. */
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

it("shows the API's validation errors in the row's error list", async () => {
  mockedCreateTransaction.mockRejectedValueOnce(
    new ApiError("Request failed (400)", {
      status: 400,
      body: {
        amount: ["Ensure this value is less than or equal to 10000."],
        non_field_errors: ["Account is closed."],
      },
    }),
  );
  await openNewTransactionForm();

  await chooseAccount("Starbucks");
  enterOutflow("5");
  save();

  const alert = await screen.findByRole("alert");
  expect(within(alert).getByText("Account is closed.")).toBeTruthy();
  expect(
    within(alert).getByText(
      "Ensure this value is less than or equal to 10000.",
    ),
  ).toBeTruthy();
});

it("shows each repeated API validation error in the row's error list", async () => {
  mockedCreateTransaction.mockRejectedValueOnce(
    new ApiError("Request failed (400)", {
      status: 400,
      body: {
        description: ["This field is required."],
        occurred_on: ["This field is required."],
      },
    }),
  );
  const consoleError = vi.spyOn(console, "error");
  await openNewTransactionForm();

  await chooseAccount("Starbucks");
  enterOutflow("5");
  save();

  const alert = await screen.findByRole("alert");
  expect(within(alert).getAllByText("This field is required.")).toHaveLength(2);
  expect(consoleError.mock.calls.flat().join("\n")).not.toContain("same key");
  consoleError.mockRestore();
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

describe("on mobile", () => {
  beforeEach(() => {
    mockMobileViewport();
  });

  /** Opens the add transaction dialog from the page at `route`; returns the dialog. */
  async function openNewTransactionForm(route = "/") {
    renderPage(route);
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

  /** Queries scoped to the add transaction dialog. */
  function form() {
    return within(screen.getByRole("dialog", { name: "Add transaction" }));
  }

  /** The dialog's account input. */
  function accountInput() {
    return form().getByRole<HTMLInputElement>("combobox", { name: /^Account/ });
  }

  /** Picks the account named `name` in the dialog. */
  async function chooseAccount(name: string) {
    fireEvent.click(accountInput());
    fireEvent.click(await screen.findByRole("option", { name }));
  }

  /** Types `amount` into the dialog's amount field. */
  function enterAmount(amount: string) {
    fireEvent.change(form().getByRole("textbox", { name: /^Amount/ }), {
      target: { value: amount },
    });
  }

  /** Marks the dialog's amount as an outflow or an inflow. */
  function chooseAmountField(name: "Outflow" | "Inflow") {
    fireEvent.click(form().getByRole("radio", { name }));
  }

  /** Clicks the dialog's Save button. */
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
    renderPage();
    await screen.findByText("No transactions yet.");

    fireEvent.click(screen.getByRole("button", { name: "Add transaction" }));

    expect(
      await screen.findByRole("dialog", { name: "Add transaction" }),
    ).toBeTruthy();
    expect(screen.getByText("No transactions yet.")).toBeTruthy();
  });
});
