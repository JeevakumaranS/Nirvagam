import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Collapse } from './collapse';
import { Switch } from './switch';

describe('Collapse & Switch accessibility', () => {
  it('renders open Collapse with grid-rows-[1fr], opacity-100, aria-hidden=false, and reduced-motion support', () => {
    const html = renderToStaticMarkup(
      <Collapse
        id="standard-variant-region"
        ariaLabelledBy="standard-variant-heading"
        open={true}
      >
        <input name="price" defaultValue="500" />
      </Collapse>,
    );

    expect(html).toContain('id="standard-variant-region"');
    expect(html).toContain('role="region"');
    expect(html).toContain('aria-labelledby="standard-variant-heading"');
    expect(html).toContain('aria-hidden="false"');
    expect(html).toContain('grid-rows-[1fr]');
    expect(html).toContain('opacity-100');
    expect(html).toContain('motion-reduce:transition-none');
    expect(html).toContain('value="500"');
  });

  it('renders closed Collapse with grid-rows-[0fr], opacity-0, aria-hidden=true, and keeps children mounted', () => {
    const html = renderToStaticMarkup(
      <Collapse id="variant-builder-region" open={false}>
        <input name="attr" defaultValue="Size" />
      </Collapse>,
    );

    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain('grid-rows-[0fr]');
    expect(html).toContain('opacity-0');
    expect(html).toContain('overflow-hidden min-h-0');
    expect(html).toContain('value="Size"');
  });

  it('renders Switch with role=switch, aria-checked, aria-controls, and aria-live label', () => {
    const html = renderToStaticMarkup(
      <Switch
        checked={true}
        onChange={() => {}}
        label="On"
        ariaLabel="This product comes in multiple options"
        ariaControls="standard-variant-region variant-builder-region"
        ariaLive="polite"
      />,
    );

    expect(html).toContain('role="switch"');
    expect(html).toContain('aria-checked="true"');
    expect(html).toContain('aria-controls="standard-variant-region variant-builder-region"');
    expect(html).toContain('aria-live="polite"');
  });
});
