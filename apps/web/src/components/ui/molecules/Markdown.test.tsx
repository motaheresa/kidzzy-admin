import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Markdown } from './Markdown';

describe('Markdown', () => {
  it('renders headings, emphasis and GFM tables', () => {
    const { container } = render(
      <Markdown>{'# Title\n\nSome **bold** text.\n\n| a | b |\n|---|---|\n| 1 | 2 |'}</Markdown>,
    );
    expect(screen.getByRole('heading', { name: 'Title' })).toBeInTheDocument();
    expect(screen.getByText('bold').tagName).toBe('STRONG');
    expect(screen.getByRole('table')).toBeInTheDocument();
    expect(container.querySelectorAll('td')).toHaveLength(2);
  });

  it('never renders raw HTML: it stays text', () => {
    const { container } = render(
      <Markdown>
        {'Hello <b>there</b>\n\n<script>alert(1)</script>\n\n<img src=x onerror=alert(1)>'}
      </Markdown>,
    );
    expect(container.querySelector('b')).toBeNull();
    expect(container.querySelector('script')).toBeNull();
    expect(container.querySelector('img')).toBeNull();
    expect(container.textContent).toContain('<b>');
  });

  it('opens links in a new tab without a handle on the app', () => {
    render(<Markdown>{'[recording](https://drive.google.com/x)'}</Markdown>);
    const link = screen.getByRole('link', { name: 'recording' });
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  });
});
