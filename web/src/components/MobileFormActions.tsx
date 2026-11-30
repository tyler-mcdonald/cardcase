import type { ReactNode } from "react";
import classes from "./MobileFormActions.module.css";

/** Cancel/Save bar stuck to the bottom of a full-screen mobile form. */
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
    <div className={classes.bar}>
      <div className={classes.row}>
        {cancelButton}
        {submitButton}
      </div>
      {deleteButton}
    </div>
  );
}
