import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { Transaction } from "@/features/transactions/types";
import { useTransactionEditor } from "@/features/transactions/use-transaction-editor";
import { makeTransaction } from "./factories";

type Props = {
  transactions: Transaction[] | undefined;
  accountFilter: string | undefined;
  isMobile: boolean;
  isSaving: boolean;
};

const first = makeTransaction({ id: "1" });
const second = makeTransaction({ id: "2" });

/** Renders the hook with defaults for a desktop page holding two transactions. */
function renderEditor(overrides: Partial<Props> = {}) {
  const initialProps: Props = {
    transactions: [first, second],
    accountFilter: undefined,
    isMobile: false,
    isSaving: false,
    ...overrides,
  };
  return renderHook((props: Props) => useTransactionEditor(props), {
    initialProps,
  });
}

describe("useTransactionEditor", () => {
  it("starts with no editor open", () => {
    const { result } = renderEditor();

    expect(result.current).toMatchObject({
      newRow: null,
      newModal: null,
      editRow: null,
      editedTransaction: undefined,
      isEditingInRow: false,
    });
  });

  it("opens a new transaction as a row on desktop", () => {
    const { result } = renderEditor();

    act(() => result.current.openNew());

    expect(result.current.newRow).toMatchObject({ key: 1 });
    expect(result.current.newModal).toBeNull();
    expect(result.current.isEditingInRow).toBe(true);
  });

  it("opens a new transaction as a modal on mobile", () => {
    const { result } = renderEditor({ isMobile: true });

    act(() => result.current.openNew());

    expect(result.current.newModal).toMatchObject({ key: 1 });
    expect(result.current.newRow).toBeNull();
    expect(result.current.isEditingInRow).toBe(false);
  });

  it("gives a reopened new transaction a fresh key", () => {
    const { result } = renderEditor();

    act(() => result.current.openNew());
    act(() => result.current.openNew());

    expect(result.current.newRow).toMatchObject({ key: 2 });
  });

  it("opens a row for editing", () => {
    const { result } = renderEditor();

    act(() =>
      result.current.openEditRow({ id: "2", focusField: "description" }),
    );

    expect(result.current.editRow).toMatchObject({
      id: "2",
      focusField: "description",
    });
    expect(result.current.isEditingInRow).toBe(true);
  });

  it("opens a transaction for editing in a modal", () => {
    const { result } = renderEditor();

    act(() => result.current.openEditModal(second));

    expect(result.current.editedTransaction).toBe(second);
    expect(result.current.editRow).toBeNull();
  });

  it("doesn't open the edit modal while saving", () => {
    const { result } = renderEditor({ isSaving: true });

    act(() => result.current.openEditModal(second));

    expect(result.current.editedTransaction).toBeUndefined();
  });

  it("closes the open editor", () => {
    const { result } = renderEditor();

    act(() => result.current.openEditModal(first));
    act(() => result.current.close());

    expect(result.current.editedTransaction).toBeUndefined();
  });

  it("leaves a newer editor open when an older one closes", () => {
    const { result } = renderEditor();

    act(() => result.current.openNew());
    const closeOld = result.current.close;
    act(() => result.current.openNew());
    act(() => closeOld());

    expect(result.current.newRow).toMatchObject({ key: 2 });
  });

  it("closes the editor when the account filter changes", () => {
    const { result, rerender } = renderEditor();

    act(() => result.current.openNew());
    rerender({
      transactions: [first, second],
      accountFilter: "1",
      isMobile: false,
      isSaving: false,
    });

    expect(result.current.newRow).toBeNull();
  });

  it("closes the editor when the edited row leaves the page", () => {
    const { result, rerender } = renderEditor();

    act(() => result.current.openEditRow({ id: "2", focusField: "outflow" }));
    rerender({
      transactions: [first],
      accountFilter: undefined,
      isMobile: false,
      isSaving: false,
    });

    expect(result.current.editRow).toBeNull();
  });

  it("keeps the editor open while the page is loading", () => {
    const { result, rerender } = renderEditor();

    act(() => result.current.openEditRow({ id: "2", focusField: "outflow" }));
    rerender({
      transactions: undefined,
      accountFilter: undefined,
      isMobile: false,
      isSaving: false,
    });

    expect(result.current.editRow).toMatchObject({ id: "2" });
  });
});
