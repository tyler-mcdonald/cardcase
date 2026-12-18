import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { Link, Route, Routes } from "react-router-dom";
import { beforeEach, expect, it, vi } from "vitest";
import { TransactionsPage } from "@/routes/TransactionsPage";
import { ApiError } from "@/lib/api/errors";
import { makeAccount } from "@tests/features/accounts/factories";
import { makeTransaction } from "@tests/features/transactions/factories";
import { makePage } from "@tests/lib/api/factories";
import { LocationDisplay } from "@tests/LocationDisplay";
import { renderWithProviders } from "@tests/render";
import {
  deltaAccount,
  latte,
  mockedListAllAccounts,
  mockedListTransactions,
  mockedUpdateTransaction,
  save,
  starbucksAccount,
} from "./helpers";

vi.mock("@/features/transactions/api");

vi.mock("@/features/accounts/api");

const flight = makeTransaction({
  id: "flight-id",
  account: { id: "delta-id", name: "Delta", type: "flight_credit" },
  description: "Flight",
});

beforeEach(() => {
  mockedListTransactions.mockImplementation(async ({ account }) =>
    makePage(
      [latte, flight].filter(
        (transaction) => !account || transaction.account.id === account,
      ),
    ),
  );
  mockedListAllAccounts.mockResolvedValue(
    makePage([starbucksAccount, deltaAccount]),
  );
});

/** Renders the page at `route`, with the current location shown below it. */
function renderFilterablePage(route = "/") {
  return renderWithProviders(
    <>
      <TransactionsPage />
      <LocationDisplay />
    </>,
    { route },
  );
}

/** The account filter's input. */
function accountFilter() {
  return screen.getByRole<HTMLInputElement>("combobox", {
    name: "Filter by account",
  });
}

/** Clears the account filter. */
function clearAccountFilter() {
  fireEvent.click(screen.getByLabelText("Clear account filter"));
}

/** The current location's search string. */
function location() {
  return screen.getByTestId("location").textContent;
}

/** Filters the list to the account named `name`. */
async function filterBy(name: string) {
  fireEvent.click(accountFilter());
  fireEvent.click(await screen.findByRole("option", { name }));
}

it("filters the list to the selected account", async () => {
  renderFilterablePage();
  await screen.findByText(flight.description);

  await filterBy("Starbucks");

  await waitFor(() =>
    expect(screen.queryByText(flight.description)).toBeNull(),
  );
  expect(screen.getByText(latte.description)).toBeTruthy();
  expect(location()).toBe("?account=starbucks-id");
  expect(mockedListTransactions).toHaveBeenLastCalledWith({
    page: 1,
    account: "starbucks-id",
  });
});

it("distinguishes accounts that share a name", async () => {
  mockedListAllAccounts.mockResolvedValue(
    makePage([
      makeAccount({ id: "starbucks-id", name: "Starbucks", balance: "25" }),
      makeAccount({ id: "other-id", name: "Starbucks", description: "Work" }),
    ]),
  );
  renderFilterablePage();
  await screen.findByText(flight.description);

  fireEvent.click(accountFilter());
  expect(await screen.findByRole("option", { name: "Starbucks" })).toBeTruthy();
  fireEvent.click(screen.getByRole("option", { name: "Starbucks (Work)" }));

  expect(accountFilter().value).toBe("Starbucks (Work)");
  expect(location()).toBe("?account=other-id");
});

it("shows every account's transactions when cleared", async () => {
  renderFilterablePage("/?account=starbucks-id");
  await screen.findByText(latte.description);
  await waitFor(() => expect(accountFilter().value).toBe("Starbucks"));

  clearAccountFilter();

  expect(await screen.findByText(flight.description)).toBeTruthy();
  expect(location()).toBe("");
  expect(mockedListTransactions).toHaveBeenLastCalledWith({ page: 1 });
});

it("returns to the first page when the filter changes", async () => {
  renderFilterablePage("/?page=2&sort=date");
  await screen.findByText(flight.description);

  await filterBy("Delta");

  await waitFor(() => expect(location()).toBe("?sort=date&account=delta-id"));
  expect(mockedListTransactions).toHaveBeenLastCalledWith({
    page: 1,
    account: "delta-id",
  });
});

it("closes an open editor when the filter changes", async () => {
  renderFilterablePage();
  fireEvent.click(await screen.findByText(latte.description));
  expect(screen.getByRole("button", { name: "Save" })).toBeTruthy();

  await filterBy("Starbucks");

  await waitFor(() =>
    expect(screen.queryByRole("button", { name: "Save" })).toBeNull(),
  );
});

