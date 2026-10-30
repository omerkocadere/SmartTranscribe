import { definePreset } from '@primeuix/themes';
import Aura from '@primeuix/themes/aura';

/**
 * SmartTranscribe theme: dark only.
 *
 * Built-in palettes only, no raw hex. Orange carries the brand — the "recording" light of a studio —
 * over warm stone surfaces, so the transcript reads like ink on a dim desk rather than a neon dashboard.
 */
export const SmartPreset = definePreset(Aura, {
  semantic: {
    // Aura's small fields and buttons (size="small") have 0.75rem text; the smallest text in the app is text-sm (0.875rem).
    // They keep their smaller padding.
    formField: { sm: { fontSize: '0.875rem' } },
    // Aura's menus, popovers and dropdown panels have the table's own color (surface-900) with a surface-700 line, 1.7:1 against it: on a
    // list they blend into the rows behind. A clearer line (3.6:1) and a shadow that shows on dark. One shadow: see the tooltip below.
    overlay: {
      select: { borderColor: '{surface.500}', shadow: '0 12px 32px rgb(0 0 0 / 0.7)' },
      popover: { borderColor: '{surface.500}', shadow: '0 12px 32px rgb(0 0 0 / 0.7)' },
    },
    // Aura's focus ring is 1px: too thin to find on a dark page when tabbing through a table. 2px, as the rows' own outline.
    focusRing: { width: '2px' },
    primary: {
      50: '{orange.50}',
      100: '{orange.100}',
      200: '{orange.200}',
      300: '{orange.300}',
      400: '{orange.400}',
      500: '{orange.500}',
      600: '{orange.600}',
      700: '{orange.700}',
      800: '{orange.800}',
      900: '{orange.900}',
      950: '{orange.950}',
    },
    colorScheme: {
      dark: {
        surface: {
          0: '#ffffff',
          50: '{stone.50}',
          100: '{stone.100}',
          200: '{stone.200}',
          300: '{stone.300}',
          400: '{stone.400}',
          500: '{stone.500}',
          600: '{stone.600}',
          700: '{stone.700}',
          800: '{stone.800}',
          900: '{stone.900}',
          950: '{stone.950}',
        },
        primary: {
          color: '{primary.400}',
          // Dark text on orange keeps AA contrast; white on orange.400 does not.
          contrastColor: '{stone.950}',
          hoverColor: '{primary.300}',
          activeColor: '{primary.200}',
        },
      },
    },
  },
  components: {
    // No text in the app is smaller than text-sm (0.875rem); Aura's tags (status, "#" tags) are 0.75rem.
    // The plain (secondary) tag is one step lighter than Aura's: its fill used to be the hovered row's color (surface-800), so on
    // a hovered row the "# tag" lost its box.
    tag: {
      root: { fontSize: '0.875rem' },
      colorScheme: { dark: { secondary: { background: '{surface.700}', color: '{surface.100}' } } },
    },
    // The label of a chip (the tags picked in the organize card) and of a small message (the single-speaker warning) are 0.75rem in Aura.
    chip: { label: { fontSize: '0.875rem' } },
    message: { text: { sm: { fontSize: '0.875rem' } } },
    // Aura's tooltip is 0.75rem text in a 12.5rem box: too small to read a note. Readable text and room for a paragraph.
    // Light on the dark app (stone-900 on stone-100 is about 16:1), so it never blends into a hovered row (surface-800/40)
    // or the page. The token takes one valid shadow (a comma list is wrapped in calc() by the theme and is dropped by the browser);
    // the 1px ring comes from the class the note tooltip is given, see RecordingsTable.
    tooltip: {
      root: {
        fontSize: '1rem',
        maxWidth: '32rem',
        padding: '0.625rem 0.875rem',
        background: '{surface.100}',
        color: '{surface.900}',
        shadow: '0 8px 24px rgb(0 0 0 / 0.55)',
      },
    },
  },
});
