import { afterEach, describe, expect, it, vi } from "vitest";
import { request } from "@/lib/api/client";
import { ApiError } from "@/lib/api/errors";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** Stubs a fetch that hangs until aborted, or until `respond` is called. */
function stubPendingFetch() {
  let respond: (response: Response) => void = () => {};
  vi.stubGlobal(
    "fetch",
    vi.fn(
      (_url: URL, init: RequestInit) =>
        new Promise<Response>((resolve, reject) => {
          respond = resolve;
          init.signal?.addEventListener("abort", () =>
            reject(init.signal?.reason),
          );
        }),
    ),
  );
  return { respond: (response: Response) => respond(response) };
}

function stubStalledBody(
  signal: AbortSignal,
  status: { ok: boolean; status: number },
) {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue({
      ...status,
      json: () =>
        new Promise((_resolve, reject) => {
          signal.addEventListener("abort", () => reject(signal.reason));
        }),
    }),
  );
}

function stubTimeout() {
  const timeout = new AbortController();
  const timeoutSpy = vi
    .spyOn(AbortSignal, "timeout")
    .mockReturnValue(timeout.signal);
  return { timeout, timeoutSpy };
}

describe("api client", () => {
  it("parses and returns the JSON body on success", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ id: 1, name: "Thing" }), {
        status: 200,
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(request("GET", "/things/1")).resolves.toEqual({
      id: 1,
      name: "Thing",
    });
    expect(fetchMock.mock.calls[0][0]).toEqual(
      new URL("/things/1", import.meta.env.VITE_API_URL),
    );
  });

  it("resolves to null without a body on a 204 response", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response(null, { status: 204 })),
    );

    await expect(request("DELETE", "/things/1")).resolves.toBeNull();
  });

  it("throws ApiError with status and parsed body on a non-2xx response", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ detail: "Not found" }), {
          status: 404,
        }),
      ),
    );

    await expect(request("GET", "/things")).rejects.toMatchObject({
      name: "ApiError",
      status: 404,
      body: { detail: "Not found" },
    });
  });

  it("wraps a network failure into ApiError", async () => {
    const failure = new TypeError("Failed to fetch");
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(failure));

    const error = await request("GET", "/things").catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ message: "Request failed", cause: failure });
  });

  it("gives up on a load once it times out", async () => {
    stubPendingFetch();
    const { timeout, timeoutSpy } = stubTimeout();

    const pending = request("GET", "/things");
    timeout.abort(new DOMException("timed out", "TimeoutError"));

    await expect(pending).rejects.toBeInstanceOf(ApiError);
    expect(timeoutSpy).toHaveBeenCalledWith(15_000);
  });

  it("keeps the status of a failed load whose body times out", async () => {
    const { timeout } = stubTimeout();
    stubStalledBody(timeout.signal, { ok: false, status: 403 });

    const pending = request("GET", "/things");
    await vi.waitFor(() => expect(fetch).toHaveBeenCalled());
    timeout.abort(new DOMException("timed out", "TimeoutError"));

    await expect(pending).rejects.toMatchObject({
      name: "ApiError",
      status: 403,
    });
  });

  it("gives up on a successful load whose body times out", async () => {
    const { timeout } = stubTimeout();
    stubStalledBody(timeout.signal, { ok: true, status: 200 });

    const pending = request("GET", "/things");
    await vi.waitFor(() => expect(fetch).toHaveBeenCalled());
    timeout.abort(new DOMException("timed out", "TimeoutError"));

    await expect(pending).rejects.toBeInstanceOf(ApiError);
  });

  it("does not time out a save", async () => {
    const { timeout, timeoutSpy } = stubTimeout();
    const { respond } = stubPendingFetch();

    const pending = request("POST", "/things", { body: "{}" });
    timeout.abort(new DOMException("timed out", "TimeoutError"));
    respond(new Response(JSON.stringify({ id: 1 }), { status: 201 }));

    await expect(pending).resolves.toEqual({ id: 1 });
    expect(timeoutSpy).not.toHaveBeenCalled();
  });

  it("sends requests to the page's own address when no API URL is set", async () => {
    vi.stubEnv("VITE_API_URL", "");
    vi.resetModules();
    const { request: requestSameOrigin } = await import("@/lib/api/client");
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    await requestSameOrigin("GET", "/things/1");

    expect(fetchMock.mock.calls[0][0]).toEqual(
      new URL("/things/1", window.location.origin),
    );
  });
});
