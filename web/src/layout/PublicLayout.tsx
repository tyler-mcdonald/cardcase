import { Box } from "@mantine/core";
import { Outlet } from "react-router-dom";
import { Footer } from "./Footer";
import classes from "./PublicLayout.module.css";

/** Signed-out page shell with the footer pinned to the window's bottom. */
export function PublicLayout() {
  return (
    <Box className={classes.page}>
      <Box className={classes.content}>
        <Outlet />
      </Box>
      <Footer />
    </Box>
  );
}
