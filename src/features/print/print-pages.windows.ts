import type { PrintPlan } from '@sudobility/music_drawing';
import { printSvgPages } from '@sudobility/music_ui';
import type { PrintSvgPage } from '@sudobility/music_ui';

/** A page rendered as portable SVG for the Windows print bridge. */
export type RenderedWindowsPage = PrintSvgPage;

/**
 * Render the shared print plan without Skia. The SVG is intentionally kept as
 * vector data until WebView2's print pipeline rasterises it for the selected
 * printer/PDF driver.
 *
 * The drawing is music_ui's `printSvgPages`, the one place that knows a vector
 * page is drawn in the units of its own `viewBox` and not at the bitmap
 * scale the plan carries for the other platforms.
 */
export function renderPrintPages(plan: PrintPlan): RenderedWindowsPage[] {
  return printSvgPages(plan);
}
