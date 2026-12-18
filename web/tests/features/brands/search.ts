import { act, fireEvent, screen } from "@testing-library/react";
import { vi } from "vitest";
import type { SearchResult } from "@/features/brands/api";

const SEARCH_DEBOUNCE_MS = 300;

/** Turns on brand search by giving it a client ID. */
function enableBrandSearch() {
  vi.stubEnv("VITE_BRANDFETCH_CLIENT_ID", "client-123");
}

/** Turns on brand search with fake timers, so tests can skip its delay. */
export function enableBrandSearchWithFakeTimers() {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  enableBrandSearch();
}

function stubSearch(respond: (query: string) => SearchResult[] | undefined) {
  enableBrandSearch();
  const fetchMock = vi.fn<typeof fetch>(async (url) => {
    const results = respond(searchedQuery(url));
    return results
      ? new Response(JSON.stringify(results), { status: 200 })
      : new Promise<Response>(() => {});
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

export function stubBrandSearch(results: SearchResult[] = []) {
  return stubSearch(() => results);
}

export function stubBrandSearchByQuery(
  resultsByQuery: Record<string, SearchResult[]>,
) {
  return stubSearch((query) => resultsByQuery[query]);
}

function searchedQuery(url: Parameters<typeof fetch>[0]) {
  return decodeURIComponent(new URL(String(url)).pathname.split("/").pop()!);
}

export function searchedQueries(fetchMock: ReturnType<typeof stubBrandSearch>) {
  return fetchMock.mock.calls.map(([url]) => searchedQuery(url));
}

/** Advances fake timers past the search delay after typing. */
export function waitOutSearchDebounce() {
  act(() => vi.advanceTimersByTime(SEARCH_DEBOUNCE_MS));
}

/** Types a name, then picks the first suggested brand. Needs fake timers from `enableBrandSearchWithFakeTimers`. */
export async function pickBrand(query: string) {
  fireEvent.change(screen.getByRole("textbox", { name: /^name/i }), {
    target: { value: query },
  });
  waitOutSearchDebounce();
  fireEvent.click(await screen.findByRole("option"));
}
