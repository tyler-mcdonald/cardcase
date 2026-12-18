import { describe, expect, it } from "vitest";
import {
  changedFields,
  toTransactionInput,
  transactionFormFrom,
  type TransactionFormValues,
  validateTransactionForm,
} from "@/features/transactions/transaction-form";
import { makeTransaction } from "@tests/features/transactions/factories";

/** A valid form, with any values overridden. */
function makeForm(
  overrides: Partial<TransactionFormValues> = {},
): TransactionFormValues {
  return {
    accountId: "starbucks-id",
    occurredOn: "2026-09-30",
    description: "Latte",
    outflow: "4.75",
    inflow: "",
    ...overrides,
  };
}

describe("toTransactionInput", () => {
  it("sends an outflow as a negative amount", () => {
    expect(toTransactionInput(makeForm({ outflow: "4.75" })).amount).toBe(
      "-4.75",
    );
  });

  it("sends an inflow as a positive amount", () => {
    expect(
      toTransactionInput(makeForm({ outflow: "", inflow: "150" })).amount,
    ).toBe("150.00");
  });

  it("rounds a numeric amount to two decimals", () => {
    expect(toTransactionInput(makeForm({ outflow: 4.5 })).amount).toBe("-4.50");
  });

  it("trims the description", () => {
    expect(
      toTransactionInput(makeForm({ description: "  Latte  " })).description,
    ).toBe("Latte");
  });

  it("sends the date as given", () => {
    expect(
      toTransactionInput(makeForm({ occurredOn: "2026-09-28" })).occurred_on,
    ).toBe("2026-09-28");
  });
});

describe("transactionFormFrom", () => {
  it("puts a negative amount under outflow", () => {
    const form = transactionFormFrom(makeTransaction({ amount: "-4.5" }));

    expect(form.outflow).toBe("4.50");
    expect(form.inflow).toBe("");
  });

  it("puts a positive amount under inflow", () => {
    const form = transactionFormFrom(makeTransaction({ amount: "150" }));

    expect(form.outflow).toBe("");
    expect(form.inflow).toBe("150.00");
  });
});

describe("changedFields", () => {
  const latte = makeTransaction({
    amount: "-4.75",
    description: "Latte",
    occurred_on: "2026-09-28",
  });
  const unchanged = {
    amount: "-4.75",
    description: "Latte",
    occurred_on: "2026-09-28",
  };

  it("returns only the fields that differ", () => {
    expect(
      changedFields(latte, {
        ...unchanged,
        description: "Mocha",
        occurred_on: "2026-09-25",
      }),
    ).toEqual({ description: "Mocha", occurred_on: "2026-09-25" });
  });

  it("returns nothing when no field changed", () => {
    expect(changedFields(latte, unchanged)).toEqual({});
  });

  it("treats an amount written differently but equal in value as unchanged", () => {
    expect(
      changedFields(makeTransaction({ ...unchanged, amount: "-4.5" }), {
        ...unchanged,
        amount: "-4.50",
      }),
    ).toEqual({});
  });

  it("treats a sign change as a changed amount", () => {
    expect(changedFields(latte, { ...unchanged, amount: "4.75" })).toEqual({
      amount: "4.75",
    });
  });
});

describe("validateTransactionForm", () => {
  it("accepts a form with an account, a date, and an amount", () => {
    expect(validateTransactionForm(makeForm())).toEqual({
      accountId: null,
      occurredOn: null,
      amount: null,
    });
  });

  it("requires an account", () => {
    expect(
      validateTransactionForm(makeForm({ accountId: null })).accountId,
    ).toBe("Account is required");
  });

  it("requires a date", () => {
    expect(
      validateTransactionForm(makeForm({ occurredOn: null })).occurredOn,
    ).toBe("Date is required");
  });

  it("requires an outflow or an inflow", () => {
    expect(
      validateTransactionForm(makeForm({ outflow: "", inflow: "" })).amount,
    ).toBe("Enter either an outflow or an inflow");
  });

  it("accepts an inflow alone", () => {
    expect(
      validateTransactionForm(makeForm({ outflow: "", inflow: "20" })).amount,
    ).toBeNull();
  });

  it("rejects a zero amount", () => {
    expect(
      validateTransactionForm(makeForm({ outflow: "0", inflow: "" })).amount,
    ).toBe("Enter either an outflow or an inflow");
  });
});
