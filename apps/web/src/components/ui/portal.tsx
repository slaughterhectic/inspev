import { createPortal } from "react-dom";

/**
 * Renders children into `document.body` instead of in place. Every page root
 * carries the `.animate-in` class for its mount transition, and that
 * animation's keyframes end on `transform: translateY(0)` — a non-`none`
 * transform, which per the CSS spec makes that element a containing block
 * for `position: fixed` descendants forever after, not just mid-animation.
 * A modal rendered inline under it gets "fixed" relative to that page div
 * instead of the viewport, so it appears squeezed into the content area
 * instead of centered over the whole window (including the sidebar). A
 * portal sidesteps the ancestor entirely.
 */
export function Portal({ children }: { children: React.ReactNode }) {
  return createPortal(children, document.body);
}
