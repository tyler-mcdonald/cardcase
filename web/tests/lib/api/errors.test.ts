import { describe, expect, it } from "vitest";
import {
  apiErrorMessage,
  apiErrorMessages,
  apiFormErrors,
  parseApiErrors,
  isClientError,
  ApiError,
  GENERIC_ERROR,
} from "@/lib/api/errors";

describe("apiErrorMessage", () => {
  it("returns the specific message from an ApiError's body", () => {
    const error = new ApiError("Bad Request", {
      status: 400,
      body: {
        status: 400,
        errors: [{ message: "Incorrect code." }],
      },
    });

    expect(apiErrorMessage(error)).toBe("Incorrect code.");
  });

  it("returns a field error's message when there's no general message", () => {
    const error = validationError({ amount: ["Too large."] });

    expect(apiErrorMessage(error)).toBe("Too large.");
  });

  it("falls back to a generic message for an ApiError with no body message", () => {
    const error = new ApiError("Server Error", { status: 500 });

    expect(apiErrorMessage(error)).toBe(GENERIC_ERROR);
  });

  it("falls back to a generic message for a non-ApiError", () => {
    expect(apiErrorMessage(new Error("network down"))).toBe(GENERIC_ERROR);
  });
});

function validationError(body: unknown) {
  return new ApiError("Request failed (400)", { status: 400, body });
}

describe("parseApiErrors", () => {
  it("parses an error list into field errors and a general error", () => {
    const error = validationError({
      status: 400,
      errors: [
        { message: "Enter a valid email.", param: "email" },
        { message: "Too many attempts." },
        { message: "Ignored.", param: "email" },
      ],
    });

    expect(parseApiErrors(error)).toEqual({
      fieldErrors: { email: "Enter a valid email." },
      formError: "Too many attempts.",
    });
  });

  it("parses a field map into field errors and a general error", () => {
    const error = validationError({
      name: ["Too long.", "Invalid."],
      non_field_errors: ["You can only have up to 50 accounts."],
    });

    expect(parseApiErrors(error)).toEqual({
      fieldErrors: { name: "Too long." },
      formError: "You can only have up to 50 accounts.",
    });
  });

  it("ignores a field map outside a validation error", () => {
    const error = new ApiError("Request failed (404)", {
      status: 404,
      body: { detail: "Not found." },
    });

    expect(parseApiErrors(error)).toEqual({ fieldErrors: {}, formError: null });
  });

  it("is empty for a non-ApiError", () => {
    expect(parseApiErrors(new Error("boom"))).toEqual({
      fieldErrors: {},
      formError: null,
    });
  });
});

describe("apiFormErrors", () => {
  it("keeps errors for the form's fields", () => {
    const error = validationError({ name: ["Too long."] });

    expect(apiFormErrors(error, ["name"])).toEqual({
      fieldErrors: { name: "Too long." },
      formError: null,
    });
  });

  it("shows an aliased field's error on its form field", () => {
    const error = validationError({ initial_balance: ["Too large."] });

    expect(
      apiFormErrors(error, ["balance"], { initial_balance: "balance" }),
    ).toEqual({ fieldErrors: { balance: "Too large." }, formError: null });
  });

  it("shows an error for a field the form doesn't show as the general error", () => {
    const error = validationError({ name: ["Too long."], color: ["Invalid."] });

    expect(apiFormErrors(error, ["name"])).toEqual({
      fieldErrors: { name: "Too long." },
      formError: "Invalid.",
    });
  });

  it("falls back to a generic general error", () => {
    expect(
      apiFormErrors(new ApiError("Server Error", { status: 500 }), ["name"]),
    ).toEqual({ fieldErrors: {}, formError: GENERIC_ERROR });
  });

  it("is empty without an error", () => {
    expect(apiFormErrors(null, ["name"])).toEqual({
      fieldErrors: {},
      formError: null,
    });
  });
});

describe("apiErrorMessages", () => {
  it("lists the general error and each field error", () => {
    const error = validationError({
      amount: ["Too large."],
      non_field_errors: ["Account is closed."],
    });

    expect(apiErrorMessages(error)).toEqual([
      "Account is closed.",
      "Too large.",
    ]);
  });

  it("falls back to a generic message", () => {
    expect(apiErrorMessages(new Error("boom"))).toEqual([GENERIC_ERROR]);
  });
});

describe("isClientError", () => {
  it("is true for a 4xx API error", () => {
    expect(isClientError(new ApiError("Not found", { status: 404 }))).toBe(
      true,
    );
  });

  it("is false for a 5xx API error", () => {
    expect(isClientError(new ApiError("Server error", { status: 500 }))).toBe(
      false,
    );
  });

  it("is false for a network failure", () => {
    expect(isClientError(new ApiError("Network error"))).toBe(false);
  });

  it("is false for a non-API error", () => {
    expect(isClientError(new Error("boom"))).toBe(false);
  });
});
