/** Whether the tab rail can scroll further in either direction. */
export function tabOverflowState(scrollLeft: number, clientWidth: number, scrollWidth: number) {
  return {
    left: scrollLeft > 1,
    right: scrollLeft + clientWidth < scrollWidth - 1,
  }
}
