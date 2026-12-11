// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SecretField } from '../SecretField';
import type { SecretFieldProps } from '../SecretField';

function renderField(overrides: Partial<SecretFieldProps> = {}) {
  const onChange = vi.fn();
  const utils = render(
    <SecretField id="llm-key" label="API key" draft="" onChange={onChange} {...overrides} />,
  );
  return { ...utils, onChange };
}

const input = () => screen.getByLabelText('API key') as HTMLInputElement;
const revealButton = () => screen.getByRole('button', { name: /reveal/i }) as HTMLButtonElement;

beforeEach(() => {
  for (const method of ['log', 'info', 'warn', 'error', 'debug'] as const) {
    vi.spyOn(console, method).mockImplementation(() => {});
  }
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('SecretField', () => {
  it('renders a masked input with the label and description', () => {
    renderField({ draft: 'draft', description: 'Used for LLM calls' });

    const field = input();
    expect(field.type).toBe('password');
    expect(field.value).toBe('draft');
    expect(screen.getByText('Used for LLM calls')).toBeTruthy();
    expect(screen.getByText('Set')).toBeTruthy();
  });

  it('does not render the draft as visible text or logs', () => {
    const { container } = renderField({ draft: 's3cr3t-value', hasSavedSecret: true });

    expect(container.textContent).not.toContain('s3cr3t-value');
    expect(screen.queryByText('s3cr3t-value')).toBeNull();
    expect(input().value).toBe('s3cr3t-value');
  });

  it('reports Kept and the keep-empty hint when a secret is saved and the draft is empty', () => {
    renderField({ hasSavedSecret: true });

    expect(screen.getByText('Kept')).toBeTruthy();
    expect(screen.getByText('Leave empty to keep the saved value.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /reveal/i })).toBeNull();
  });

  it('reports Not set and the empty hint when nothing is saved', () => {
    renderField();

    expect(screen.getByText('Not set')).toBeTruthy();
    expect(screen.getByText('Not set. Enter a value to save it.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /reveal/i })).toBeNull();
  });

  it('warns that a non-empty draft replaces the saved value', () => {
    renderField({ draft: 'new-key', hasSavedSecret: true });

    expect(screen.getByText('Set')).toBeTruthy();
    expect(screen.getByText('This replaces the saved value. Leave empty to keep it.')).toBeTruthy();
  });

  it('says a non-empty draft is saved when nothing was stored', () => {
    renderField({ draft: 'new-key' });

    expect(screen.getByText('Set')).toBeTruthy();
    expect(screen.getByText('This value is saved when you save the form.')).toBeTruthy();
  });

  it('reports changes to the draft', () => {
    const { onChange, rerender } = renderField({ draft: '' });

    fireEvent.change(input(), { target: { value: 'typed-key' } });

    expect(onChange).toHaveBeenCalledWith('typed-key');

    rerender(<SecretField id="llm-key" label="API key" draft="typed-key" onChange={onChange} />);
    expect(input().value).toBe('typed-key');
  });

  it('asks for confirmation before revealing a draft', () => {
    renderField({ draft: 'draft' });

    fireEvent.click(screen.getByRole('button', { name: /reveal/i }));

    expect(input().type).toBe('password');
    expect(screen.getByText('Reveal this value?')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Show' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeTruthy();
  });

  it('cancels the confirmation and stays masked', () => {
    renderField({ draft: 'draft' });

    fireEvent.click(screen.getByRole('button', { name: /reveal/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(screen.queryByText('Reveal this value?')).toBeNull();
    expect(input().type).toBe('password');
  });

  it('reveals the draft only after confirmation', () => {
    renderField({ draft: 'draft' });

    fireEvent.click(screen.getByRole('button', { name: /reveal/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Show' }));

    expect(input().type).toBe('text');
    expect(screen.queryByText('Reveal this value?')).toBeNull();
    expect(screen.getByRole('button', { name: 'Hide' })).toBeTruthy();
  });

  it('re-masks the draft when Hide is pressed', () => {
    renderField({ draft: 'draft' });

    fireEvent.click(screen.getByRole('button', { name: /reveal/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Show' }));
    fireEvent.click(screen.getByRole('button', { name: 'Hide' }));

    expect(input().type).toBe('password');
    expect(screen.queryByRole('button', { name: 'Hide' })).toBeNull();
  });

  it('remasks when the user edits a revealed draft', () => {
    const { onChange, rerender } = renderField({ draft: 'draft' });

    fireEvent.click(screen.getByRole('button', { name: /reveal/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Show' }));
    expect(input().type).toBe('text');

    fireEvent.change(input(), { target: { value: 'replacement' } });
    rerender(<SecretField id="llm-key" label="API key" draft="replacement" onChange={onChange} />);

    expect(input().type).toBe('password');
    expect(screen.queryByRole('button', { name: 'Hide' })).toBeNull();
  });

  it('remasks when the parent replaces the draft without an edit', () => {
    const { rerender } = renderField({ draft: 'draft' });

    fireEvent.click(screen.getByRole('button', { name: /reveal/i }));
    fireEvent.click(screen.getByRole('button', { name: 'Show' }));
    expect(input().type).toBe('text');

    rerender(<SecretField id="llm-key" label="API key" draft="replacement" onChange={vi.fn()} />);

    expect(input().type).toBe('password');
    expect(screen.queryByRole('button', { name: 'Hide' })).toBeNull();
  });

  it('disables Show while disabled but keeps Cancel enabled', () => {
    const { rerender } = renderField({ draft: 'draft' });

    fireEvent.click(screen.getByRole('button', { name: /reveal/i }));
    expect((screen.getByRole('button', { name: 'Show' }) as HTMLButtonElement).disabled).toBe(
      false,
    );

    rerender(
      <SecretField id="llm-key" label="API key" draft="draft" onChange={vi.fn()} disabled />,
    );

    expect((screen.getByRole('button', { name: 'Show' }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole('button', { name: 'Cancel' }) as HTMLButtonElement).disabled).toBe(
      false,
    );
  });

  it('disables the input and the reveal actions while disabled', () => {
    renderField({ draft: 'draft', disabled: true });

    expect(input().disabled).toBe(true);
    expect(revealButton().disabled).toBe(true);
  });

  it('renders the error', () => {
    renderField({ draft: 'draft', error: 'Use a valid API key.' });

    expect(screen.getByText('Use a valid API key.')).toBeTruthy();
  });
});
