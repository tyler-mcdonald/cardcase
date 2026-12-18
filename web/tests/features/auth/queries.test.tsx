import { renderHook, waitFor } from "@testing-library/react";
import { useQueryClient } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  sessionQuery,
  useConfirmLoginCode,
  useDeleteUserAccount,
  useLogout,
} from "@/features/auth/queries";
import { allAccountsQuery } from "@/features/accounts/queries";
import { confirmLoginCode, deleteMe, logout } from "@/features/auth/api";
import {
  SESSION_CHANNEL_NAME,
  USER_CHANGED_MESSAGE,
} from "@/features/auth/session-channel";
import { makeAccount } from "@tests/features/accounts/factories";
import { TestProviders } from "@tests/TestProviders";
import {
  makeUser,
  sessionResponse,
  TEST_USER,
} from "@tests/features/auth/fixtures";

vi.mock("@/features/auth/api");

const mockedConfirmLoginCode = vi.mocked(confirmLoginCode);
const mockedLogout = vi.mocked(logout);
const mockedDeleteMe = vi.mocked(deleteMe);

const CACHED_ACCOUNTS_KEY = allAccountsQuery().queryKey;
const SESSION_KEY = sessionQuery().queryKey;

function renderWithQueryClient<T>(useHook: () => T) {
  return renderHook(
    () => ({ hook: useHook(), queryClient: useQueryClient() }),
    { wrapper: TestProviders },
  );
}

function mockLogoutSuccess() {
  mockedLogout.mockResolvedValueOnce(sessionResponse(null));
}

const otherTabs: BroadcastChannel[] = [];

function listenAsOtherTab() {
  const channel = new BroadcastChannel(SESSION_CHANNEL_NAME);
  otherTabs.push(channel);
  const received: unknown[] = [];
  channel.addEventListener("message", (event) => received.push(event.data));
  return received;
}

afterEach(() => {
  otherTabs.splice(0).forEach((channel) => channel.close());
});

describe("auth queries", () => {
  it("clears other session-prefixed queries on logout", async () => {
    mockLogoutSuccess();
    const { result } = renderWithQueryClient(useLogout);
    const queryClient = result.current.queryClient;
    queryClient.setQueryData(["session", "extra"], "previous user");

    result.current.hook.mutate();

    await waitFor(() => expect(result.current.hook.isSuccess).toBe(true));
    expect(queryClient.getQueryData(["session", "extra"])).toBeUndefined();
  });

  it("clears cached accounts when login confirm succeeds", async () => {
    const user = makeUser({ email: "b@example.com" });
    mockedConfirmLoginCode.mockResolvedValueOnce(sessionResponse(user));
    const { result } = renderWithQueryClient(useConfirmLoginCode);
    result.current.queryClient.setQueryData(CACHED_ACCOUNTS_KEY, [
      makeAccount(),
    ]);

    result.current.hook.mutate("123456");

    await waitFor(() => expect(result.current.hook.isSuccess).toBe(true));
    expect(
      result.current.queryClient.getQueryData(CACHED_ACCOUNTS_KEY),
    ).toBeUndefined();
    expect(result.current.queryClient.getQueryData(SESSION_KEY)).toEqual(user);
  });

  it("signs out locally and clears cached data when account deletion succeeds", async () => {
    mockedDeleteMe.mockResolvedValueOnce(null);
    const received = listenAsOtherTab();
    const { result } = renderWithQueryClient(useDeleteUserAccount);
    const queryClient = result.current.queryClient;
    queryClient.setQueryData(SESSION_KEY, TEST_USER);
    queryClient.setQueryData(CACHED_ACCOUNTS_KEY, [makeAccount()]);

    result.current.hook.mutate();

    await waitFor(() => expect(result.current.hook.isSuccess).toBe(true));
    expect(queryClient.getQueryData(SESSION_KEY)).toBeNull();
    expect(queryClient.getQueryData(CACHED_ACCOUNTS_KEY)).toBeUndefined();
    await waitFor(() => expect(received).toEqual([USER_CHANGED_MESSAGE]));
  });

  it("does not announce a user change when the session user stays the same", async () => {
    const user = makeUser({ email: "b@example.com" });
    mockedConfirmLoginCode.mockResolvedValueOnce(sessionResponse(user));
    const received = listenAsOtherTab();
    const { result } = renderWithQueryClient(useConfirmLoginCode);
    result.current.queryClient.setQueryData(SESSION_KEY, user);

    result.current.hook.mutate("123456");

    await waitFor(() => expect(result.current.hook.isSuccess).toBe(true));
    const sentinel = new BroadcastChannel(SESSION_CHANNEL_NAME);
    otherTabs.push(sentinel);
    sentinel.postMessage("sentinel");
    await waitFor(() => expect(received).toContain("sentinel"));
    expect(received).toEqual(["sentinel"]);
  });
});
