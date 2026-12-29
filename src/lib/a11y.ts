export type TabKey =
  | "ArrowLeft"
  | "ArrowRight"
  | "ArrowUp"
  | "ArrowDown"
  | "Home"
  | "End";

export function getTabTargetIndex(
  key: string,
  currentIndex: number,
  count: number,
) {
  if (count <= 0) return null;
  if (key === "Home") return 0;
  if (key === "End") return count - 1;
  if (key === "ArrowLeft" || key === "ArrowUp") {
    return (currentIndex - 1 + count) % count;
  }
  if (key === "ArrowRight" || key === "ArrowDown") {
    return (currentIndex + 1) % count;
  }
  return null;
}

export function focusTab(tabId: string) {
  window.requestAnimationFrame(() => {
    document.getElementById(tabId)?.focus();
  });
}
