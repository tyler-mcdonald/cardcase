import { useMemo } from "react";
import { apiFormErrors } from "@/lib/api/errors";
import type { AccountFormValues } from "./AccountForm";

const FORM_FIELDS = [
  "name",
  "type",
  "expires_on",
  "description",
  "balance",
] as const satisfies readonly (keyof AccountFormValues)[];

const FIELD_ALIASES = {
  initial_balance: "balance",
  brand_domain: "name",
} satisfies Record<string, (typeof FORM_FIELDS)[number]>;

/** Turns an account form mutation error into per-field messages and a general form message. */
export function useAccountFormErrors(error: Error | null) {
  return useMemo(
    () => apiFormErrors(error, FORM_FIELDS, FIELD_ALIASES),
    [error],
  );
}
