import React from 'react';
import Svg, { Path } from 'react-native-svg';

import { useThemeTokens } from '@/hooks/use-theme-tokens';

/**
 * Buffer's mark, three stacked layers, from Simple Icons (CC0; the mark itself
 * is Buffer's). It is one colour, and Buffer's own is near black, which
 * disappears on the dark theme, so it is drawn in the text colour of the
 * theme: white on dark, black on light.
 */
export function BufferLogo({ size = 24 }: { size?: number; color?: string; strokeWidth?: number }) {
  const fill = useThemeTokens()['--color-foreground'];

  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path
        fill={fill}
        d="M1.371 5.476L11.943 0l10.686 5.476-10.686 5.495zm3.36 4.81l7.212 3.547 7.288-3.547 3.398 1.655-10.686 5.202L1.371 11.94zm0 6.171l7.212 3.911 7.288-3.91 3.398 1.815L11.943 24 1.371 18.273z"
      />
    </Svg>
  );
}
