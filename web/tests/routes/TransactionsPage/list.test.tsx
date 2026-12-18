import { fireEvent, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api/errors";
import { makeAccount } from "@tests/features/accounts/factories";
import { makeTransaction } from "@tests/features/transactions/factories";
import { makePage } from "@tests/lib/api/factories";
import { mockMobileViewport } from "@tests/viewport";
import {
  COLUMN_HEADERS,
  columnSpan,
  latte,
  mockedListAllAccounts,
  mockedListTransactions,
  refund,
  renderPage,
} from "./helpers";

vi.mock("@/features/transactions/api");

vi.mock("@/features/accounts/api");

/** The table's column header texts. */
function columnHeaders() {
  return screen
    .getAllByRole("columnheader")
    .map((header) => header.textContent);
}

it("shows the transaction columns", async () => {
  mockedListTransactions.mockResolvedValueOnce(
    makePage([makeTransaction({ description: "Groceries" })]),
  );

  renderPage();

  await screen.findByText("Groceries");
  expect(columnHeaders()).toEqual(COLUMN_HEADERS);
});

it("shows a loading skeleton that spans every column", () => {
  mockedListTransactions.mockReturnValueOnce(new Promise(() => {}));

  renderPage();

  expect(columnHeaders()).toEqual(COLUMN_HEADERS);
  const [, ...skeletonRows] = screen.getAllByRole<HTMLTableRowElement>("row");
  expect(skeletonRows.length).toBeGreaterThan(0);
  for (const row of skeletonRows) {
    expect(columnSpan(row)).toBe(COLUMN_HEADERS.length);
  }
});

it("shows each transaction's date, account, description, and amount", async () => {
  mockedListTransactions.mockResolvedValueOnce(
    makePage([
      makeTransaction({
        id: "1",
        account: { id: "a", name: "Starbucks", type: "gift_card" },
        amount: "-4.75",
        description: "Latte",
        occurred_on: "2026-09-28",
      }),
      makeTransaction({
        id: "2",
        account: { id: "b", name: "Delta", type: "flight_credit" },
        amount: "150.00",
        description: "Refund",
        occurred_on: "2026-09-27",
      }),
    ]),
  );

  renderPage();

  const latteRow = (await screen.findByText("Latte")).closest("tr")!;
  const refundRow = screen.getByText("Refund").closest("tr")!;
  const cells = (row: HTMLElement) =>
    within(row)
      .getAllByRole("cell")
      .map((cell) => cell.textContent);

  expect(cells(latteRow)).toEqual([
    "Sep 28, 2026",
    "Starbucks",
    "Latte",
    "$4.75",
    "",
  ]);
  expect(cells(refundRow)).toEqual([
    "Sep 27, 2026",
    "Delta",
    "Refund",
    "",
    "$150.00",
  ]);
  expect(mockedListTransactions).toHaveBeenCalledWith({ page: 1 });
  expect(screen.queryByRole("button", { name: "2" })).toBeNull();
});

it("labels each transaction's account from the account list", async () => {
  mockedListTransactions.mockResolvedValueOnce(
    makePage([
      makeTransaction({
        description: "Latte",
        account: { id: "a", name: "Starbucks", type: "gift_card" },
      }),
    ]),
  );
  mockedListAllAccounts.mockResolvedValueOnce(
    makePage([makeAccount({ id: "a", name: "Starbucks Reserve" })]),
  );

  renderPage();

  const latteRow = (await screen.findByText("Latte")).closest("tr")!;
  expect(await within(latteRow).findByText("Starbucks Reserve")).toBeTruthy();
});

it("distinguishes accounts that share a name in the table", async () => {
  const description = "Chase Visa companion credit from Feb trip";
  mockedListTransactions.mockResolvedValueOnce(
    makePage([
      makeTransaction({
        id: "1",
        description: "Change fee",
        account: { id: "a", name: "Southwest", type: "flight_credit" },
      }),
      makeTransaction({
        id: "2",
        description: "Carry-on bag",
        account: { id: "b", name: "Southwest", type: "flight_credit" },
      }),
    ]),
  );
  mockedListAllAccounts.mockResolvedValueOnce(
    makePage([
      makeAccount({ id: "a", name: "Southwest", description }),
      makeAccount({ id: "b", name: "Southwest", expires_on: "2027-03-14" }),
    ]),
  );

  renderPage();

  const feeRow = (await screen.findByText("Change fee")).closest("tr")!;
  const bagRow = screen.getByText("Carry-on bag").closest("tr")!;
  const feeLabel = await within(feeRow).findByText(
    "(Chase Visa companion credit fr…)",
  );
  expect(feeLabel.parentElement!.textContent).toBe(
    "Southwest (Chase Visa companion credit fr…)",
  );
  expect(feeLabel.parentElement!.getAttribute("title")).toBe(description);
  expect(within(bagRow).getByText("Southwest").textContent).toBe("Southwest");
});

it("shows an empty message when there are no transactions", async () => {
  mockedListTransactions.mockResolvedValueOnce(makePage([]));

  renderPage();

  expect(await screen.findByText("No transactions yet.")).toBeTruthy();
  expect(screen.queryByRole("table")).toBeNull();
});

it("shows an error state and can retry", async () => {
  mockedListTransactions.mockRejectedValueOnce(new Error("network down"));

  renderPage();

  expect(
    await screen.findByText("Couldn't load your transactions"),
  ).toBeTruthy();

  mockedListTransactions.mockResolvedValueOnce(
    makePage([makeTransaction({ description: "Groceries" })]),
  );
  fireEvent.click(screen.getByRole("button", { name: /try again/i }));

  expect(await screen.findByText("Groceries")).toBeTruthy();
});

it("disables adding a transaction until the list has loaded", async () => {
  mockedListTransactions.mockReturnValueOnce(new Promise(() => {}));
  renderPage();

  expect(
    screen
      .getByRole("button", { name: "Add transaction" })
      .hasAttribute("disabled"),
  ).toBe(true);
});

it("paginates through the transactions", async () => {
  mockedListTransactions
    .mockResolvedValueOnce(
      makePage([makeTransaction({ description: "Groceries" })], {
        count: 3,
        hasNext: true,
      }),
    )
    .mockResolvedValueOnce(
      makePage([makeTransaction({ id: "2", description: "Movies" })], {
        count: 3,
      }),
    );

  renderPage();

  expect(await screen.findByText("Groceries")).toBeTruthy();
  expect(screen.getByRole("button", { name: "3" })).toBeTruthy();

  fireEvent.click(screen.getByRole("button", { name: "2" }));

  expect(await screen.findByText("Movies")).toBeTruthy();
  expect(mockedListTransactions).toHaveBeenLastCalledWith({ page: 2 });
});

it("falls back to the first page when the requested page doesn't exist", async () => {
  mockedListTransactions
    .mockRejectedValueOnce(new ApiError("Not found", { status: 404 }))
    .mockResolvedValueOnce(
      makePage([makeTransaction({ description: "Groceries" })]),
    );

  renderPage("/?page=9");

  expect(await screen.findByText("Groceries")).toBeTruthy();
  expect(mockedListTransactions).toHaveBeenNthCalledWith(1, { page: 9 });
  expect(mockedListTransactions).toHaveBeenLastCalledWith({ page: 1 });
  expect(screen.queryByText("Couldn't load your transactions")).toBeNull();
});

describe("on mobile", () => {
  beforeEach(() => {
    mockMobileViewport();
    mockedListTransactions.mockResolvedValue(makePage([latte, refund]));
    mockedListAllAccounts.mockResolvedValue(makePage([]));
  });

  it("shows the list instead of the table", async () => {
    renderPage();

    const row = await screen.findByRole("button", { name: /Latte/ });
    expect(row.closest("li")).toBeTruthy();
    expect(screen.queryByRole("table")).toBeNull();
  });
});
