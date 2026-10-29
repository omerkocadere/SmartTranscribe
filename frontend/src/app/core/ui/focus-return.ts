/**
 * Remembers what has focus now and returns a function that puts focus back there. PrimeNG's Dialog and ConfirmDialog do not
 * restore focus when they close (WCAG 2.4.3), so whoever opens one calls this first and calls the result once it is gone.
 * Nothing happens when the element has left the page meanwhile (e.g. its row was deleted).
 */
export function rememberFocus(): () => void {
  const active = document.activeElement;
  return () => {
    if (active instanceof HTMLElement && active !== document.body && active.isConnected) active.focus();
  };
}
