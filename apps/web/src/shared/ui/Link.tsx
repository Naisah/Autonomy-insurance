import type { AnchorHTMLAttributes, MouseEvent } from 'react';
import { confirmLeave, navigate } from '../navigation';

export function Link({ href, onClick, ...rest }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) {
  const handle = (e: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(e);
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    if (!confirmLeave()) return;
    navigate(href);
  };
  return <a href={href} onClick={handle} {...rest} />;
}
