import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  FORM_CONTROL_CLASS,
  Field,
  FormGrid,
  FormSection,
} from "./form-primitives";

describe("Field, FormGrid & FormSection spacing and error layout", () => {
  it("renders no min-h-5 or empty helper row when no hint or error is provided", () => {
    const html = renderToStaticMarkup(
      <Field id="f-name" label="Product name" required>
        <input id="f-name" className={FORM_CONTROL_CLASS} />
      </Field>,
    );

    expect(html).not.toContain("min-h-5");
    expect(html).not.toContain("<p");
    expect(html).not.toContain("&nbsp;");
    expect(html).toContain("flex min-w-0 scroll-mt-6 flex-col gap-1.5");
    expect(html).toContain("ml-1 text-danger");
    expect(html).toContain("!h-10");
  });

  it("renders errors in flow (no absolute class) with aria-invalid and destructive styling", () => {
    const html = renderToStaticMarkup(
      <Field id="f-mrp" label="MRP" optional error="MRP can't be lower than the retail price">
        {({ id, describedBy, invalid }) => (
          <input
            id={id}
            aria-invalid={invalid}
            aria-describedby={describedBy}
            className={FORM_CONTROL_CLASS}
          />
        )}
      </Field>,
    );

    expect(html).toContain('aria-invalid="true"');
    expect(html).toContain("aria-[invalid=true]:!border-danger");
    expect(html).toContain("aria-[invalid=true]:focus-visible:!ring-danger/30");
    expect(html).toContain('role="alert"');
    expect(html).toContain("text-xs font-medium leading-4 text-danger");
    expect(html).not.toContain("absolute");
    expect(html).toContain("MRP can&#x27;t be lower than the retail price");
  });

  it("uses 20px row gap in FormGrid and 24px divider spacing in FormSection", () => {
    const gridHtml = renderToStaticMarkup(
      <FormGrid>
        <div />
      </FormGrid>,
    );
    const sectionHtml = renderToStaticMarkup(
      <FormSection title="Pricing" description="Set prices">
        <div />
      </FormSection>,
    );

    expect(gridHtml).toContain("gap-x-4 gap-y-5 sm:grid-cols-2");
    expect(sectionHtml).toContain("space-y-4 border-t border-border/70 pt-6");
    expect(sectionHtml).toContain("mt-1 text-sm text-text-secondary");
  });
});
