// Turns an account form mutation error into what AccountForm displays: a
// message under each field the API rejected, or a single form-level message
// when the error isn't about a specific field.

import { useMemo } from "react";
import { apiErrorMessage, apiFieldErrors } from "@/lib/api/errors";
import type { AccountCreateInput, AccountUpdate } from "./types";

const API_FIELDS = [
  "name",
  "type",
  "expires_on",
  "description",
  "initial_balance",
  "balance",
] as const satisfies readonly (
  keyof AccountCreateInput | keyof AccountUpdate
)[];

/** Shows the API's initial balance error on the form's single balance field. */
function toFormFieldErrors({
  initial_balance,
  ...errors
}: Record<string, string>): Record<string, string> {
  return initial_balance ? { ...errors, balance: initial_balance } : errors;
}

export function useAccountFormErrors(error: Error | null) {
  return useMemo(() => {
    const fieldErrors = toFormFieldErrors(apiFieldErrors(error, API_FIELDS));
    const hasFieldErrors = Object.keys(fieldErrors).length > 0;
    const formError = error && !hasFieldErrors ? apiErrorMessage(error) : null;
    return { fieldErrors, formError };
  }, [error]);
}
