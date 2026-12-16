// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { SettingsField } from '../SettingsField';

afterEach(cleanup);

describe('SettingsField', () => {
  it('renders the label, control and description', () => {
    render(
      <SettingsField id="github-user" label="GitHub user" description="Your GitHub username">
        <input id="github-user" />
      </SettingsField>,
    );

    expect(screen.getByLabelText('GitHub user')).toBeTruthy();
    expect(screen.getByText('Your GitHub username')).toBeTruthy();
  });

  it('renders a Set badge for a set value', () => {
    render(
      <SettingsField id="github-user" label="GitHub user" status="set">
        <input id="github-user" />
      </SettingsField>,
    );

    expect(screen.getByText('Set')).toBeTruthy();
  });

  it('renders a Kept badge for a kept value', () => {
    render(
      <SettingsField id="github-user" label="GitHub user" status="kept">
        <input id="github-user" />
      </SettingsField>,
    );

    expect(screen.getByText('Kept')).toBeTruthy();
  });

  it('renders a Not set badge for an empty value', () => {
    render(
      <SettingsField id="github-user" label="GitHub user" status="not-set">
        <input id="github-user" />
      </SettingsField>,
    );

    expect(screen.getByText('Not set')).toBeTruthy();
  });

  it('renders no badge when the status is omitted', () => {
    render(
      <SettingsField id="github-user" label="GitHub user">
        <input id="github-user" />
      </SettingsField>,
    );

    expect(screen.queryByText('Set')).toBeNull();
    expect(screen.queryByText('Kept')).toBeNull();
    expect(screen.queryByText('Not set')).toBeNull();
  });

  it('renders the error under the control', () => {
    render(
      <SettingsField id="github-user" label="GitHub user" error="Enter a username.">
        <input id="github-user" />
      </SettingsField>,
    );

    expect(screen.getByText('Enter a username.')).toBeTruthy();
  });

  it('associates the description and announces errors', () => {
    render(
      <SettingsField
        id="github-user"
        label="GitHub user"
        description="Your GitHub username"
        error="Enter a username."
      >
        <input id="github-user" />
      </SettingsField>,
    );

    expect(document.getElementById('github-user-description')?.textContent).toBe(
      'Your GitHub username',
    );
    expect(screen.getByText('Enter a username.').getAttribute('role')).toBe('alert');
  });

  it('merges a custom class name', () => {
    const { container } = render(
      <SettingsField id="github-user" label="GitHub user" className="mt-4">
        <input id="github-user" />
      </SettingsField>,
    );

    expect(container.firstElementChild?.className).toContain('mt-4');
  });
});
