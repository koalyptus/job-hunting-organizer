// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { CampaignPanel, type CampaignPanelProps } from '../CampaignPanel';

const okProps: CampaignPanelProps = {
  campaignName: 'default',
};

function renderPanel(overrides: Partial<CampaignPanelProps> = {}) {
  return render(<CampaignPanel {...okProps} {...overrides} />);
}

const nameInput = () => screen.getByLabelText(/Campaign name/i) as HTMLInputElement;

afterEach(cleanup);

describe('CampaignPanel', () => {
  it('shows the campaign name read-only and disabled', () => {
    renderPanel();

    expect(nameInput().value).toBe('default');
    expect(nameInput().readOnly).toBe(true);
    expect(nameInput().disabled).toBe(true);
  });

  it('renders no applied folder or Advanced section', () => {
    renderPanel();

    expect(screen.queryByLabelText(/Applied folder/i)).toBeNull();
    expect(screen.queryByText(/Advanced/i)).toBeNull();
  });

  it('does not render a save action or confirmation', () => {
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
});
