import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { focusManager } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, GENERIC_ERROR } from "@/lib/api/errors";
import { makeAccount } from "@tests/features/accounts/factories";
import { makeTransaction } from "@tests/features/transactions/factories";
import { makePage } from "@tests/lib/api/factories";
import {
  mockMobileViewport,
  resizeToDesktopViewport,
  resizeToMobileViewport,
} from "@tests/viewport";
import {
  clickOutside,
  finishOpeningClick,
  latte,
  mockedListAllAccounts,
  mockedListTransactions,
  mockedUpdateTransaction,
  refund,
  renderPage,
  save,
} from "./helpers";

vi.mock("@/features/transactions/api");

vi.mock("@/features/accounts/api");

beforeEach(() => {
  mockedListTransactions.mockResolvedValue(makePage([latte, refund]));
  mockedListAllAccounts.mockResolvedValue(makePage([]));
});

/** Renders the page and opens the editor for the transaction described as `description`. */
async function openEditor(description: string) {
  renderPage();
  fireEvent.click(await screen.findByText(description));
}

/** The value of the textbox labelled `name`. */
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
    makePage([makeAccount({ id: "starbucks-id", name: "Starbucks Reserve" })]),
  );
  renderPage();
  const latteRow = (await screen.findByText(latte.description)).closest("tr")!;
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
  const latteRow = (await screen.findByText(latte.description)).closest("tr")!;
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
  const latteRow = (await screen.findByText(latte.description)).closest("tr")!;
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
  expect(screen.getAllByRole("textbox", { name: "Description" })).toHaveLength(
    1,
  );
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

describe("on mobile", () => {
  beforeEach(() => {
    mockMobileViewport();
  });

  /** Renders the page and opens the edit dialog for the transaction described as `description`; returns the dialog. */
  async function openEditForm(description = latte.description) {
    renderPage();
    fireEvent.click(await screen.findByText(description));
    return screen.findByRole("dialog", { name: "Edit transaction" });
  }

  /** Queries scoped to the edit dialog. */
  function form() {
    return within(screen.getByRole("dialog", { name: "Edit transaction" }));
  }

  /** The dialog's amount input. */
  function amountInput() {
    return form().getByRole<HTMLInputElement>("textbox", { name: /^Amount/ });
  }

  /** Types `value` into the dialog's description field. */
  function changeDescription(value: string) {
    fireEvent.change(form().getByRole("textbox", { name: "Description" }), {
      target: { value },
    });
  }

  /** Clicks the dialog's Save button. */
  function saveForm() {
    fireEvent.click(form().getByRole("button", { name: "Save" }));
  }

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
