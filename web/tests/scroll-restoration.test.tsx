import { act, fireEvent, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { listAccounts, listAllAccounts } from "@/features/accounts/api";
import { listTransactions } from "@/features/transactions/api";
import { mockSignedInUser } from "@tests/features/auth/fixtures";
import { makeTransaction } from "@tests/features/transactions/factories";
import { makePage } from "@tests/lib/api/factories";
import { renderApp } from "@tests/render";
import { mockMobileViewport } from "@tests/viewport";

vi.mock("@/features/auth/use-auth", () => ({
  useAuth: vi.fn(),
}));

vi.mock("@/features/auth/HeaderAccount", () => ({
  HeaderAccount: () => null,
}));

vi.mock("@/features/auth/DemoWelcomeModal", () => ({
  DemoWelcomeModal: () => null,
}));

vi.mock("@/features/accounts/api");

vi.mock("@/features/transactions/api");

const SCROLL_POSITIONS_STORAGE_KEY = "react-router-scroll-positions";
const ACCOUNTS_POSITION = 500;
const TRANSACTIONS_POSITION = 300;

let scrollY = 0;

beforeEach(() => {
  mockSignedInUser();
  vi.mocked(listAccounts).mockResolvedValue(makePage([]));
  vi.mocked(listAllAccounts).mockResolvedValue(makePage([]));
  vi.mocked(listTransactions).mockResolvedValue(makePage([]));

  sessionStorage.setItem(SCROLL_POSITIONS_STORAGE_KEY, "{}");
  scrollY = 0;
  Object.defineProperty(window, "scrollY", {
    configurable: true,
    get: () => scrollY,
  });
  window.scrollTo = ((xOrOptions: number | ScrollToOptions, y?: number) => {
    scrollY =
      typeof xOrOptions === "number" ? (y ?? 0) : (xOrOptions.top ?? scrollY);
  }) as typeof window.scrollTo;
});

type Nav = "tab bar" | "header";

/** Clicks the `name` link in the mobile tab bar or the desktop header nav. */
function clickNavLink(nav: Nav, name: string) {
  const tabBar = screen.getByRole("navigation", { name: "Primary" });
  const link = screen
    .getAllByRole("link", { name })
    .find((candidate) => tabBar.contains(candidate) === (nav === "tab bar"));
  fireEvent.click(link!);
}

it.each<[Nav, () => void]>([
  ["tab bar", mockMobileViewport],
  ["header", () => {}],
])(
  "keeps each tab's scroll position when switching through the %s",
  async (nav, mockViewport) => {
    mockViewport();
    renderApp({ route: "/" });
    await screen.findByRole("heading", { level: 1, name: "Accounts" });
    scrollY = ACCOUNTS_POSITION;

    clickNavLink(nav, "Transactions");
    await screen.findByRole("heading", { level: 1, name: "Transactions" });
    expect(scrollY).toBe(0);

    clickNavLink(nav, "Accounts");
    await screen.findByRole("heading", { level: 1, name: "Accounts" });
    expect(scrollY).toBe(ACCOUNTS_POSITION);
  },
);

it("restores a tab's scroll position on back and forward", async () => {
  const { router } = renderApp({ route: "/" });
  await screen.findByRole("heading", { level: 1, name: "Accounts" });
  scrollY = ACCOUNTS_POSITION;

  clickNavLink("header", "Transactions");
  await screen.findByRole("heading", { level: 1, name: "Transactions" });

  await act(() => router.navigate(-1));
  expect(scrollY).toBe(ACCOUNTS_POSITION);

  await act(() => router.navigate(1));
  expect(scrollY).toBe(0);
});

it("scrolls to the top when changing transactions pages", async () => {
  vi.mocked(listTransactions).mockResolvedValue(
    makePage([makeTransaction({ description: "Groceries" })], {
      count: 3,
      hasNext: true,
    }),
  );
  renderApp({ route: "/transactions" });
  await screen.findByText("Groceries");
  scrollY = TRANSACTIONS_POSITION;

  fireEvent.click(screen.getByRole("button", { name: "2" }));

  expect(scrollY).toBe(0);
});
