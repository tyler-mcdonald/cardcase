import { useMemo } from "react";
import { CheckIcon, Group, Select, type SelectProps } from "@mantine/core";
import { useQuery } from "@tanstack/react-query";
import { AccountDisplayName } from "./AccountDisplayName";
import { accountLabels, accountLabelText } from "./labels";
import { allAccountsQuery } from "./queries";
import type { AccountLabel } from "./types";

const NO_LABELS = new Map<string, AccountLabel>();

/** The given labels, or the user's account labels when none are given. */
function useLabels(given: Map<string, AccountLabel> | undefined) {
  const { data } = useQuery({
    ...allAccountsQuery(),
    select: accountLabels,
    enabled: given === undefined,
  });
  return given ?? data ?? NO_LABELS;
}

/** Select options for each labelled account. */
function toOptions(labels: Map<string, AccountLabel>) {
  return Array.from(labels, ([value, label]) => ({
    value,
    label: accountLabelText(label),
  }));
}

export function AccountSelect({
  labels: givenLabels,
  ...props
}: Omit<SelectProps, "data"> & { labels?: Map<string, AccountLabel> }) {
  const labels = useLabels(givenLabels);
  const options = useMemo(() => toOptions(labels), [labels]);

  return (
    <Select
      data={options}
      renderOption={({ option, checked }) => (
        <Group gap="xs" wrap="nowrap" miw={0}>
          {checked && <CheckIcon size={12} />}
          <AccountDisplayName
            label={labels.get(option.value) ?? { name: option.label }}
            inherit
          />
        </Group>
      )}
      {...props}
    />
  );
}
