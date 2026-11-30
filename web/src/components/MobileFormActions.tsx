import { SimpleGrid, Stack } from "@mantine/core";
import type { ReactNode } from "react";
import classes from "./MobileFormActions.module.css";

/** Action bar stuck to the bottom of a full-screen mobile form. */
export function MobileFormActions({
  submitButton,
  cancelButton,
  deleteButton,
}: {
  submitButton: ReactNode;
  cancelButton: ReactNode;
  deleteButton?: ReactNode;
}) {
  return (
    <Stack gap="xs" className={classes.bar}>
      {submitButton}
      <SimpleGrid cols={deleteButton ? 2 : 1} spacing="xs">
        {cancelButton}
        {deleteButton}
      </SimpleGrid>
    </Stack>
  );
}
