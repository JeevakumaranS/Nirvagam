import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  SegmentedControl,
  resolveSegmentedKeyTarget,
} from "./segmented-control";

describe("SegmentedControl accessibility & keyboard behavior", () => {
  const options = [
    { value: "exclusive", label: "Tax exclusive" },
    { value: "inclusive", label: "Tax inclusive" },
  ] as const;

  it("renders radiogroup, radio roles, aria-checked, and roving tabIndex", () => {
    const html = renderToStaticMarkup(
      <SegmentedControl
        id="tax-mode"
        ariaLabel="Tax calculation"
        options={options}
        value="exclusive"
        onChange={() => {}}
      />,
    );

    expect(html).toContain('role="radiogroup"');
    expect(html).toContain('aria-label="Tax calculation"');
    expect(html).toContain('role="radio"');
    expect(html).toContain('aria-checked="true"');
    expect(html).toContain('aria-checked="false"');
    expect(html).toContain('tabindex="0"');
    expect(html).toContain('tabindex="-1"');
    expect(html).toContain("h-10");
    expect(html).toContain("h-8");
  });

  it("moves roving selection on ArrowRight, ArrowLeft, Home, End, Space, and Enter", () => {
    expect(resolveSegmentedKeyTarget("ArrowRight", 0, options)).toBe(1);
    expect(resolveSegmentedKeyTarget("ArrowDown", 0, options)).toBe(1);
    expect(resolveSegmentedKeyTarget("ArrowLeft", 1, options)).toBe(0);
    expect(resolveSegmentedKeyTarget("ArrowLeft", 0, options)).toBe(1);
    expect(resolveSegmentedKeyTarget("Home", 1, options)).toBe(0);
    expect(resolveSegmentedKeyTarget("End", 0, options)).toBe(1);
    expect(resolveSegmentedKeyTarget(" ", 1, options)).toBe(1);
    expect(resolveSegmentedKeyTarget("Enter", 1, options)).toBe(1);
    expect(resolveSegmentedKeyTarget("Tab", 0, options)).toBeNull();
  });
});
