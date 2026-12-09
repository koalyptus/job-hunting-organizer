import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';

describe('Badge', () => {
  it('renders a span by default', () => {
    const html = renderToStaticMarkup(<Badge>x</Badge>);
    expect(html).toContain('data-slot="badge"');
    expect(html).toContain('>x<');
  });

  it('renders a Slot child when asChild is set', () => {
    const html = renderToStaticMarkup(
      <Badge asChild>
        <a href="/x">link</a>
      </Badge>,
    );
    expect(html).toContain('<a');
  });
});

describe('Button', () => {
  it('renders a button by default', () => {
    const html = renderToStaticMarkup(<Button>go</Button>);
    expect(html).toContain('data-slot="button"');
    expect(html).toContain('>go<');
  });

  it('renders a Slot child when asChild is set', () => {
    const html = renderToStaticMarkup(
      <Button asChild>
        <a href="/x">go</a>
      </Button>,
    );
    expect(html).toContain('<a');
  });
});
