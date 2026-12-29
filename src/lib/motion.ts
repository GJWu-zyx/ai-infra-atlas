export function prefersReducedMotion() {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

export function scrollBehavior(reducedMotion = prefersReducedMotion()): ScrollBehavior {
  return reducedMotion ? "auto" : "smooth";
}

export function scrollElementIntoView(
  element: Element | null,
  block: ScrollLogicalPosition = "start",
) {
  element?.scrollIntoView({
    behavior: scrollBehavior(),
    block,
  });
}

export function scrollToSection(id: string) {
  scrollElementIntoView(document.getElementById(id));
}

export function focusElementWithoutScroll(element: HTMLElement | null) {
  element?.focus({ preventScroll: true });
}
