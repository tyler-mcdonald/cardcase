import { Input, TextInput } from "@mantine/core";
import { DateInput, type DateInputProps } from "@mantine/dates";
import type { ChangeEvent } from "react";
import { DATE_DISPLAY_FORMAT } from "@/lib/constants";
import { useIsMobile } from "@/lib/hooks/use-is-mobile";
import classes from "./DateField.module.css";

type DateFieldProps = Pick<
  DateInputProps,
  | "label"
  | "required"
  | "description"
  | "error"
  | "clearable"
  | "onFocus"
  | "onBlur"
> & {
  value?: string | null;
  onChange?: (value: string | null) => void;
};

/** Date input that opens the device's native picker in the mobile layout. */
export function DateField(props: DateFieldProps) {
  const isMobile = useIsMobile();
  if (isMobile) return <NativeDateField {...props} />;
  return <DateInput valueFormat={DATE_DISPLAY_FORMAT} {...props} />;
}

/** Native `type="date"` input with the standard field wrapper. */
function NativeDateField({
  label,
  required,
  description,
  error,
  clearable,
  value,
  onChange,
  onFocus,
  onBlur,
}: DateFieldProps) {
  /** Reports the picked date, or null when cleared. */
  function handleChange(event: ChangeEvent<HTMLInputElement>) {
    onChange?.(event.currentTarget.value || null);
  }

  /** Empties the field. */
  function handleClear() {
    onChange?.(null);
  }

  return (
    <TextInput
      type="date"
      label={label}
      required={required}
      description={description}
      error={error}
      classNames={{ input: classes.nativeInput }}
      value={value ?? ""}
      onChange={handleChange}
      onFocus={onFocus}
      onBlur={onBlur}
      rightSection={
        clearable && value ? (
          <Input.ClearButton aria-label="Clear date" onClick={handleClear} />
        ) : undefined
      }
    />
  );
}
