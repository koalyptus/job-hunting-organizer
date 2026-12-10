// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { render, createRoot } = vi.hoisted(() => {
  const render = vi.fn();
  const createRoot = vi.fn(() => ({ render }));
  return { render, createRoot };
});

vi.mock('react-dom/client', () => ({ createRoot, default: { createRoot } }));

describe('popup entry', () => {
  beforeEach(() => {
    render.mockClear();
    createRoot.mockClear();
    document.body.innerHTML = '<div id="root"></div>';
  });

  it('mounts App into the #root element', async () => {
    await import('../entrypoints/popup/main');
    expect(createRoot).toHaveBeenCalledWith(document.getElementById('root'));
    expect(render).toHaveBeenCalledTimes(1);
  }, 30_000);
});

describe('options entry', () => {
  beforeEach(() => {
    render.mockClear();
    createRoot.mockClear();
    document.body.innerHTML = '<div id="root"></div>';
  });

  it('mounts the settings page into the #root element', async () => {
    vi.resetModules();
    await import('../entrypoints/options/main');
    expect(createRoot).toHaveBeenCalledWith(document.getElementById('root'));
    expect(render).toHaveBeenCalledTimes(1);
  }, 30_000);
});
