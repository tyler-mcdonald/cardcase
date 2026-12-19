import { useState } from "react";
import {
  Button,
  Input,
  Modal,
  SegmentedControl,
  Stack,
  TextInput,
} from "@mantine/core";
import { useId } from "@mantine/hooks";
import { DateField } from "@/components/DateField";
import { FormError } from "@/components/FormError";
import { MobileFormActions } from "@/components/MobileFormActions";
import { MoneyInput } from "@/components/MoneyInput";
import { AccountSelect } from "@/features/accounts/AccountSelect";
import type { AccountLabel } from "@/features/accounts/types";
import { AMOUNT_FIELDS } from "./constants";
import { LockedAccountInput } from "./LockedAccountInput";
import classes from "./TransactionFormModal.module.css";
import type { TransactionFormValues } from "./transaction-form";
import {
  type AmountField,
  type SaveMutation,
  useTransactionForm,
} from "./use-transaction-form";

const AMOUNT_FIELD_OPTIONS = AMOUNT_FIELDS.map(({ field, label }) => ({
  value: field,
  label,
}));

function initialAmountField(values: TransactionFormValues): AmountField {
  return values.inflow === "" ? "outflow" : "inflow";
}

export function TransactionFormModal({
  title,
  initialValues,
  lockedAccountLabel,
  mutation,
  onSave,
  onClose,
  onDelete,
}: {
  title: string;
  initialValues: TransactionFormValues;
  lockedAccountLabel?: AccountLabel;
  mutation: SaveMutation;
  onSave: (values: TransactionFormValues) => void;
  onClose: () => void;
  onDelete?: () => void;
}) {
  const amountId = useId();
  const [amountField, setAmountField] = useState(() =>
    initialAmountField(initialValues),
  );
  const { form, save, cancel, setAmount, formatAmount, saveErrors } =
    useTransactionForm({ initialValues, mutation, onSave, onClose });

  function changeAmountField(next: AmountField) {
    if (form.values[amountField] !== "") {
      setAmount(next, form.values[amountField]);
    }
    setAmountField(next);
  }

  return (
    <Modal
      opened
      fullScreen
      onClose={cancel}
      title={title}
      closeOnClickOutside={false}
      closeOnEscape={false}
      closeButtonProps={{ size: "xl", "aria-label": "Close" }}
    >
      <Stack
        flex={1}
        renderRoot={(props) => <form {...props} onSubmit={save} />}
      >
        <Stack>
          <Input.Wrapper
            id={amountId}
            label="Amount"
            required
            error={form.errors.amount}
          >
            <Stack gap="xs">
              <SegmentedControl
                fullWidth
                aria-label="Outflow or inflow"
                classNames={{ label: classes.amountFieldLabel }}
                data={AMOUNT_FIELD_OPTIONS}
                value={amountField}
                onChange={(value) => changeAmountField(value as AmountField)}
              />
              <MoneyInput
                id={amountId}
                value={form.values[amountField]}
                onChange={(value) => setAmount(amountField, value)}
                onBlur={() => formatAmount(amountField)}
                error={Boolean(form.errors.amount)}
              />
            </Stack>
          </Input.Wrapper>
          {lockedAccountLabel === undefined ? (
            <AccountSelect
              floatingHeight="viewport"
              label="Account"
              required
              {...form.getInputProps("accountId")}
            />
          ) : (
            <Input.Wrapper label="Account">
              <LockedAccountInput accountLabel={lockedAccountLabel} />
            </Input.Wrapper>
          )}
          <DateField
            label="Date"
            required
            {...form.getInputProps("occurredOn")}
          />
          <TextInput
            label="Description"
            maxLength={1000}
            {...form.getInputProps("description")}
          />
          {saveErrors.map((message, index) => (
            <FormError key={`${index}-${message}`} message={message} />
          ))}
        </Stack>
        {onDelete && (
          <Button
            color="red"
            fullWidth
            onClick={onDelete}
            disabled={mutation.isPending}
          >
            Delete
          </Button>
        )}
        <MobileFormActions
          submitButton={
            <Button type="submit" loading={mutation.isPending}>
              Save
            </Button>
          }
          cancelButton={
            <Button
              variant="default"
              onClick={cancel}
              disabled={mutation.isPending}
            >
              Cancel
            </Button>
          }
        />
      </Stack>
    </Modal>
  );
}
