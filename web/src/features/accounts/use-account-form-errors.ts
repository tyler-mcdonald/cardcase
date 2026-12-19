import { useMemo } from "react";
import { apiFormErrors } from "@/lib/api/errors";
import type { AccountFormValues } from "./AccountForm";

const FORM_FIELDS = {
  name: ["brand_domain"],
  type: [],
  expires_on: [],
  description: [],
  balance: ["initial_balance"],
} satisfies Partial<Record<keyof AccountFormValues, readonly string[]>>;

/** Turns an account form mutation error into per-field messages and a general form message. */
export function useAccountFormErrors(error: Error | null) {
  return useMemo(() => apiFormErrors(error, FORM_FIELDS), [error]);
}
