// Batch elapsed time, never discard a long foreground frame. Calendar and
// population consume the same interval and population handles midnight splits.
export class FrameSchedule {
  pending = 0;
  speed = 0;
  nextInspection = 0;

  advance(calendar, elapsed, running) {
    const speed = running ? calendar.speed : 0;
    if (speed !== this.speed) {
      // Settle a partial interval at the old rate before a pause or speed change.
      if (this.pending) calendar.advance(this.pending, this.speed);
      this.pending = 0;
      this.speed = speed;
    }
    if (!speed) return;
    this.pending += elapsed;
    if (this.pending >= 1 / 30 - 1e-6) {
      calendar.advance(this.pending);
      this.pending = 0;
    }
  }

  inspect(now, running, dirty) {
    if (!dirty && (!running || now < this.nextInspection)) return false;
    this.nextInspection = now + 100;
    return true;
  }
}

// Keep a margin for hats, tools, bridge offsets and tall sprites at the edge.
export function inWalkerBounds(x, y, bounds) {
  return x >= bounds[0] - 48 && y >= bounds[1] - 48
    && x <= bounds[2] + 48 && y <= bounds[3] + 48;
}
