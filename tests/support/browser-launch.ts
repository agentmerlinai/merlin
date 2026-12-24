/* One launch for every browser contract. WHY: Linux Chromium otherwise applies
   fontconfig hinting, quantizing glyph advances to integer px at the effective
   (zoomed) size — the same tokens measure 80.6px on Linux CI and 71.3px on
   macOS. Pinning fractional advances makes the contracts measure the token
   geometry, not the host rasterizer. */
import { chromium } from 'playwright';

export function launchChromium() {
  return chromium.launch({ args: ['--font-render-hinting=none'] });
}
