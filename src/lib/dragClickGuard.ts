export const DRAG_THRESHOLD_PX = 3
/** A new mouse gesture supersedes the pending click from a previous drag. */
export class DragClickGuard {
  private suppress = false
  private origin: { x: number; y: number } | null = null
  startGesture(point?: { x: number; y: number }) { this.suppress = false; this.origin = point ? { ...point } : null }
  pastThreshold(point: { x: number; y: number }): boolean {
    return !!this.origin && Math.hypot(point.x - this.origin.x, point.y - this.origin.y) >= DRAG_THRESHOLD_PX
  }
  finishDrag(moved: boolean) { this.suppress = moved }
  consumeClick(): boolean {
    const suppress = this.suppress
    this.suppress = false
    return suppress
  }
}
