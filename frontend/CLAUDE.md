You are an expert in TypeScript, Angular, and scalable web application development. You write functional, maintainable, performant, and accessible code following Angular and TypeScript best practices.

## UI Components: PrimeNG first (mandatory)

- Every UI control MUST be a PrimeNG 22 component when PrimeNG has one. Do NOT hand-roll controls with native elements or `role="..."` buttons.
  - Checkbox (incl. tri-state/indeterminate) → `p-checkbox`; select/dropdown → `p-select`; multi-select → `p-multiselect`; pick lists → `p-listbox`; menus → `p-menu` / `p-tieredmenu`; floating panels → `p-popover`; toggle chips → `p-togglebutton` / `p-selectbutton`; text input → `pInputText`; textarea → `pTextarea` (with `autoResize` instead of manual height/scroll code); buttons → `p-button`; tags/badges → `p-tag` / `p-chip`; dialogs → `p-dialog` / `p-confirmdialog`; toasts → `p-toast` (custom content via its template, not a custom toast component).
  - Native elements are allowed only when PrimeNG has no equivalent; say why in a one-line comment.
- Before building a control, check the PrimeNG docs: the PrimeNG MCP (`primeng@primeui` plugin, enabled in `.claude/settings.json`) when it is loaded, otherwise https://primeng.org.
- Style PrimeNG components with `class` (PrimeNG 22 has no `styleClass` input) and the existing Tailwind/`tailwindcss-primeui` tokens; don't fight the theme with custom CSS.
- Typography: never use `text-xs` (or any font size smaller than `text-sm`) anywhere in the app. The smallest text is `text-sm` (0.875rem). PrimeNG `size`/`pSize="small"` controls are allowed only when their computed font size is at least 0.875rem (check it in the browser), and text typed into a control must never look smaller than the text around it: for example the note textarea uses the same size as the note's read-mode text. When in doubt, use the default size. Tiny glyph sizes for icons (dots, check marks) are not fonts and may stay.

## TypeScript Best Practices

- Use strict type checking
- Prefer type inference when the type is obvious
- Avoid the `any` type; use `unknown` when type is uncertain

## Angular Best Practices

- Always use standalone components over NgModules
- Must NOT set `standalone: true` inside Angular decorators. It's the default in Angular v20+.
- Do NOT set `changeDetection: ChangeDetectionStrategy.OnPush` explicitly. `OnPush` is the default in Angular v22+.
- Use signals for state management
- Implement lazy loading for feature routes
- Do NOT use the `@HostBinding` and `@HostListener` decorators. Put host bindings inside the `host` object of the `@Component` or `@Directive` decorator instead
- Use `NgOptimizedImage` for all static images.
  - `NgOptimizedImage` does not work for inline base64 images.

## Accessibility Requirements

- It MUST pass all AXE checks.
- It MUST follow all WCAG AA minimums, including focus management, color contrast, and ARIA attributes.

### Components

- Keep components small and focused on a single responsibility
- Use `input()` and `output()` functions instead of decorators
- Use `model()` for two-way bound properties with `[(prop)]` syntax instead of pairing `input()` with `output()`
- Use `computed()` for derived state
- Use `linkedSignal()` for state derived from multiple reactive sources that must stay synchronized
- Prefer inline templates for small components
- Prefer Signal Forms (`@angular/forms/signals`) for new forms. They are stable in Angular v22+ and provide signal-based state, type-safe field access, and schema-based validation
- When not using Signal Forms, prefer Reactive forms instead of Template-driven ones
- Do NOT use `ngClass`, use `class` bindings instead
- Do NOT use `ngStyle`, use `style` bindings instead
- Do NOT import `CommonModule`, import only the directives and pipes the template uses, such as `AsyncPipe` or `DatePipe`
- When using external templates/styles, use paths relative to the component TS file.

## State Management

- Use signals for local component state
- Use `computed()` for derived state
- Keep state transformations pure and predictable
- Do NOT use `mutate` on signals, use `update` or `set` instead

## Templates

- Keep templates simple and avoid complex logic
- Use native control flow (`@if`, `@for`, `@switch`) instead of `*ngIf`, `*ngFor`, `*ngSwitch`
- Use the async pipe to handle observables
- Do not assume globals like (`new Date()`) are available.

## Services

- Design services around a single responsibility
- Use the `providedIn: 'root'` option for singleton services
- Prefer the `@Service` decorator over `@Injectable({providedIn: 'root'})` for new singleton services (Angular v22+)
- Use the `inject()` function instead of constructor injection
