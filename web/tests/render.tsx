import {
  Fragment,
  type ComponentType,
  type ReactElement,
  type ReactNode,
} from "react";
import { render, renderHook } from "@testing-library/react";
import { useQueryClient } from "@tanstack/react-query";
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

/** Renders a hook alongside the query client it uses. */
export function renderWithQueryClient<T>(useHook: () => T) {
  return renderHook(
    () => ({ hook: useHook(), queryClient: useQueryClient() }),
    { wrapper: TestProviders },
  );
}
