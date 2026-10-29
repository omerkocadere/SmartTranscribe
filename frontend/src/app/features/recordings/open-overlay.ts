/** Menus, popovers, dialogs, drawers, dropdown panels and tooltips that own the Escape key while they are open. */
const OVERLAYS = '[role="dialog"], [role="alertdialog"], .p-popover, .p-drawer, .p-select-overlay, .p-multiselect-overlay, .p-tooltip';

/**
 * Whether a menu, popover, dialog or dropdown panel is open. Only overlays with something in them count: a closed
 * `p-confirmdialog` leaves an empty `alertdialog` host in the app shell for good, and a hidden one is closed too.
 */
export function hasOpenOverlay(doc: Document = document): boolean {
  return Array.from(doc.querySelectorAll<HTMLElement>(OVERLAYS)).some(
    (el) => el.childElementCount > 0 && !el.closest('[hidden]') && el.style.display !== 'none' && el.style.visibility !== 'hidden',
  );
}
