import {
  Fragment,
  type ComponentType,
  type ReactElement,
  type ReactNode,
} from "react";
import { render } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import { routes } from "@/router";
import { TestBaseProviders, TestProviders } from "@tests/TestProviders";

/** Renders `ui` inside the test providers and a router at `route`. */
export function renderWithProviders(
  ui: ReactElement,
  { route }: { route?: string } = {},
) {
  return render(ui, {
    wrapper: ({ children }) => (
      <TestProviders route={route}>{children}</TestProviders>
    ),
  });
}

/** Renders the app's routes at `route`, optionally inside `wrapper`; returns the router too. */
export function renderApp({
  route = "/",
  wrapper: Wrapper = Fragment,
}: {
  route?: string;
  wrapper?: ComponentType<{ children: ReactNode }>;
} = {}) {
  const router = createMemoryRouter(routes, { initialEntries: [route] });
  const result = render(
    <Wrapper>
      <RouterProvider router={router} />
    </Wrapper>,
    { wrapper: TestBaseProviders },
  );
  return { ...result, router };
}
