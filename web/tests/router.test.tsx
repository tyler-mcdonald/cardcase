import { screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { useAuth } from "@/features/auth/use-auth";
import { mockSignedInUser } from "@tests/features/auth/fixtures";
import { renderApp } from "@tests/render";

vi.mock("@/features/auth/use-auth", () => ({
  useAuth: vi.fn(),
}));

vi.mock("@/features/auth/LoginForm", () => ({
  LoginForm: () => <div>Login form</div>,
}));

vi.mock("@/features/auth/DemoEntry", () => ({
  DemoEntry: () => <div>Demo entry</div>,
}));

vi.mock("@/features/auth/HeaderAccount", () => ({
  HeaderAccount: () => <div>Header account</div>,
}));

beforeEach(() => {
  mockSignedInUser();
});

it("routes /settings to the settings page", () => {
  renderApp({ route: "/settings" });

  screen.getByRole("heading", { level: 1, name: "Settings" });
});

it("routes an unknown path to the not found page", () => {
  renderApp({ route: "/does-not-exist" });

  screen.getByRole("heading", { level: 1, name: "404: Not Found" });
});

it("redirects /settings to the login page when signed out", () => {
  vi.mocked(useAuth).mockReturnValue({ user: null });

  renderApp({ route: "/settings" });

  screen.getByText("Login form");
  expect(screen.queryByRole("heading", { name: "Settings" })).toBeNull();
});

it.each(["/login", "/demo"])(
  "shows the footer at all widths on %s",
  (route) => {
    vi.mocked(useAuth).mockReturnValue({ user: null });

    renderApp({ route });

    const footer = screen.getByRole("contentinfo");
    expect(footer.className).not.toContain("mantine-visible-from-sm");
  },
);
