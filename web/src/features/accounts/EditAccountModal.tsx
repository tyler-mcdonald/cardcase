import { Button, FocusTrap, Modal, Stack, TextInput } from "@mantine/core";
import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import { DeleteConfirmation } from "@/components/DeleteConfirmation";
import { AccountForm } from "./AccountForm";
import classes from "./EditAccountModal.module.css";
import { describeBalance } from "./format";
import { useDeleteAccount, useUpdateAccount } from "./queries";
import type { Account, AccountInput, AccountUpdate } from "./types";
import { useAccountFormErrors } from "./use-account-form-errors";
import { useGuardedClose } from "@/lib/hooks/use-guarded-close";
import { useIsMobile } from "@/lib/hooks/use-is-mobile";

const EDITABLE_FIELDS = [
  "name",
  "brand_domain",
  "expires_on",
  "description",
] as const satisfies readonly (keyof AccountUpdate)[];

function editedFields(account: Account, values: AccountInput): AccountUpdate {
  const edited = EDITABLE_FIELDS.filter(
    (field) => values[field] !== account[field],
  );
  return Object.fromEntries(edited.map((field) => [field, values[field]]));
}

function isConfirmingDelete(
  account: Account | null,
  confirmingDeleteId: string | null,
): boolean {
  return account !== null && confirmingDeleteId === account.id;
}

export function EditAccountModal({
  account,
  opened,
  onClose,
}: {
  account: Account | null;
  opened: boolean;
  onClose: () => void;
}) {
  const updateAccount = useUpdateAccount();
  const deleteAccount = useDeleteAccount();
  const close = useGuardedClose([updateAccount, deleteAccount], onClose);
  const isMobile = useIsMobile();
  const [confirmingDeleteId, setConfirmingDeleteId] = useState<string | null>(
    null,
  );
  const [wasOpened, setWasOpened] = useState(opened);
  if (opened !== wasOpened) {
    setWasOpened(opened);
    if (opened) setConfirmingDeleteId(null);
  }
  const confirmingDelete = isConfirmingDelete(account, confirmingDeleteId);

  return (
    <Modal.Root
      opened={opened}
      onClose={close}
      fullScreen={isMobile && !confirmingDelete}
    >
      <Modal.Overlay />
      <Modal.Content>
        <FocusTrap.InitialFocus />
        {account && (
          <EditAccountContent
            key={account.id}
            account={account}
            confirmingDelete={confirmingDelete}
            onConfirmingDeleteChange={(confirming) =>
              setConfirmingDeleteId(confirming ? account.id : null)
            }
            updateAccount={updateAccount}
            deleteAccount={deleteAccount}
            close={close}
            onClose={onClose}
          />
        )}
      </Modal.Content>
    </Modal.Root>
  );
}

function EditAccountContent({
  account,
  confirmingDelete,
  onConfirmingDeleteChange,
  updateAccount,
  deleteAccount,
  close,
  onClose,
}: {
  account: Account;
  confirmingDelete: boolean;
  onConfirmingDeleteChange: (confirming: boolean) => void;
  updateAccount: ReturnType<typeof useUpdateAccount>;
  deleteAccount: ReturnType<typeof useDeleteAccount>;
  close: () => void;
  onClose: () => void;
}) {
  const { fieldErrors, formError } = useAccountFormErrors(updateAccount.error);
  const deleteButtonRef = useRef<HTMLButtonElement>(null);
  const isMobile = useIsMobile();
  const balance = describeBalance(account.balance);

  function save(values: AccountInput) {
    const changes = editedFields(account, values);
    if (Object.keys(changes).length === 0) {
      close();
      return;
    }
    updateAccount.mutate({ id: account.id, changes }, { onSuccess: onClose });
  }

  function startDelete() {
    updateAccount.reset();
    onConfirmingDeleteChange(true);
  }

  function cancelDelete() {
    deleteAccount.reset();
    flushSync(() => onConfirmingDeleteChange(false));
    deleteButtonRef.current?.focus();
  }

  return (
    <>
      <Modal.Header>
        <Modal.Title>
          {confirmingDelete ? `Delete ${account.name}?` : "Edit account"}
        </Modal.Title>
        <Modal.CloseButton />
      </Modal.Header>
      <Modal.Body>
        {confirmingDelete && (
          <DeleteConfirmation
            message="You'll lose access to this account and its transaction history. You can't undo this."
            isPending={deleteAccount.isPending}
            error={deleteAccount.error}
            onConfirm={() =>
              deleteAccount.mutate(account.id, { onSuccess: onClose })
            }
            onCancel={cancelDelete}
          />
        )}
        <div hidden={confirmingDelete} className={classes.editor}>
          <Stack className={classes.fields}>
            <TextInput
              label="Balance"
              description="Changes only through transactions."
              readOnly
              value={balance.label}
              styles={{
                input: balance.negative
                  ? { color: "var(--mantine-color-red-text)" }
                  : undefined,
              }}
            />
            <AccountForm
              initialValues={{ ...account, initial_balance: 0 }}
              typeLocked
              autoFocus={false}
              submitLabel="Save changes"
              isPending={updateAccount.isPending}
              fieldErrors={fieldErrors}
              formError={formError}
              onSubmit={save}
              onCancel={close}
              secondaryAction={
                <Button
                  ref={deleteButtonRef}
                  color="red"
                  fullWidth={isMobile}
                  onClick={startDelete}
                  disabled={updateAccount.isPending}
                >
                  Delete account
                </Button>
              }
            />
          </Stack>
        </div>
      </Modal.Body>
    </>
  );
}
