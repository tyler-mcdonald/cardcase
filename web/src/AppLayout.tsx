import { Container } from "@mantine/core";
import { Outlet, useMatch } from "react-router-dom";
import { DemoWelcomeModal } from "@/features/auth/DemoWelcomeModal";
import { DesktopHeader } from "@/layout/DesktopHeader";
import { Footer } from "@/layout/Footer";
import { MobileHeader } from "@/layout/MobileHeader";
import { MobileTabBar } from "@/layout/MobileTabBar";
import classes from "./AppLayout.module.css";

/** Signed-in page shell with navigation and footer. */
export function AppLayout() {
  const isSettings = useMatch("/settings") !== null;

  return (
    <>
      <Container className={classes.page}>
        <MobileHeader />
        <DesktopHeader />
        <Outlet />
        <Footer visibleFrom={isSettings ? undefined : "sm"} />
      </Container>
      <MobileTabBar />
      <DemoWelcomeModal />
    </>
  );
}
