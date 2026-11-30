import {
  Button,
  Group,
  Input,
  type InputWrapperProps,
  SegmentedControl,
  Stack,
  TextInput,
} from "@mantine/core";
import { DateInput } from "@mantine/dates";
import { isNotEmpty, useForm, type UseFormReturnType } from "@mantine/form";
import { type FocusEvent, type ReactNode, useEffect, useState } from "react";
import { FormError } from "@/components/FormError";
import { MoneyInput } from "@/components/MoneyInput";
import { BrandNameInput } from "@/features/brands/BrandNameInput";
import type { Brand } from "@/features/brands/types";
import { useIsMobile } from "@/lib/hooks/use-is-mobile";
import classes from "./AccountForm.module.css";
import { ACCOUNT_TYPE_DISPLAY } from "./constants";
import type { AccountInput } from "./types";

export type AccountFormValues = AccountInput & { balance: number | "" };

function amountValidator(label: string) {
  const requireAmount = isNotEmpty(`${label} is required`);
  return (value: number | "" | undefined) => {
    if (Number.isNaN(Number(value))) {
      return `${label} must be a number`;
    }
    return requireAmount(value);
  };
}

const BALANCE_LABELS = { initial: "Initial balance", editable: "Balance" };

const BALANCE_ADJUSTMENT_NOTE =
  "An adjustment transaction will be created automatically when updating the balance.";

const BALANCE_WRAPPER_ORDER: InputWrapperProps["inputWrapperOrder"] = [
  "label",
  "input",
  "description",
  "error",
];

const TYPE_OPTIONS = Object.entries(ACCOUNT_TYPE_DISPLAY).map(
  ([value, { label }]) => ({ value, label }),
);

type AccountFormProps = {
  initialValues: AccountFormValues;
  balanceMode: keyof typeof BALANCE_LABELS;
  typeLocked?: boolean;
  autoFocus?: boolean;
  submitLabel: string;
  isPending: boolean;
  fieldErrors: Record<string, string>;
  formError: string | null;
  onSubmit: (values: AccountFormValues) => void;
  onCancel: () => void;
  secondaryAction?: ReactNode;
};

export function AccountForm({
  initialValues,
  balanceMode,
  typeLocked = false,
  autoFocus = true,
  submitLabel,
  isPending,
  fieldErrors,
  formError,
  onSubmit,
  onCancel,
  secondaryAction,
}: AccountFormProps) {
  const form = useForm<AccountFormValues>({
    initialValues,
    validate: {
      name: isNotEmpty("Name is required"),
      balance: amountValidator(BALANCE_LABELS[balanceMode]),
    },
    transformValues: (values) => ({ ...values, name: values.name.trim() }),
  });
  const { setErrors } = form;
  const isMobile = useIsMobile();
  const { error: typeError, ...typeInputProps } = form.getInputProps("type");

  useEffect(() => {
    setErrors(fieldErrors);
  }, [fieldErrors, setErrors]);

  function handleNameChange(name: string) {
    form.setFieldValue("name", name);
    form.setFieldValue("brand_domain", "");
  }

  function handleBrandSelect(brand: Brand) {
    form.setValues({ name: brand.name, brand_domain: brand.domain });
  }

  const submitButton = (
    <Button type="submit" loading={isPending}>
      {submitLabel}
    </Button>
  );
  const cancelButton = (
    <Button variant="default" onClick={onCancel} disabled={isPending}>
      Cancel
    </Button>
  );

  return (
    <form onSubmit={form.onSubmit(onSubmit)}>
      <Stack>
        {balanceMode === "editable" && <EditableBalanceField form={form} />}
        <BrandNameInput
          label="Name"
          required
          maxLength={255}
          data-autofocus={autoFocus || undefined}
          {...form.getInputProps("name")}
          value={form.values.name}
          onChange={handleNameChange}
          onBrandSelect={handleBrandSelect}
        />
        <Input.Wrapper
          label="Type"
          required
          error={typeError}
          description={
            typeLocked ? "Type can't be changed after creation." : undefined
          }
        >
          <SegmentedControl
            fullWidth
            disabled={typeLocked}
            classNames={{ input: classes.typeInput, label: classes.typeLabel }}
            data={TYPE_OPTIONS}
            color={ACCOUNT_TYPE_DISPLAY[form.values.type].selectorColor}
            {...typeInputProps}
          />
        </Input.Wrapper>
        {balanceMode === "initial" && (
          <MoneyInput
            label={BALANCE_LABELS.initial}
            required
            {...form.getInputProps("balance")}
          />
        )}
        <DateInput
          label="Expiration date"
          description="Optional — leave blank if it doesn't expire."
          clearable
          valueFormat="MMM D, YYYY"
          {...form.getInputProps("expires_on")}
        />
        <TextInput
          label="Description"
          maxLength={1000}
          {...form.getInputProps("description")}
        />
        {formError && <FormError message={formError} />}
        {isMobile ? (
          <MobileFormActions
            submitButton={submitButton}
            cancelButton={cancelButton}
            secondaryAction={secondaryAction}
          />
        ) : (
          <DesktopFormActions
            submitButton={submitButton}
            cancelButton={cancelButton}
            secondaryAction={secondaryAction}
          />
        )}
      </Stack>
    </form>
  );
}

function EditableBalanceField({
  form,
}: {
  form: UseFormReturnType<AccountFormValues>;
}) {
  const [focused, setFocused] = useState(false);
  const [editedSinceFocus, setEditedSinceFocus] = useState(false);
  const { onFocus, onBlur, onChange, ...balanceProps } =
    form.getInputProps("balance");
  const balance = Number(balanceProps.value);
  const showsCents =
    focused &&
    !editedSinceFocus &&
    Number.isFinite(balance) &&
    !Number.isInteger(balance);
  const value = showsCents ? balance.toFixed(2) : balanceProps.value;
  const description = focused ? BALANCE_ADJUSTMENT_NOTE : undefined;
  const inputClassName = balance < 0 ? classes.negativeBalance : undefined;

  function handleChange(next: number | string) {
    setEditedSinceFocus(true);
    onChange(next);
  }

  function handleFocus(event: FocusEvent<HTMLInputElement>) {
    setFocused(true);
    setEditedSinceFocus(false);
    onFocus?.(event);
  }

  function handleBlur(event: FocusEvent<HTMLInputElement>) {
    setFocused(false);
    onBlur?.(event);
  }

  return (
    <MoneyInput
      label={BALANCE_LABELS.editable}
      required
      min={undefined}
      allowNegative
      fixedDecimalScale={!focused}
      description={description}
      inputWrapperOrder={BALANCE_WRAPPER_ORDER}
      classNames={{ input: inputClassName }}
      {...balanceProps}
      value={value}
      onChange={handleChange}
      onFocus={handleFocus}
      onBlur={handleBlur}
    />
  );
}

type FormActionsProps = {
  submitButton: ReactNode;
  cancelButton: ReactNode;
  secondaryAction?: ReactNode;
};

function MobileFormActions({
  submitButton,
  cancelButton,
  secondaryAction,
}: FormActionsProps) {
  return (
    <Stack gap="xs">
      {submitButton}
      {cancelButton}
      {secondaryAction}
    </Stack>
  );
}

function DesktopFormActions({
  submitButton,
  cancelButton,
  secondaryAction,
}: FormActionsProps) {
  return (
    <Group justify={secondaryAction ? "space-between" : "flex-end"}>
      {secondaryAction}
      <Group>
        {cancelButton}
        {submitButton}
      </Group>
    </Group>
  );
}
