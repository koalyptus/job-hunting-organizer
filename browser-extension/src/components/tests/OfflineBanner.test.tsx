// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { OfflineBanner } from '../OfflineBanner';

afterEach(cleanup);

describe('OfflineBanner', () => {
  it('renders the message as an alert', () => {
    render(<OfflineBanner message="The local bridge is offline." />);

    const banner = screen.getByRole('alert');
    expect(banner).toBeTruthy();
    expect(screen.getByText('The local bridge is offline.')).toBeTruthy();
  });

  it('renders a retry button that calls onRetry', () => {
    const onRetry = vi.fn();
    render(<OfflineBanner message="Bridge offline." onRetry={onRetry} />);

    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

    expect(onRetry).toHaveBeenCalledOnce();
  });

  it('uses a custom retry label', () => {
    const onRetry = vi.fn();
    render(<OfflineBanner message="Bridge offline." onRetry={onRetry} retryLabel="Check bridge" />);

    fireEvent.click(screen.getByRole('button', { name: 'Check bridge' }));

    expect(onRetry).toHaveBeenCalledOnce();
  });

  it('renders no retry button when no handler is given', () => {
    render(<OfflineBanner message="Bridge offline." />);

    expect(screen.queryByRole('button', { name: /retry/i })).toBeNull();
  });
});
