/** Menus, popovers, dialogs, drawers, dropdown panels and tooltips that own the Escape key while they are open. */
const OVERLAYS = ['[role="dialog"]', '[role="alertdialog"]', '.p-popover', '.p-drawer', '.p-select-overlay', '.p-multiselect-overlay', '.p-tooltip'];
/** What a screen inside a drawer shares the Escape key with: the drawer itself, and a tooltip, which closes by itself, are not in the way. */
const INSIDE_A_DRAWER = OVERLAYS.filter((selector) => selector !== '.p-drawer' && selector !== '.p-tooltip').map((selector) =>
  selector.startsWith('[role=') ? `${selector}:not(.p-drawer)` : selector,
);

/**
 * Whether a menu, popover, dialog or dropdown panel is open. Only overlays with something in them count: a closed
 * `p-confirmdialog` leaves an empty `alertdialog` host in the app shell for good, and a hidden one is closed too.
 *
 * `insideDrawer`: the question is asked by the drawer itself, so it and a tooltip do not count; a panel opened over it does.
 */
export function hasOpenOverlay(doc: Document = document, insideDrawer = false): boolean {
  return Array.from(doc.querySelectorAll<HTMLElement>((insideDrawer ? INSIDE_A_DRAWER : OVERLAYS).join(', '))).some(
    (el) => el.childElementCount > 0 && !el.closest('[hidden]') && el.style.display !== 'none' && el.style.visibility !== 'hidden',
  );
}
