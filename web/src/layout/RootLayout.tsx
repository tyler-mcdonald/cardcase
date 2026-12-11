import type { Location } from "react-router-dom";
import { Outlet, ScrollRestoration } from "react-router-dom";

/** Keys saved scroll positions by path, so each page keeps its own. */
function scrollKeyForPath(location: Location) {
  return location.pathname;
}

/** Outermost route shell that restores each page's scroll position. */
export function RootLayout() {
  return (
    <>
      <ScrollRestoration getKey={scrollKeyForPath} />
      <Outlet />
    </>
  );
}