it("closes an open new row when the filter changes in the URL", async () => {
  renderWithProviders(
    <>
      <TransactionsPage />
      <Link to="?account=starbucks-id">Show Starbucks</Link>
    </>,
    { route: "/?account=delta-id" },
  );
  await screen.findByText(flight.description);
  await waitFor(() => expect(accountFilter().value).toBe("Delta"));
  fireEvent.click(screen.getByRole("button", { name: "Add transaction" }));

  fireEvent.click(screen.getByRole("link", { name: "Show Starbucks" }));

  await screen.findByText(latte.description);
  expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
});

it("can't change the filter while a save is pending", async () => {
  mockedUpdateTransaction.mockReturnValueOnce(new Promise(() => {}));
  renderFilterablePage();
  fireEvent.click(await screen.findByText(latte.description));
  fireEvent.change(screen.getByRole("textbox", { name: "Description" }), {
    target: { value: "Mocha" },
  });

  save();

  await waitFor(() =>
    expect(accountFilter().hasAttribute("disabled")).toBe(true),
  );
});

it("can't add a filtered transaction until the accounts load", async () => {
  mockedListAllAccounts.mockReturnValue(new Promise(() => {}));

  renderFilterablePage("/?account=delta-id");

  await screen.findByText(flight.description);
  expect(
    screen
      .getByRole("button", { name: "Add transaction" })
      .hasAttribute("disabled"),
  ).toBe(true);
});

it("can add a transaction when the accounts fail to load", async () => {
  mockedListAllAccounts.mockRejectedValue(new Error("network down"));

  renderFilterablePage("/?account=delta-id");

  await screen.findByText(flight.description);
  await waitFor(() =>
    expect(
      screen
        .getByRole("button", { name: "Add transaction" })
        .hasAttribute("disabled"),
    ).toBe(false),
  );
});

it("shows a filtered empty message when the account has no transactions", async () => {
  mockedListTransactions.mockResolvedValue(makePage([]));

  renderFilterablePage("/?account=delta-id");

  expect(
    await screen.findByText("No transactions for this account"),
  ).toBeTruthy();
  expect(screen.queryByText("No transactions yet.")).toBeNull();
});

it("clears an unknown account from the URL once accounts load", async () => {
  renderFilterablePage("/?account=gone-id");

  await waitFor(() => expect(location()).toBe(""));
  expect(accountFilter().value).toBe("");
  await waitFor(() =>
    expect(mockedListTransactions).toHaveBeenLastCalledWith({ page: 1 }),
  );
});

it("keeps an account filter missing from cached accounts until they refresh", async () => {
  const vouchers = makeAccount({ id: "vouchers-id", name: "Vouchers" });
  renderWithProviders(
    <>
      <Routes>
        <Route
          path="/"
          element={
            <>
              <TransactionsPage />
              <Link to="/away">Leave</Link>
            </>
          }
        />
        <Route
          path="/away"
          element={<Link to="/?account=vouchers-id">Show Vouchers</Link>}
        />
      </Routes>
      <LocationDisplay />
    </>,
  );
  await screen.findByText(latte.description);
  await waitFor(() => expect(mockedListAllAccounts).toHaveBeenCalled());
  fireEvent.click(screen.getByRole("link", { name: "Leave" }));
  let resolveAccounts!: () => void;
  mockedListAllAccounts.mockReturnValueOnce(
    new Promise((resolve) => {
      resolveAccounts = () =>
        resolve(makePage([starbucksAccount, deltaAccount, vouchers]));
    }),
  );

  fireEvent.click(screen.getByRole("link", { name: "Show Vouchers" }));
  await waitFor(() => expect(mockedListAllAccounts).toHaveBeenCalledTimes(2));
  expect(location()).toBe("?account=vouchers-id");
  act(() => resolveAccounts());

  await waitFor(() => expect(accountFilter().value).toBe("Vouchers"));
  expect(location()).toBe("?account=vouchers-id");
});

it("keeps the account filter when accounts fail to load", async () => {
  mockedListAllAccounts.mockRejectedValue(
    new ApiError("Server error", { status: 500 }),
  );
  renderFilterablePage("/?account=starbucks-id");
  await screen.findByText(latte.description);

  expect(location()).toBe("?account=starbucks-id");
  expect(mockedListTransactions).toHaveBeenLastCalledWith({
    page: 1,
    account: "starbucks-id",
  });
});

it("pre-selects the filtered account when adding a transaction", async () => {
  renderFilterablePage("/?account=delta-id");
  await screen.findByText(flight.description);
  await waitFor(() => expect(accountFilter().value).toBe("Delta"));

  fireEvent.click(screen.getByRole("button", { name: "Add transaction" }));

  expect(
    screen.getByRole<HTMLInputElement>("combobox", { name: "Account" }).value,
  ).toBe("Delta");
});
