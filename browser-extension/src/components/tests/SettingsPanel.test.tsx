// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BRIDGE_URL_ERROR } from '@/src/bridge/settings';
import { SettingsPanel } from '../SettingsPanel';

const okProps = {
  url: 'http://127.0.0.1:7331/mcp',
  reachable: true as boolean | null,
  onSave: async (_url: string) => {},
  onRefresh: async () => {},
  disabled: false,
};

function renderPanel(overrides: Partial<typeof okProps> = {}) {
  const onSave = vi.fn(okProps.onSave);
  const onRefresh = vi.fn(okProps.onRefresh);
  const utils = render(
    <SettingsPanel {...okProps} onSave={onSave} onRefresh={onRefresh} {...overrides} />,
  );
  return { ...utils, onSave, onRefresh };
}

const input = () => screen.getByLabelText(/bridge address/i) as HTMLInputElement;
const saveButton = () => screen.getByRole('button', { name: /save/i }) as HTMLButtonElement;

afterEach(cleanup);

describe('SettingsPanel', () => {
  it('shows the plain-language bridge description and the running state', () => {
    renderPanel();

    expect(screen.getByText(/the bridge is the small local program/i)).toBeTruthy();
    expect(screen.getByText('The local bridge is running.')).toBeTruthy();
    expect(input().value).toBe('http://127.0.0.1:7331/mcp');
  });

  it('shows the not-running state', () => {
    renderPanel({ reachable: false });

    expect(screen.getByText("The local bridge isn't running.")).toBeTruthy();
  });

  it('disables Save and explains why while disabled', () => {
    renderPanel({ disabled: true });

    expect(saveButton().disabled).toBe(true);
    expect(input().disabled).toBe(false);
    expect(screen.getByText('The bridge is offline, so saves are disabled.')).toBeTruthy();
  });

  it('does not save while disabled even when the form is submitted', () => {
    const { onSave } = renderPanel({ disabled: true });

    fireEvent.change(input(), { target: { value: 'http://127.0.0.1:9999/mcp' } });
    fireEvent.submit(input().closest('form') as HTMLFormElement);

    expect(onSave).not.toHaveBeenCalled();
  });

  it('shows a checking state before the first reply', () => {
    renderPanel({ reachable: null });

    expect(screen.getByText('Checking the local bridge…')).toBeTruthy();
  });

  it('re-checks the bridge status when Refresh status is clicked', () => {
    const { onRefresh } = renderPanel();

    fireEvent.click(screen.getByRole('button', { name: /refresh status/i }));

    expect(onRefresh).toHaveBeenCalledOnce();
  });

  it('follows a new configured address when the user is not editing', () => {
    const { rerender } = render(<SettingsPanel {...okProps} />);
    expect(input().value).toBe('http://127.0.0.1:7331/mcp');

    rerender(<SettingsPanel {...okProps} url="http://localhost:8080/mcp" />);
    expect(input().value).toBe('http://localhost:8080/mcp');
  });

  it('keeps an in-progress edit when the configured URL changes', () => {
    const { rerender } = render(<SettingsPanel {...okProps} />);
    fireEvent.change(input(), { target: { value: 'http://edited/mcp' } });

    rerender(<SettingsPanel {...okProps} url="http://b/mcp" />);
    expect(input().value).toBe('http://edited/mcp');
  });

  it('saves a trimmed address', async () => {
    const { onSave } = renderPanel();
    fireEvent.change(input(), { target: { value: '  http://127.0.0.1:8080/mcp  ' } });
    fireEvent.click(screen.getByRole('button', { name: /save/i }));

    expect(onSave).toHaveBeenCalledWith('http://127.0.0.1:8080/mcp');
  });

  it('refuses a blank address without saving', () => {
    const { onSave } = renderPanel();
    fireEvent.change(input(), { target: { value: '   ' } });
    fireEvent.click(screen.getByRole('button', { name: /save/i }));

    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByText('Enter the bridge address.')).toBeTruthy();
  });

  it('refuses a non-loopback address without saving', () => {
    const { onSave } = renderPanel();
    fireEvent.change(input(), { target: { value: 'http://example.com/mcp' } });
    fireEvent.click(screen.getByRole('button', { name: /save/i }));

    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByText(BRIDGE_URL_ERROR)).toBeTruthy();
  });

  it('refuses an address with credentials without saving', () => {
    const { onSave } = renderPanel();
    fireEvent.change(input(), { target: { value: 'http://user:pass@127.0.0.1:7331/mcp' } });
    fireEvent.click(screen.getByRole('button', { name: /save/i }));

    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByText(BRIDGE_URL_ERROR)).toBeTruthy();
  });

  it('shows the rejection message when the bridge refuses the new URL', async () => {
    renderPanel({
      onSave: async () => {
        throw new Error('bridge refused');
      },
    });
    fireEvent.change(input(), { target: { value: 'http://127.0.0.1:9999/mcp' } });
    fireEvent.click(screen.getByRole('button', { name: /save/i }));

    expect(await screen.findByText('bridge refused')).toBeTruthy();
  });

  it('falls back to a generic message when the rejection is not an Error', async () => {
    renderPanel({
      onSave: async () => {
        throw 'nope';
      },
    });
    fireEvent.change(input(), { target: { value: 'http://127.0.0.1:9999/mcp' } });
    fireEvent.click(screen.getByRole('button', { name: /save/i }));

    expect(await screen.findByText(/could not save the bridge address/i)).toBeTruthy();
  });

  it('shows a saving state and disables the form while the save is in flight', async () => {
    let release!: () => void;
    const onSave = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          release = resolve;
        }),
    );
    renderPanel({ onSave });

    fireEvent.change(input(), { target: { value: 'http://127.0.0.1:9999/mcp' } });
    fireEvent.click(screen.getByRole('button', { name: /save/i }));

    expect(screen.getByRole('button', { name: /saving/i })).toBeTruthy();
    expect(input().disabled).toBe(true);

    release();
    await screen.findByRole('button', { name: /save/i });
  });

  it('documents the manual start command for each shell and links the setup guide', () => {
    renderPanel();

    expect(screen.getByText('macOS or Linux')).toBeTruthy();
    expect(screen.getByText('JHO_MCP_UNSAFE_HTTP=1 jho mcp --http')).toBeTruthy();
    expect(screen.getByText('Windows (PowerShell)')).toBeTruthy();
    expect(screen.getByText('$env:JHO_MCP_UNSAFE_HTTP=1; jho mcp --http')).toBeTruthy();
    expect(screen.getByText('Windows (Command Prompt)')).toBeTruthy();
    expect(screen.getByText('set JHO_MCP_UNSAFE_HTTP=1 && jho mcp --http')).toBeTruthy();
    const guide = screen.getByRole('link', { name: /setup guide/i });
    expect(guide.getAttribute('href')).toContain('docs/mcp-http-transport.md');
  });
});
