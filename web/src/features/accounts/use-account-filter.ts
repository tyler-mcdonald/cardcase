import { useEffect, useEffectEvent, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { accountLabeler, accountLabels } from "./labels";
import { hasAccount } from "./lookup";
import { allAccountsQuery } from "./queries";
import type { Account } from "./types";

/** True when the accounts have loaded and `id` isn't one of them, e.g. a stale link to a deleted account. */
function isUnknownAccount(
  accounts: Account[] | undefined,
  id: string | undefined,
): boolean {
  return (
    accounts !== undefined && id !== undefined && !hasAccount(accounts, id)
  );
}

/** The filtered account's id, once it's confirmed to be one of the user's accounts. */
function knownAccountId(
  accounts: Account[] | undefined,
  id: string | undefined,
): string | undefined {
  return accounts && id && hasAccount(accounts, id) ? id : undefined;
}

/** Resolves an account filter against the user's accounts, calling `onUnknown` once a settled fetch rules it out (cached accounts during a refetch may predate it). */
export function useAccountFilter({
  accountId,
  onUnknown,
}: {
  accountId: string | undefined;
  onUnknown: () => void;
}) {
  const {
    data: accounts,
    isPending,
    isSuccess,
    isFetching,
  } = useQuery(allAccountsQuery());
  const labels = useMemo(() => accounts && accountLabels(accounts), [accounts]);
  const accountLabel = useMemo(() => accountLabeler(labels), [labels]);
  const isUnknown =
    isSuccess && !isFetching && isUnknownAccount(accounts, accountId);
  const clearUnknown = useEffectEvent(onUnknown);
  useEffect(() => {
    if (isUnknown) {
      clearUnknown();
    }
  }, [isUnknown]);

  return {
    labels,
    accountLabel,
    knownAccountId: knownAccountId(accounts, accountId),
    isAccountsPending: isPending,
  };
}
