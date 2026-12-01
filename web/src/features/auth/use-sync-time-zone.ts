import { useEffect } from "react";
import { useUpdateMe } from "./queries";
import type { User } from "./types";

export function browserTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

/** Stores the browser's time zone on the user when it differs from theirs. */
export function useSyncTimeZone(user: User | null | undefined) {
  const { mutate } = useUpdateMe();
  const storedTimeZone = user?.time_zone;
  const userId = user?.id;

  useEffect(() => {
    if (!userId) return;
    const timeZone = browserTimeZone();
    if (timeZone !== storedTimeZone)
      mutate({ userId, update: { time_zone: timeZone } });
  }, [userId, storedTimeZone, mutate]);
}
