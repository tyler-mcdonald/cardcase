import type { ReactNode } from "react";
import classes from "./MobileFormActions.module.css";

/** Cancel/Save bar stuck to the bottom of a full-screen mobile form. */
export function MobileFormActions({
  submitButton,
  cancelButton,
}: {
  submitButton: ReactNode;
  cancelButton: ReactNode;
}) {
  return (
    <div className={classes.bar}>
      {cancelButton}
      {submitButton}
    </div>
  );
}
