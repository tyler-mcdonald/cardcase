import { SESSION_CHANNEL_NAME } from "@/features/auth/session-channel";

const otherTabs: BroadcastChannel[] = [];

/** Opens the session channel as another tab would, closed by `closeOtherTabs`. */
export function openOtherTab(): BroadcastChannel {
  const channel = new BroadcastChannel(SESSION_CHANNEL_NAME);
  otherTabs.push(channel);
  return channel;
}

/** Opens another tab and collects every message it receives. */
export function listenAsOtherTab(): unknown[] {
  const received: unknown[] = [];
  openOtherTab().addEventListener("message", (event) =>
    received.push(event.data),
  );
  return received;
}

/** Closes every channel opened by `openOtherTab`. */
export function closeOtherTabs(): void {
  otherTabs.splice(0).forEach((channel) => channel.close());
}
