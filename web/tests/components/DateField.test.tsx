import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { DateField } from "@/components/DateField";
import { renderWithProviders } from "@tests/render";
import { mockMobileViewport } from "@tests/viewport";

/** Renders a DateField and returns its input and change spy. */
function renderField(props: Partial<Parameters<typeof DateField>[0]> = {}) {
  const onChange = vi.fn();
  renderWithProviders(
    <DateField
      label="Date"
      value="2026-09-28"
      onChange={onChange}
      {...props}
    />,
  );
  return { onChange, input: screen.getByLabelText<HTMLInputElement>(/^Date/) };
}

describe("DateField", () => {
  it("shows a formatted calendar field on desktop", () => {
    const { input } = renderField();

    expect(input.type).not.toBe("date");
    expect(input.value).toBe("Sep 28, 2026");
  });

  it("uses the native date input on mobile", () => {
    mockMobileViewport();
    const { input } = renderField();

    expect(input.type).toBe("date");
    expect(input.value).toBe("2026-09-28");
  });

  it("reports a picked date as a calendar date on mobile", () => {
    mockMobileViewport();
    const { input, onChange } = renderField();

    fireEvent.change(input, { target: { value: "2026-10-01" } });

    expect(onChange).toHaveBeenCalledWith("2026-10-01");
  });

  it("reports a cleared date as null on mobile", () => {
    mockMobileViewport();
    const { input, onChange } = renderField();

    fireEvent.change(input, { target: { value: "" } });

    expect(onChange).toHaveBeenCalledWith(null);
  });

  it("clears a clearable field with its clear button on mobile", () => {
    mockMobileViewport();
    const { onChange } = renderField({ clearable: true });

    fireEvent.click(screen.getByRole("button", { name: "Clear date" }));

    expect(onChange).toHaveBeenCalledWith(null);
  });

  it("shows no clear button on mobile when the field isn't clearable", () => {
    mockMobileViewport();
    renderField();

    expect(screen.queryByRole("button", { name: "Clear date" })).toBeNull();
  });

  it("keeps the label, required mark, description and error on mobile", () => {
    mockMobileViewport();
    const { input } = renderField({
      required: true,
      description: "When it happened",
      error: "Date is required",
    });

    expect(input.required).toBe(true);
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByText("When it happened")).toBeTruthy();
    expect(screen.getByText("Date is required")).toBeTruthy();
  });
});
