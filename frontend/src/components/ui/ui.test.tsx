import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { RollStrip } from './RollStrip';
import { StatusBadge } from './Badge';
import { Pagination } from './Pagination';
import { ToastProvider, useToast } from '../../context/ToastContext';
import { Button, buttonClass } from './Button';
import { Copy } from 'lucide-react';

describe('Register components', () => {
  it('keeps button icons and text on the same row and action links undecorated', () => {
    render(
      <Button>
        <Copy aria-hidden="true" />
        Copy link
      </Button>,
    );
    const button = screen.getByRole('button', { name: 'Copy link' });
    expect(button.querySelector('span')).toHaveClass('inline-flex', 'items-center');
    expect(buttonClass()).toContain('hover:no-underline');
    expect(buttonClass()).toContain('cursor-pointer');
    expect(buttonClass()).toContain('disabled:cursor-not-allowed');
  });
  it('U6 caps a 12-member roll at ten ticks with an accessible full summary', () => {
    render(
      <RollStrip
        members={Array.from({ length: 12 }, (_, i) => ({
          id: String(i),
          fullName: `Student ${i + 1}`,
          confirmed: i < 3,
        }))}
      />,
    );
    expect(screen.getByRole('img', { name: /3 of 12 confirmed/ })).toBeInTheDocument();
    expect(screen.getByText('+2')).toBeVisible();
    expect(screen.getByRole('img').querySelectorAll('span')).toHaveLength(11);
  });
  it('pairs status text with an icon rather than relying on colour', () => {
    render(<StatusBadge kind="overdue" />);
    const badge = screen.getByText('Overdue');
    expect(badge.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
  });
  it('keeps pagination within bounds', async () => {
    const change = vi.fn();
    const user = userEvent.setup();
    const view = render(
      <Pagination page={1} totalPages={2} total={21} limit={20} onPageChange={change} />,
    );
    expect(screen.getByRole('button', { name: 'Previous' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(change).toHaveBeenCalledWith(2);
    view.rerender(
      <Pagination page={2} totalPages={2} total={21} limit={20} onPageChange={change} />,
    );
    expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();
    expect(screen.getByText('Showing 21 to 21 of 21')).toBeVisible();
  });
  it('U10 shows at most three notifications and announces them politely', async () => {
    function Trigger() {
      const { notify } = useToast();
      return (
        <button
          onClick={() => {
            for (let i = 1; i <= 4; i++) notify(`Notice ${i}`);
          }}
        >
          Notify
        </button>
      );
    }
    const user = userEvent.setup();
    const { container } = render(
      <ToastProvider>
        <Trigger />
      </ToastProvider>,
    );
    await user.click(screen.getByRole('button', { name: 'Notify' }));
    expect(screen.getAllByRole('status')).toHaveLength(3);
    expect(screen.queryByText('Notice 4')).not.toBeInTheDocument();
    expect(container.querySelector('[aria-live="polite"]')).toBeInTheDocument();
  });
});
