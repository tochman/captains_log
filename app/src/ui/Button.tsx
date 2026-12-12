import { useEffect, useRef, useState, type ButtonHTMLAttributes, type MouseEvent } from 'react';

type Props = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'onClick'> & {
  variant?: 'primary' | 'secondary';
  /** Return the action's promise to show the button as busy until it settles. */
  onClick?: (e: MouseEvent<HTMLButtonElement>) => void | Promise<unknown>;
};

/**
 * LCARS button. While the promise its action returns is pending, it shows a spinner, is marked
 * aria-busy and is disabled, so the owner sees the app is working and cannot start it twice.
 */
export function Button({ variant = 'secondary', className = '', type = 'button', onClick, disabled, children, ...rest }: Props) {
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  function handleClick(e: MouseEvent<HTMLButtonElement>) {
    if (running.current) return;
    const result = onClick?.(e);
    if (!(result instanceof Promise)) return;
    running.current = true;
    setBusy(true);
    const done = () => {
      running.current = false;
      if (mounted.current) setBusy(false);
    };
    result.then(done, done);
  }

  return (
    <button
      type={type}
      className={`lcars-button lcars-button--${variant}${busy ? ' is-busy' : ''} ${className}`.trim()}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      onClick={handleClick}
      {...rest}
    >
      {busy && <span className="lcars-button__spinner" aria-hidden="true" />}
      {children}
    </button>
  );
}
