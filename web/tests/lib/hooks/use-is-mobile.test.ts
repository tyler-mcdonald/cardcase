import { renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { useIsMobile } from "@/lib/hooks/use-is-mobile";
import { mockMobileViewport } from "@tests/viewport";

const ROOT_FONT_SIZE_PX = 16;

/** Stubs matchMedia to evaluate max-width queries against a viewport width. */
function mockViewportWidth(widthPx: number) {
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    value: (query: string) => {
      const match = /^\(max-width: ([\d.]+)(em|px)\)$/.exec(query);
      const maxWidthPx = match
        ? Number(match[1]) * (match[2] === "em" ? ROOT_FONT_SIZE_PX : 1)
        : undefined;
      return {
        matches: maxWidthPx !== undefined && widthPx <= maxWidthPx,
        media: query,
        onchange: null,
        addListener: () => {},
        removeListener: () => {},
        addEventListener: () => {},
        removeEventListener: () => {},
        dispatchEvent: () => false,
      };
    },
  });
}

/** Returns the hook's value from its first render. */
function renderFirstValue() {
  const values: boolean[] = [];
  renderHook(() => {
    values.push(useIsMobile());
  });
  return values[0];
}

describe("useIsMobile", () => {
  it("is false at the default desktop viewport", () => {
    expect(renderFirstValue()).toBe(false);
  });

  it("is true on the first render at a mobile viewport", () => {
    mockMobileViewport();

    expect(renderFirstValue()).toBe(true);
  });

  it("is true just below the 768px breakpoint", () => {
    mockViewportWidth(767);

    expect(renderFirstValue()).toBe(true);
  });

  it("is false at the 768px breakpoint", () => {
    mockViewportWidth(768);

    expect(renderFirstValue()).toBe(false);
  });
});
