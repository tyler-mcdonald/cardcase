import { waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { listAllAccounts } from "@/features/accounts/api";
import { useAccountFilter } from "@/features/accounts/use-account-filter";
import { makeAccount } from "@tests/features/accounts/factories";
import { makePage } from "@tests/lib/api/factories";
import { renderWithQueryClient } from "@tests/render";

vi.mock("@/features/accounts/api");

const mockedListAllAccounts = vi.mocked(listAllAccounts);

const starbucks = makeAccount({ id: "starbucks-id", name: "Starbucks" });

/** Renders the hook filtering by `accountId`, with the given accounts loaded. */
function renderFilter(accountId: string | undefined) {
  mockedListAllAccounts.mockResolvedValue(makePage([starbucks]));
  const onUnknown = vi.fn();
  const { result } = renderWithQueryClient(() =>
    useAccountFilter({ accountId, onUnknown }),
  );
  return { result, onUnknown };
}

describe("useAccountFilter", () => {
  it("confirms a filter on one of the user's accounts", async () => {
    const { result, onUnknown } = renderFilter("starbucks-id");

    await waitFor(() =>
      expect(result.current.hook.knownAccountId).toBe("starbucks-id"),
    );
    expect(onUnknown).not.toHaveBeenCalled();
  });

  it("reports a filter on an account the user doesn't have", async () => {
    const { result, onUnknown } = renderFilter("deleted-id");

    await waitFor(() => expect(onUnknown).toHaveBeenCalledOnce());
    expect(result.current.hook.knownAccountId).toBeUndefined();
  });

  it("labels accounts from the loaded accounts", async () => {
    const { result } = renderFilter(undefined);

    await waitFor(() =>
      expect(result.current.hook.labels?.get("starbucks-id")).toEqual({
        name: "Starbucks",
      }),
    );
    expect(
      result.current.hook.accountLabel({ id: "other-id", name: "Other" }),
    ).toEqual({ name: "Other" });
  });
});
