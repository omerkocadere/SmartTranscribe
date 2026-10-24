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
});
