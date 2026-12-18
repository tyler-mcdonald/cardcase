import { fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { deleteAccount, updateAccount } from "@/features/accounts/api";
import { EditAccountModal } from "@/features/accounts/EditAccountModal";
import type { Account } from "@/features/accounts/types";
import { searchBrands } from "@/features/brands/api";
import { ApiError, GENERIC_ERROR } from "@/lib/api/errors";
import { renderWithProviders } from "@tests/render";
import { enableBrandSearch, pickBrand } from "@tests/features/brands/search";
import { makeAccount } from "@tests/features/accounts/factories";
import { mockMobileViewport } from "@tests/viewport";

vi.mock("@/features/accounts/api");
vi.mock("@/features/brands/api");

const mockedUpdateAccount = vi.mocked(updateAccount);
const mockedDeleteAccount = vi.mocked(deleteAccount);
const mockedSearchBrands = vi.mocked(searchBrands);

afterEach(() => {
  vi.useRealTimers();
});

const account = makeAccount({
  id: "42",
  name: "Delta credit",
  type: "flight_credit",
  expires_on: "2026-12-31",
  description: "Cancelled flight",
  balance: "250.00",
});

const onClose = vi.fn();

function renderForm() {
  const { rerender } = renderWithProviders(
    <EditAccountModal account={account} opened onClose={onClose} />,
  );
  function rerenderWith({
    opened,
    account: shown = account,
  }: {
    opened: boolean;
    account?: Account;
  }) {
    rerender(
      <EditAccountModal account={shown} opened={opened} onClose={onClose} />,
    );
  }
  return { rerenderWith };
}

function balanceInput() {
  return screen.getByRole<HTMLInputElement>("textbox", { name: /^balance/i });
}

function changeBalance(value: string) {
  fireEvent.change(balanceInput(), { target: { value } });
}

function submit() {
  fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
}

function startDelete() {
  fireEvent.click(screen.getByRole("button", { name: "Delete account" }));
}

function confirmDelete() {
  fireEvent.click(screen.getByRole("button", { name: "Delete" }));
}

describe("EditAccountModal", () => {
  it("prefills the account's current values", () => {
    renderForm();

    expect(
      screen.getByRole<HTMLInputElement>("textbox", { name: /^name/i }).value,
    ).toBe("Delta credit");
    expect(
      screen.getByRole<HTMLInputElement>("radio", { name: "Flight credit" })
        .checked,
    ).toBe(true);
    expect(
      screen.getByRole<HTMLInputElement>("textbox", {
        name: /expiration date/i,
      }).value,
    ).toBe("Dec 31, 2026");
    expect(
      screen.getByRole<HTMLInputElement>("textbox", { name: /description/i })
        .value,
    ).toBe("Cancelled flight");
  });

  it("prefills the balance as an editable amount", () => {
    renderForm();

    const input = balanceInput();
    expect(input.value).toBe("$250.00");
    expect(input.readOnly).toBe(false);
    expect(screen.queryByText(/changes only through transactions/i)).toBeNull();
  });

  it("shows a negative balance", () => {
    renderWithProviders(
      <EditAccountModal
        account={{ ...account, balance: "-12.34" }}
        opened
        onClose={onClose}
      />,
    );

    expect(balanceInput().value).toBe("-$12.34");
  });

  it("drops a whole balance's .00 only while focused", async () => {
    renderForm();

    fireEvent.focus(balanceInput());
    await screen.findByText(/adjustment transaction will be created/i);
    expect(balanceInput().value).toBe("$250");

    fireEvent.blur(balanceInput());
    expect(balanceInput().value).toBe("$250.00");
  });

  it("keeps a non-whole balance at two decimals while focused", async () => {
    renderWithProviders(
      <EditAccountModal
        account={{ ...account, balance: "250.50" }}
        opened
        onClose={onClose}
      />,
    );

    fireEvent.focus(balanceInput());
    await screen.findByText(/adjustment transaction will be created/i);
    expect(balanceInput().value).toBe("$250.50");
  });

  it("doesn't pad a balance being edited while focused", async () => {
    renderWithProviders(
      <EditAccountModal
        account={{ ...account, balance: "250.55" }}
        opened
        onClose={onClose}
      />,
    );

    fireEvent.focus(balanceInput());
    await screen.findByText(/adjustment transaction will be created/i);
    changeBalance("$250.5");
    expect(balanceInput().value).toBe("$250.5");

    fireEvent.blur(balanceInput());
    expect(balanceInput().value).toBe("$250.50");
  });

  it("explains the adjustment only while the balance is focused", async () => {
    renderForm();
    const hint =
      "An adjustment transaction will be created automatically when updating the balance.";

    expect(screen.queryByText(hint)).toBeNull();

    fireEvent.focus(balanceInput());
    expect(await screen.findByText(hint)).toBeTruthy();

    fireEvent.blur(balanceInput());
    expect(screen.queryByText(hint)).toBeNull();
  });

  it("saves a changed balance", async () => {
    mockedUpdateAccount.mockResolvedValueOnce(account);
    renderForm();

    changeBalance("200.5");
    submit();

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(mockedUpdateAccount).toHaveBeenCalledWith("42", {
      balance: "200.50",
    });
  });

  it("saves a negative balance", async () => {
    mockedUpdateAccount.mockResolvedValueOnce(account);
    renderForm();

    changeBalance("-15");
    submit();

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(mockedUpdateAccount).toHaveBeenCalledWith("42", {
      balance: "-15.00",
    });
  });

  it("saves no balance when it's reverted", async () => {
    mockedUpdateAccount.mockResolvedValueOnce(account);
    renderForm();

    changeBalance("200");
    changeBalance("250");
    fireEvent.change(screen.getByRole("textbox", { name: /^name/i }), {
      target: { value: "Delta voucher" },
    });
    submit();

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(mockedUpdateAccount).toHaveBeenCalledWith("42", {
      name: "Delta voucher",
    });
  });

  it("requires a balance", () => {
    renderForm();

    changeBalance("");
    submit();

    expect(balanceInput().required).toBe(true);
    expect(mockedUpdateAccount).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("shows the API's balance error on the balance field", async () => {
    mockedUpdateAccount.mockRejectedValueOnce(
      new ApiError("Request failed (400)", {
        status: 400,
        body: {
          balance: ["Ensure the balance changes by no more than 99999999.99."],
        },
      }),
    );
    renderForm();

    changeBalance("999999999");
    submit();

    await screen.findByText(
      "Ensure the balance changes by no more than 99999999.99.",
    );
    expect(balanceInput().getAttribute("aria-invalid")).toBe("true");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("locks the account type", () => {
    renderForm();

    for (const radio of screen.getAllByRole<HTMLInputElement>("radio")) {
      expect(radio.disabled).toBe(true);
    }
  });

  it("saves only the changed values to the account", async () => {
    mockedUpdateAccount.mockResolvedValueOnce(account);
    renderForm();

    fireEvent.change(screen.getByRole("textbox", { name: /^name/i }), {
      target: { value: "  Delta voucher  " },
    });
    submit();

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(mockedUpdateAccount).toHaveBeenCalledWith("42", {
      name: "Delta voucher",
    });
  });

  it("unlinks the brand when the name is typed over", async () => {
    const linked = { ...account, brand_domain: "delta.com" };
    mockedUpdateAccount.mockResolvedValueOnce(linked);
    renderWithProviders(
      <EditAccountModal account={linked} opened onClose={onClose} />,
    );

    fireEvent.change(screen.getByRole("textbox", { name: /^name/i }), {
      target: { value: "Delta voucher" },
    });
    submit();

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(mockedUpdateAccount).toHaveBeenCalledWith("42", {
      name: "Delta voucher",
      brand_domain: "",
    });
  });

  it("saves a newly picked brand", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    enableBrandSearch();
    mockedSearchBrands.mockResolvedValue([
      { name: "Delta Air Lines", domain: "delta.com" },
    ]);
    mockedUpdateAccount.mockResolvedValueOnce(account);
    renderForm();

    await pickBrand("delta");
    submit();

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(mockedUpdateAccount).toHaveBeenCalledWith("42", {
      name: "Delta Air Lines",
      brand_domain: "delta.com",
    });
  });

  it("saves a new expiration date as a calendar date", async () => {
    mockedUpdateAccount.mockResolvedValueOnce(account);
    renderForm();

    fireEvent.change(
      screen.getByRole("textbox", { name: /expiration date/i }),
      { target: { value: "Jan 15, 2027" } },
    );
    submit();

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(mockedUpdateAccount).toHaveBeenCalledWith("42", {
      expires_on: "2027-01-15",
    });
  });

  it("saves a cleared expiration date as null", async () => {
    mockedUpdateAccount.mockResolvedValueOnce(account);
    renderForm();

    fireEvent.change(
      screen.getByRole("textbox", { name: /expiration date/i }),
      { target: { value: "" } },
    );
    submit();

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(mockedUpdateAccount).toHaveBeenCalledWith("42", {
      expires_on: null,
    });
  });

  it("saves a date picked in the native date field on mobile", async () => {
    mockMobileViewport();
    mockedUpdateAccount.mockResolvedValueOnce(account);
    renderForm();

    const expiration =
      screen.getByLabelText<HTMLInputElement>(/expiration date/i);
    expect(expiration.type).toBe("date");
    expect(expiration.value).toBe("2026-12-31");
    fireEvent.change(expiration, { target: { value: "2027-01-15" } });
    submit();

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(mockedUpdateAccount).toHaveBeenCalledWith("42", {
      expires_on: "2027-01-15",
    });
  });

  it("saves a cleared native date field on mobile as null", async () => {
    mockMobileViewport();
    mockedUpdateAccount.mockResolvedValueOnce(account);
    renderForm();

    fireEvent.click(screen.getByRole("button", { name: "Clear date" }));
    submit();

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(mockedUpdateAccount).toHaveBeenCalledWith("42", {
      expires_on: null,
    });
  });

  it("closes without saving when nothing changed", () => {
    renderForm();

    submit();

    expect(onClose).toHaveBeenCalled();
    expect(mockedUpdateAccount).not.toHaveBeenCalled();
  });

  describe("after renaming the account", () => {
    beforeEach(() => {
      renderForm();
      fireEvent.change(screen.getByRole("textbox", { name: /^name/i }), {
        target: { value: "Delta voucher" },
      });
    });

    it("shows an error when the account can't be saved", async () => {
      mockedUpdateAccount.mockRejectedValueOnce(
        new ApiError("Request failed (400)", { status: 400 }),
      );

      submit();

      expect((await screen.findByRole("alert")).textContent).toBe(
        GENERIC_ERROR,
      );
      expect(onClose).not.toHaveBeenCalled();
    });

    it("shows the API's field errors on the matching field", async () => {
      mockedUpdateAccount.mockRejectedValueOnce(
        new ApiError("Request failed (400)", {
          status: 400,
          body: {
            name: ["Ensure this field has no more than 255 characters."],
          },
        }),
      );

      submit();

      expect(
        await screen.findByText(
          "Ensure this field has no more than 255 characters.",
        ),
      ).toBeTruthy();
      expect(
        screen
          .getByRole("textbox", { name: /^name/i })
          .getAttribute("aria-invalid"),
      ).toBe("true");
      expect(screen.queryByRole("alert")).toBeNull();
    });

    it("shows the API's type error under the type field", async () => {
      mockedUpdateAccount.mockRejectedValueOnce(
        new ApiError("Request failed (400)", {
          status: 400,
          body: {
            type: ['"foo" is not a valid choice.'],
          },
        }),
      );

      submit();

      expect(
        await screen.findByText('"foo" is not a valid choice.'),
      ).toBeTruthy();
    });

    it("clears a failed save's error when starting to delete", async () => {
      mockedUpdateAccount.mockRejectedValueOnce(
        new ApiError("Request failed (400)", { status: 400 }),
      );

      submit();
      await screen.findByRole("alert");
      startDelete();

      expect(screen.queryByRole("alert")).toBeNull();
    });

    it("can't start deleting while changes are being saved", async () => {
      mockedUpdateAccount.mockReturnValueOnce(new Promise(() => {}));

      submit();

      await waitFor(() =>
        expect(
          screen.getByRole<HTMLButtonElement>("button", {
            name: "Delete account",
          }).disabled,
        ).toBe(true),
      );
    });
  });

  it("asks for confirmation before deleting", () => {
    renderForm();

    startDelete();

    screen.getByRole("dialog", { name: "Delete Delta credit?" });
    screen.getByText(
      /lose access to this account and its transaction history/i,
    );
    expect(screen.queryByRole("textbox", { name: /^name/i })).toBeNull();
    expect(document.activeElement).toBe(
      screen.getByRole("button", { name: "Cancel" }),
    );
    expect(mockedDeleteAccount).not.toHaveBeenCalled();
  });

  it("keeps unsaved changes when deleting is cancelled", () => {
    renderForm();

    fireEvent.change(screen.getByRole("textbox", { name: /^name/i }), {
      target: { value: "Delta voucher" },
    });
    startDelete();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

    expect(
      screen.getByRole<HTMLInputElement>("textbox", { name: /^name/i }).value,
    ).toBe("Delta voucher");
  });

  describe("at the delete confirmation", () => {
    beforeEach(() => {
      renderForm();
      startDelete();
    });

    it("returns to the form when deleting is cancelled", () => {
      fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

      screen.getByRole("dialog", { name: "Edit account" });
      screen.getByRole("textbox", { name: /^name/i });
      expect(mockedDeleteAccount).not.toHaveBeenCalled();
      expect(onClose).not.toHaveBeenCalled();
    });

    it("returns focus to the delete button when deleting is cancelled", () => {
      fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

      expect(document.activeElement).toBe(
        screen.getByRole("button", { name: "Delete account" }),
      );
    });

    it("deletes the account once confirmed", async () => {
      mockedDeleteAccount.mockResolvedValueOnce(undefined);

      confirmDelete();

      await waitFor(() => expect(onClose).toHaveBeenCalled());
      expect(mockedDeleteAccount).toHaveBeenCalledWith("42");
    });

    it("treats an account that's already gone as deleted", async () => {
      mockedDeleteAccount.mockRejectedValueOnce(
        new ApiError("Not found", {
          status: 404,
          body: { detail: "Not found." },
        }),
      );

      confirmDelete();

      await waitFor(() => expect(onClose).toHaveBeenCalled());
      expect(screen.queryByRole("alert")).toBeNull();
    });

    it("shows an error when the delete request isn't handled by the API", async () => {
      mockedDeleteAccount.mockRejectedValueOnce(
        new ApiError("Not found", { status: 404, body: null }),
      );

      confirmDelete();

      expect((await screen.findByRole("alert")).textContent).toBe(
        GENERIC_ERROR,
      );
      expect(onClose).not.toHaveBeenCalled();
    });

    it("shows an error on a not-found response that isn't the API's", async () => {
      mockedDeleteAccount.mockRejectedValueOnce(
        new ApiError("Not found", {
          status: 404,
          body: { message: "Route not found" },
        }),
      );

      confirmDelete();

      expect((await screen.findByRole("alert")).textContent).toBe(
        GENERIC_ERROR,
      );
      expect(onClose).not.toHaveBeenCalled();
    });

    it("shows an error when the account can't be deleted", async () => {
      mockedDeleteAccount.mockRejectedValueOnce(
        new ApiError("Server error", { status: 500 }),
      );

      confirmDelete();

      expect((await screen.findByRole("alert")).textContent).toBe(
        GENERIC_ERROR,
      );
      screen.getByRole("dialog", { name: "Delete Delta credit?" });
      expect(onClose).not.toHaveBeenCalled();
    });

    it("clears a failed delete's error when returning to the form", async () => {
      mockedDeleteAccount.mockRejectedValueOnce(
        new ApiError("Server error", { status: 500 }),
      );

      confirmDelete();
      await screen.findByRole("alert");
      fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
      startDelete();

      await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
    });

    it("can't be closed while the account is being deleted", async () => {
      mockedDeleteAccount.mockReturnValueOnce(new Promise(() => {}));

      confirmDelete();

      await waitFor(() =>
        expect(
          screen.getByRole<HTMLButtonElement>("button", { name: "Cancel" })
            .disabled,
        ).toBe(true),
      );
      fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });

      expect(onClose).not.toHaveBeenCalled();
    });
  });

  it("closes from the confirmation and reopens on the form", () => {
    const { rerenderWith } = renderForm();

    startDelete();
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });

    expect(onClose).toHaveBeenCalled();

    rerenderWith({ opened: false });
    rerenderWith({ opened: true });

    screen.getByRole("dialog", { name: "Edit account" });
  });

  it("opens another account on the form, not its confirmation", () => {
    const other = makeAccount({ id: "43", name: "United credit" });
    const { rerenderWith } = renderForm();

    startDelete();
    rerenderWith({ opened: false });
    rerenderWith({ account: other, opened: true });

    screen.getByRole("dialog", { name: "Edit account" });
  });

  it("shows the form when the account changes while open", () => {
    const other = makeAccount({ id: "43", name: "United credit" });
    const { rerenderWith } = renderForm();

    startDelete();
    rerenderWith({ account: other, opened: true });

    screen.getByRole("dialog", { name: "Edit account" });
  });

  it("opens full screen on mobile", () => {
    mockMobileViewport();
    renderForm();

    expect(screen.getByRole("dialog").hasAttribute("data-full-screen")).toBe(
      true,
    );
  });

  it("doesn't show the delete confirmation full screen on mobile", () => {
    mockMobileViewport();
    renderForm();

    startDelete();

    expect(screen.getByRole("dialog").hasAttribute("data-full-screen")).toBe(
      false,
    );
  });

  it("doesn't open full screen on desktop", () => {
    renderForm();

    expect(screen.getByRole("dialog").hasAttribute("data-full-screen")).toBe(
      false,
    );
  });

  it("orders the actions Delete account, Cancel, then Save on mobile", () => {
    mockMobileViewport();
    renderForm();

    const actions = ["Delete account", "Cancel", "Save changes"];
    const names = screen
      .getAllByRole("button")
      .map((button) => button.textContent)
      .filter((name) => actions.includes(name ?? ""));
    expect(names).toEqual(actions);
  });
});
