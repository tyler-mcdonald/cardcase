import { fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createAccount } from "@/features/accounts/api";
import { CreateAccountModal } from "@/features/accounts/CreateAccountModal";
import { searchBrands } from "@/features/brands/api";
import { ApiError, GENERIC_ERROR } from "@/lib/api/errors";
import { renderWithProviders } from "@tests/render";
import {
  enableBrandSearchWithFakeTimers,
  pickBrand,
} from "@tests/features/brands/search";
import { makeAccount } from "@tests/features/accounts/factories";
import { mockMobileViewport } from "@tests/viewport";

vi.mock("@/features/accounts/api");
vi.mock("@/features/brands/api");

const mockedCreateAccount = vi.mocked(createAccount);
const mockedSearchBrands = vi.mocked(searchBrands);

afterEach(() => {
  vi.useRealTimers();
});

function renderForm() {
  const onCreated = vi.fn();
  const onClose = vi.fn();
  renderWithProviders(
    <CreateAccountModal opened onCreated={onCreated} onClose={onClose} />,
  );
  return { onCreated, onClose };
}

function submit() {
  fireEvent.click(screen.getByRole("button", { name: "Add account" }));
}

function submittedInput() {
  return mockedCreateAccount.mock.calls[0][0];
}

describe("CreateAccountModal", () => {
  it("creates the account from the entered values", async () => {
    mockedCreateAccount.mockResolvedValueOnce(makeAccount());
    const { onCreated } = renderForm();

    fireEvent.change(screen.getByRole("textbox", { name: /^name/i }), {
      target: { value: "  Delta credit  " },
    });
    fireEvent.click(screen.getByRole("radio", { name: "Flight credit" }));
    fireEvent.change(screen.getByRole("textbox", { name: /description/i }), {
      target: { value: "Cancelled flight" },
    });
    submit();

    await waitFor(() => expect(onCreated).toHaveBeenCalled());
    expect(submittedInput()).toEqual({
      name: "Delta credit",
      type: "flight_credit",
      brand_domain: "",
      description: "Cancelled flight",
      expires_on: null,
      initial_balance: "0.00",
    });
  });

  it("links the picked brand", async () => {
    enableBrandSearchWithFakeTimers();
    mockedSearchBrands.mockResolvedValue([
      { name: "Starbucks", domain: "starbucks.com" },
    ]);
    mockedCreateAccount.mockResolvedValueOnce(makeAccount());
    const { onCreated } = renderForm();

    await pickBrand("starb");
    submit();

    await waitFor(() => expect(onCreated).toHaveBeenCalled());
    expect(submittedInput()).toMatchObject({
      name: "Starbucks",
      brand_domain: "starbucks.com",
    });
  });

  it("unlinks the brand when the name is typed over", async () => {
    enableBrandSearchWithFakeTimers();
    mockedSearchBrands.mockResolvedValue([
      { name: "Starbucks", domain: "starbucks.com" },
    ]);
    mockedCreateAccount.mockResolvedValueOnce(makeAccount());
    const { onCreated } = renderForm();

    await pickBrand("starb");
    fireEvent.change(screen.getByRole("textbox", { name: /^name/i }), {
      target: { value: "Starbucks Reserve" },
    });
    submit();

    await waitFor(() => expect(onCreated).toHaveBeenCalled());
    expect(submittedInput()).toMatchObject({
      name: "Starbucks Reserve",
      brand_domain: "",
    });
  });

  it("submits the entered initial balance", async () => {
    mockedCreateAccount.mockResolvedValueOnce(makeAccount());
    const { onCreated } = renderForm();

    fireEvent.change(screen.getByRole("textbox", { name: /^name/i }), {
      target: { value: "Starbucks" },
    });
    fireEvent.change(
      screen.getByRole("textbox", { name: /initial balance/i }),
      {
        target: { value: "100" },
      },
    );
    submit();

    await waitFor(() => expect(onCreated).toHaveBeenCalled());
    expect(submittedInput()).toMatchObject({ initial_balance: "100.00" });
  });

  it("requires an initial balance", () => {
    renderForm();

    fireEvent.change(screen.getByRole("textbox", { name: /^name/i }), {
      target: { value: "Starbucks" },
    });
    const initialBalance = screen.getByRole<HTMLInputElement>("textbox", {
      name: /initial balance/i,
    });
    fireEvent.change(initialBalance, { target: { value: "" } });
    submit();

    expect(initialBalance.validity.valueMissing).toBe(true);
    expect(mockedCreateAccount).not.toHaveBeenCalled();
  });

  it("ignores a minus sign in the initial balance", async () => {
    mockedCreateAccount.mockResolvedValueOnce(makeAccount());
    const { onCreated } = renderForm();

    fireEvent.change(screen.getByRole("textbox", { name: /^name/i }), {
      target: { value: "Starbucks" },
    });
    fireEvent.change(
      screen.getByRole("textbox", { name: /initial balance/i }),
      {
        target: { value: "-5" },
      },
    );
    submit();

    await waitFor(() => expect(onCreated).toHaveBeenCalled());
    expect(submittedInput()).toMatchObject({ initial_balance: "5.00" });
  });

  it("rejects a non-numeric initial balance", async () => {
    renderForm();

    fireEvent.change(screen.getByRole("textbox", { name: /^name/i }), {
      target: { value: "Starbucks" },
    });
    fireEvent.change(
      screen.getByRole("textbox", { name: /initial balance/i }),
      {
        target: { value: "." },
      },
    );
    submit();

    expect(
      await screen.findByText("Initial balance must be a number"),
    ).toBeTruthy();
    expect(mockedCreateAccount).not.toHaveBeenCalled();
  });

  it("shows the API's error under the initial balance", async () => {
    mockedCreateAccount.mockRejectedValueOnce(
      new ApiError("Request failed (400)", {
        status: 400,
        body: {
          initial_balance: [
            "Ensure that there are no more than 10 digits in total.",
          ],
        },
      }),
    );
    renderForm();

    fireEvent.change(screen.getByRole("textbox", { name: /^name/i }), {
      target: { value: "Starbucks" },
    });
    submit();

    expect(
      await screen.findByText(
        "Ensure that there are no more than 10 digits in total.",
      ),
    ).toBeTruthy();
    expect(
      screen
        .getByRole("textbox", { name: /initial balance/i })
        .getAttribute("aria-invalid"),
    ).toBe("true");
  });

  it("shows the API's account limit error", async () => {
    mockedCreateAccount.mockRejectedValueOnce(
      new ApiError("Request failed (400)", {
        status: 400,
        body: { non_field_errors: ["You can only have up to 50 accounts."] },
      }),
    );
    renderForm();

    fireEvent.change(screen.getByRole("textbox", { name: /^name/i }), {
      target: { value: "Starbucks" },
    });
    submit();

    expect((await screen.findByRole("alert")).textContent).toBe(
      "You can only have up to 50 accounts.",
    );
  });

  it("shows the API's brand domain error under the name", async () => {
    mockedCreateAccount.mockRejectedValueOnce(
      new ApiError("Request failed (400)", {
        status: 400,
        body: { brand_domain: ["Enter a valid domain."] },
      }),
    );
    renderForm();

    fireEvent.change(screen.getByRole("textbox", { name: /^name/i }), {
      target: { value: "Starbucks" },
    });
    submit();

    expect(await screen.findByText("Enter a valid domain.")).toBeTruthy();
    expect(
      screen
        .getByRole("textbox", { name: /^name/i })
        .getAttribute("aria-invalid"),
    ).toBe("true");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("shows an API error for a field the form doesn't show", async () => {
    mockedCreateAccount.mockRejectedValueOnce(
      new ApiError("Request failed (400)", {
        status: 400,
        body: { currency: ["Not supported."] },
      }),
    );
    renderForm();

    fireEvent.change(screen.getByRole("textbox", { name: /^name/i }), {
      target: { value: "Starbucks" },
    });
    submit();

    expect((await screen.findByRole("alert")).textContent).toBe(
      "Not supported.",
    );
  });

  it("submits the expiration date as a calendar date", async () => {
    mockedCreateAccount.mockResolvedValueOnce(makeAccount());
    const { onCreated } = renderForm();

    fireEvent.change(screen.getByRole("textbox", { name: /^name/i }), {
      target: { value: "Starbucks" },
    });
    fireEvent.change(
      screen.getByRole("textbox", { name: /expiration date/i }),
      { target: { value: "Dec 31, 2026" } },
    );
    submit();

    await waitFor(() => expect(onCreated).toHaveBeenCalled());
    expect(submittedInput()).toMatchObject({
      expires_on: "2026-12-31",
    });
  });

  it("requires a name", async () => {
    renderForm();

    fireEvent.change(screen.getByRole("textbox", { name: /^name/i }), {
      target: { value: "   " },
    });
    submit();

    expect(await screen.findByText("Name is required")).toBeTruthy();
    expect(mockedCreateAccount).not.toHaveBeenCalled();
  });

  it("shows an error when the account can't be created", async () => {
    mockedCreateAccount.mockRejectedValueOnce(
      new ApiError("Request failed (400)", { status: 400 }),
    );
    const { onCreated } = renderForm();

    fireEvent.change(screen.getByRole("textbox", { name: /^name/i }), {
      target: { value: "Amazon" },
    });
    submit();

    expect((await screen.findByRole("alert")).textContent).toBe(GENERIC_ERROR);
    expect(onCreated).not.toHaveBeenCalled();
  });

  it("cancels without creating", () => {
    const { onClose } = renderForm();

    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

    expect(onClose).toHaveBeenCalled();
    expect(mockedCreateAccount).not.toHaveBeenCalled();
  });

  it("doesn't offer to delete an account that doesn't exist yet", () => {
    renderForm();

    expect(screen.queryByRole("button", { name: "Delete account" })).toBeNull();
  });

  it("opens full screen on mobile", () => {
    mockMobileViewport();
    renderForm();

    expect(screen.getByRole("dialog").hasAttribute("data-full-screen")).toBe(
      true,
    );
  });

  it("puts Cancel before Add account on mobile", () => {
    mockMobileViewport();
    renderForm();

    const actions = ["Cancel", "Add account"];
    const names = screen
      .getAllByRole("button")
      .map((button) => button.textContent)
      .filter((name) => actions.includes(name ?? ""));
    expect(names).toEqual(actions);
  });

  it("doesn't open full screen on desktop", () => {
    renderForm();

    expect(screen.getByRole("dialog").hasAttribute("data-full-screen")).toBe(
      false,
    );
  });
});
