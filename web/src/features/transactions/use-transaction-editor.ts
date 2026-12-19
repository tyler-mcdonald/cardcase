import { useState } from "react";
import type { EditTarget, Transaction } from "./types";

type NewTransactionEditor = {
  kind: "new";
  key: number;
  asModal: boolean;
};
type EditTransactionInlineEditor = {
  kind: "edit";
  asModal: false;
} & EditTarget;
type EditTransactionModalEditor = { kind: "edit"; asModal: true; id: string };
type Editor =
  | NewTransactionEditor
  | EditTransactionInlineEditor
  | EditTransactionModalEditor;

/** True when the row being edited is no longer on the loaded page. */
function isEditedRowGone(
  editor: Editor | null,
  transactions: { id: string }[] | undefined,
): boolean {
  return (
    editor?.kind === "edit" &&
    transactions !== undefined &&
    !transactions.some((transaction) => transaction.id === editor.id)
  );
}

/** The new-transaction editor, if it's open in the given presentation. */
function newTransactionEditor(
  editor: Editor | null,
  { asModal }: { asModal: boolean },
): NewTransactionEditor | null {
  if (editor?.kind !== "new" || editor.asModal !== asModal) {
    return null;
  }
  return editor;
}

/** The inline edit target, if a row editor is open. */
function editRowTarget(editor: Editor | null): EditTarget | null {
  if (editor?.kind !== "edit" || editor.asModal) {
    return null;
  }
  return { id: editor.id, focusField: editor.focusField };
}

/** The transaction being edited in a modal, once it's on the loaded page. */
function modalEditedTransaction(
  editor: Editor | null,
  transactions: Transaction[] | undefined,
): Transaction | undefined {
  if (editor?.kind !== "edit" || !editor.asModal) {
    return undefined;
  }
  return transactions?.find((transaction) => transaction.id === editor.id);
}

/** Tracks which transaction editor is open on the transactions page. */
export function useTransactionEditor({
  transactions,
  accountFilter,
  isMobile,
  isSaving,
}: {
  transactions: Transaction[] | undefined;
  accountFilter: string | undefined;
  isMobile: boolean;
  isSaving: boolean;
}) {
  const [editor, setEditor] = useState<Editor | null>(null);
  const [editorFilter, setEditorFilter] = useState(accountFilter);
  if (editorFilter !== accountFilter) {
    setEditorFilter(accountFilter);
    setEditor(null);
  }
  if (isEditedRowGone(editor, transactions)) {
    setEditor(null);
  }

  /** Opens a fresh new-transaction editor, as a modal on mobile. */
  function openNew() {
    if (isSaving) {
      return;
    }
    setEditor((current) => ({
      kind: "new",
      key: current?.kind === "new" ? current.key + 1 : 1,
      asModal: isMobile,
    }));
  }

  /** Opens the inline editor on a table row. */
  function openEditRow(target: EditTarget) {
    if (!isSaving) {
      setEditor({ kind: "edit", asModal: false, ...target });
    }
  }

  /** Opens the edit modal for a transaction, unless a save is in flight. */
  function openEditModal(transaction: Transaction) {
    if (!isSaving) {
      setEditor({ kind: "edit", asModal: true, id: transaction.id });
    }
  }

  /** Closes the editor open at this render, leaving any newer one open. */
  function close() {
    setEditor((current) => (current === editor ? null : current));
  }

  return {
    newRowKey: newTransactionEditor(editor, { asModal: false })?.key,
    canEdit: !isSaving,
    newModal: newTransactionEditor(editor, { asModal: true }),
    editRow: editRowTarget(editor),
    editedTransaction: modalEditedTransaction(editor, transactions),
    isEditingInRow: editor !== null && !editor.asModal,
    openNew,
    openEditRow,
    openEditModal,
    close,
  };
}
