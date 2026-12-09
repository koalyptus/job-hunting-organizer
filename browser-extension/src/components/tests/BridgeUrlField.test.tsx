// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BridgeUrlField } from '../BridgeUrlField';

afterEach(cleanup);

describe('BridgeUrlField', () => {
  it('renders the current URL and saves a trimmed value', async () => {
    const onSave = vi.fn(async () => {});
    render(<BridgeUrlField url="http://127.0.0.1:7331/mcp" onSave={onSave} />);

    const input = screen.getByLabelText(/mcp bridge url/i) as HTMLInputElement;
    expect(input.value).toBe('http://127.0.0.1:7331/mcp');

    fireEvent.change(input, { target: { value: '  http://127.0.0.1:8080/mcp  ' } });
    fireEvent.click(screen.getByRole('button', { name: /save/i }));

    await vi.waitFor(() => {
      expect(onSave).toHaveBeenCalledWith('http://127.0.0.1:8080/mcp');
    });
    expect(screen.queryByText(/could not save|enter the bridge url/i)).toBeNull();
  });

  it('refuses an empty URL without saving', () => {
    const onSave = vi.fn(async () => {});
    render(<BridgeUrlField url="http://127.0.0.1:7331/mcp" onSave={onSave} />);

    fireEvent.change(screen.getByLabelText(/mcp bridge url/i), { target: { value: '   ' } });
    fireEvent.click(screen.getByRole('button', { name: /save/i }));

    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByText(/enter the bridge url/i)).toBeTruthy();
  });

  it('shows the rejection message when the bridge refuses the new URL', async () => {
    const onSave = vi.fn(async () => {
      throw new Error('bridge refused');
    });
    render(<BridgeUrlField url="http://127.0.0.1:7331/mcp" onSave={onSave} />);

    fireEvent.change(screen.getByLabelText(/mcp bridge url/i), {
      target: { value: 'http://127.0.0.1:9999/mcp' },
    });
    fireEvent.click(screen.getByRole('button', { name: /save/i }));

    expect(await screen.findByText(/bridge refused/i)).toBeTruthy();
    expect(screen.getByRole('button', { name: /save/i })).toBeTruthy();
  });

  it('falls back to a generic message when the rejection is not an Error', async () => {
    const onSave = vi.fn(async () => {
      throw 'nope';
    });
    render(<BridgeUrlField url="http://127.0.0.1:7331/mcp" onSave={onSave} />);

    fireEvent.change(screen.getByLabelText(/mcp bridge url/i), {
      target: { value: 'http://127.0.0.1:9999/mcp' },
    });
    fireEvent.click(screen.getByRole('button', { name: /save/i }));

    expect(await screen.findByText(/could not save the bridge url/i)).toBeTruthy();
  });

  it('shows a saving state while the save is in flight', () => {
    let release!: () => void;
    const onSave = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          release = resolve;
        }),
    );
    render(<BridgeUrlField url="http://127.0.0.1:7331/mcp" onSave={onSave} />);

    fireEvent.change(screen.getByLabelText(/mcp bridge url/i), {
      target: { value: 'http://127.0.0.1:9999/mcp' },
    });
    fireEvent.click(screen.getByRole('button', { name: /save/i }));

    expect(screen.getByRole('button', { name: /saving/i })).toBeTruthy();

    release();
    return vi.waitFor(() => {
      expect(screen.getByRole('button', { name: /save/i })).toBeTruthy();
    });
  });
  it('fills in once the configured URL arrives', () => {
    const { rerender } = render(<BridgeUrlField url="" onSave={async () => {}} />);
    expect((screen.getByLabelText(/mcp bridge url/i) as HTMLInputElement).value).toBe('');

    rerender(<BridgeUrlField url="http://127.0.0.1:7331/mcp" onSave={async () => {}} />);
    expect((screen.getByLabelText(/mcp bridge url/i) as HTMLInputElement).value).toBe(
      'http://127.0.0.1:7331/mcp',
    );
  });

  it('keeps an in-progress edit when the configured URL changes elsewhere', () => {
    const { rerender } = render(<BridgeUrlField url="http://a/mcp" onSave={async () => {}} />);
    fireEvent.change(screen.getByLabelText(/mcp bridge url/i), {
      target: { value: 'http://edited/mcp' },
    });

    rerender(<BridgeUrlField url="http://b/mcp" onSave={async () => {}} />);
    expect((screen.getByLabelText(/mcp bridge url/i) as HTMLInputElement).value).toBe(
      'http://edited/mcp',
    );
  });
});
