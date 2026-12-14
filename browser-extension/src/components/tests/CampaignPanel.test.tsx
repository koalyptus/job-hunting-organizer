// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { CampaignPanel, type CampaignPanelProps } from '../CampaignPanel';

const okProps: CampaignPanelProps = {
  campaignName: 'default',
  appliedDir: '/applications',
};

function renderPanel(overrides: Partial<CampaignPanelProps> = {}) {
  return render(<CampaignPanel {...okProps} {...overrides} />);
}

const nameInput = () => screen.getByLabelText(/Campaign name/i) as HTMLInputElement;
const appliedInput = () => screen.getByLabelText(/Applied folder/i) as HTMLInputElement;

afterEach(cleanup);

describe('CampaignPanel', () => {
  it('shows the name read-only and disabled and the configured paths read-only with their state', () => {
    renderPanel();

    expect(nameInput().value).toBe('default');
    expect(nameInput().readOnly).toBe(true);
    expect(nameInput().disabled).toBe(true);
    expect(appliedInput().value).toBe('/applications');
    expect(appliedInput().readOnly).toBe(true);
    expect(screen.getAllByText('Set')).toHaveLength(1);
  });

  it('shows the defaults for unset paths', () => {
    renderPanel({ appliedDir: '' });

    expect(appliedInput().value).toBe('default/applied');
    expect(appliedInput().readOnly).toBe(true);
    expect(screen.getAllByText('Not set')).toHaveLength(1);
  });

  it('does not render a save action or confirmation for the read-only paths', () => {
    renderPanel();

    expect(screen.queryByRole('button', { name: /^save$/i })).toBeNull();
    expect(screen.queryByText(/Confirm/i)).toBeNull();
    expect(document.querySelector('form')).toBeNull();
  });

  it('shows the config read error', () => {
    renderPanel({ error: 'Could not read campaign config.' });

    expect(screen.getByText('Could not read campaign config.')).toBeTruthy();
  });

  it('shows the loading message while the config loads', () => {
    renderPanel({ loading: true });

    expect(screen.getByText('Loading campaign settings…')).toBeTruthy();
  });

  it('follows new props without local drafts', () => {
    const { rerender } = render(<CampaignPanel {...okProps} />);
    expect(appliedInput().value).toBe('/applications');

    rerender(<CampaignPanel {...okProps} appliedDir="/other-applications" />);

    expect(appliedInput().value).toBe('/other-applications');
  });
});
