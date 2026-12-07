// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

interface UiOptions {
  name: string;
  position: string;
  anchor: Element;
  append: string;
  onMount: (container: HTMLElement) => void;
}

interface Captured {
  opts: UiOptions;
  container: HTMLElement;
  mount: ReturnType<typeof vi.fn>;
}

const mocks = vi.hoisted(() => ({
  getCampaign: vi.fn(async () => 'default'),
}));

vi.mock('@/src/bridge/settings', () => ({ getCampaign: mocks.getCampaign }));

const sendMessage = vi.fn();

let captured: Captured | undefined;

async function loadContent(): Promise<{
  matches: string[];
  cssInjectionMode: string;
  main: (ctx: unknown) => Promise<void>;
}> {
  vi.resetModules();
  const g = globalThis as unknown as Record<string, unknown>;
  g.defineContentScript = (config: unknown) => config;
  g.createShadowRootUi = vi.fn(async (_ctx: unknown, opts: UiOptions) => {
    const container = document.createElement('div');
    opts.onMount(container);
    const mount = vi.fn();
    captured = { opts, container, mount };
    return { mount };
  });
  g.browser = { runtime: { sendMessage } };

  const mod = await import('../entrypoints/content');
  return mod.default as unknown as {
    matches: string[];
    cssInjectionMode: string;
    main: (ctx: unknown) => Promise<void>;
  };
}

async function mount(): Promise<HTMLElement> {
  const config = await loadContent();
  await config.main({});
  return captured!.container;
}

describe('content script', () => {
  beforeEach(() => {
    sendMessage.mockReset();
    mocks.getCampaign.mockReset().mockResolvedValue('default');
    document.body.innerHTML = '';
  });

  it('registers job-board matches, injects the CSS into the shadow root and mounts', async () => {
    const config = await loadContent();
    expect(config.matches).toEqual([
      '*://www.linkedin.com/jobs/*',
      '*://www.seek.com.au/job/*',
      '*://www.seek.co.nz/job/*',
      '*://au.indeed.com/viewjob*',
      '*://www.indeed.com/viewjob*',
    ]);
    expect(config.cssInjectionMode).toBe('ui');

    const container = await mount();
    expect(captured!.mount).toHaveBeenCalledTimes(1);
    expect(captured!.opts.name).toBe('jho-track-widget');
    expect(captured!.opts.position).toBe('inline');
    expect(captured!.opts.append).toBe('before');
    expect(container.querySelector('.jho-widget')).not.toBeNull();
    expect(container.querySelector('.jho-button')?.textContent).toBe('Track in JHO');
    expect(container.querySelector('.jho-dismiss')?.textContent).toBe('×');
  });

  it('anchors next to a matching job title when present', async () => {
    const h1 = document.createElement('h1');
    h1.className = 'jobs-unified-top-card__job-title';
    document.body.appendChild(h1);
    await mount();
    expect(captured!.opts.anchor).toBe(h1);
  });

  it('falls back to the body anchor when no job title exists', async () => {
    document.body.innerHTML = '<p>no title here</p>';
    await mount();
    expect(captured!.opts.anchor).toBe(document.body);
  });

  it('tracks the current URL and shows the tracked state', async () => {
    sendMessage.mockResolvedValue({ ok: true, slug: 'abc123' });
    const container = await mount();
    const button = container.querySelector('.jho-button') as HTMLButtonElement;

    button.click();
    await vi.waitFor(() => expect(button.textContent).toBe('Tracked ✓'));

    expect(sendMessage).toHaveBeenCalledWith({
      type: 'bridge/track',
      campaign: 'default',
      url: window.location.href,
    });
    expect(button.disabled).toBe(true);
    expect((container.querySelector('.jho-widget') as HTMLElement).dataset.state).toBe('done');
  });

  it('shows the server error and allows a retry on failure', async () => {
    sendMessage.mockResolvedValue({ ok: false, error: 'boom' });
    const container = await mount();
    const button = container.querySelector('.jho-button') as HTMLButtonElement;

    button.click();
    await vi.waitFor(() => expect(button.title).toBe('boom'));

    expect(button.textContent).toBe('Track in JHO');
    expect(button.disabled).toBe(false);
    expect((container.querySelector('.jho-widget') as HTMLElement).dataset.state).toBe('error');
  });

  it('falls back to "track failed" for a non-object reply', async () => {
    sendMessage.mockResolvedValue('nope');
    const container = await mount();
    const button = container.querySelector('.jho-button') as HTMLButtonElement;

    button.click();
    await vi.waitFor(() => expect(button.title).toBe('track failed'));
  });

  it('surfaces a thrown transport error', async () => {
    sendMessage.mockRejectedValue(new Error('offline'));
    const container = await mount();
    const button = container.querySelector('.jho-button') as HTMLButtonElement;

    button.click();
    await vi.waitFor(() => expect(button.title).toBe('offline'));
  });

  it('stringifies a non-Error transport failure', async () => {
    sendMessage.mockRejectedValue('kaboom');
    const container = await mount();
    const button = container.querySelector('.jho-button') as HTMLButtonElement;

    button.click();
    await vi.waitFor(() => expect(button.title).toBe('kaboom'));
  });

  it('ignores a click when the widget is not idle', async () => {
    const container = await mount();
    const widget = container.querySelector('.jho-widget') as HTMLElement;
    widget.dataset.state = 'pending';

    const button = container.querySelector('.jho-button') as HTMLButtonElement;
    button.click();
    expect(sendMessage).not.toHaveBeenCalled();
  });

  it('removes the widget when dismissed', async () => {
    const container = await mount();
    (container.querySelector('.jho-dismiss') as HTMLButtonElement).click();
    expect(container.querySelector('.jho-widget')).toBeNull();
  });
});
