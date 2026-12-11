// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CampaignSelector, type CampaignSelectorProps } from '../CampaignSelector';

afterEach(() => {
  cleanup();
});

function renderSelector(overrides: Partial<CampaignSelectorProps> = {}) {
  const onChange = vi.fn();
  const props: CampaignSelectorProps = {
    campaigns: ['default', 'freelance'],
    campaign: 'default',
    disabled: false,
    loading: false,
    onChange,
    ...overrides,
  };

  render(<CampaignSelector {...props} />);

  return { onChange, props };
}

function select(): HTMLSelectElement {
  return screen.getByRole('combobox', { name: /campaign/i }) as HTMLSelectElement;
}

describe('CampaignSelector', () => {
  it('lists the campaigns and selects the active one', () => {
    renderSelector();

    expect(Array.from(select().options).map((option) => option.value)).toEqual([
      'default',
      'freelance',
    ]);
    expect(select().value).toBe('default');
  });

  it('reports the campaign the user picks', () => {
    const { onChange } = renderSelector();

    fireEvent.change(select(), { target: { value: 'freelance' } });

    expect(onChange).toHaveBeenCalledWith('freelance');
  });

  it('keeps the active campaign visible when it is missing from the list', () => {
    renderSelector({ campaigns: ['freelance'], campaign: 'default' });

    expect(Array.from(select().options).map((option) => option.value)).toEqual([
      'default',
      'freelance',
    ]);
    expect(select().value).toBe('default');
  });

  it('disables the select when the bridge is unavailable', () => {
    renderSelector({ disabled: true });

    expect(select().disabled).toBe(true);
  });

  it('disables the select while the bridge is still loading', () => {
    renderSelector({ loading: true, disabled: true });

    expect(select().disabled).toBe(true);
  });

  it('shows the error under the selector', () => {
    renderSelector({ error: 'The local bridge is not running.' });

    expect(screen.getByText('The local bridge is not running.')).toBeTruthy();
  });

  it('offers an empty state and keeps the active campaign when the list is empty', () => {
    renderSelector({ campaigns: [], campaign: 'default', disabled: false });

    expect(Array.from(select().options).map((option) => option.value)).toEqual(['default']);
    expect(select().value).toBe('default');
    expect(screen.getByText('No campaigns returned by the bridge.')).toBeTruthy();
  });

  it('hides the empty state while the bridge is still loading', () => {
    renderSelector({ campaigns: [], loading: true, disabled: true });

    expect(screen.queryByText('No campaigns returned by the bridge.')).toBeNull();
  });

  it('prefers the error over the empty state', () => {
    renderSelector({ campaigns: [], error: 'Could not read campaigns.', disabled: true });

    expect(screen.getByText('Could not read campaigns.')).toBeTruthy();
    expect(screen.queryByText('No campaigns returned by the bridge.')).toBeNull();
  });
});
