/**
 * Fixed-capacity byte ring buffer holding the most recent terminal output.
 *
 * Why: a remote PWA disconnects often (phone sleeps, network switches). On
 * reconnect we replay the last N bytes so the client isn't staring at a blank
 * screen until the next full redraw. This is *recent output*, not full history.
 */
export class RingBuffer {
  private buf: Buffer;
  private size = 0; // valid bytes currently stored (<= capacity)
  private start = 0; // index of oldest byte

  constructor(private capacity: number) {
    if (capacity <= 0) {
      capacity = 1;
    }
    this.buf = Buffer.allocUnsafe(capacity);
  }

  push(chunk: Buffer): void {
    if (chunk.length === 0) {
      return;
    }
    // If the chunk alone exceeds capacity, keep only its tail.
    if (chunk.length >= this.capacity) {
      chunk.copy(this.buf, 0, chunk.length - this.capacity);
      this.start = 0;
      this.size = this.capacity;
      return;
    }
    // Write position = (start + size) % capacity
    let writePos = (this.start + this.size) % this.capacity;
    const firstPart = Math.min(chunk.length, this.capacity - writePos);
    chunk.copy(this.buf, writePos, 0, firstPart);
    if (firstPart < chunk.length) {
      chunk.copy(this.buf, 0, firstPart);
    }
    const newSize = this.size + chunk.length;
    if (newSize > this.capacity) {
      // Overwrote some old bytes; advance start.
      const overflow = newSize - this.capacity;
      this.start = (this.start + overflow) % this.capacity;
      this.size = this.capacity;
    } else {
      this.size = newSize;
    }
  }

  /** Snapshot the stored bytes in correct (oldest -> newest) order. */
  snapshot(): Buffer {
    if (this.size === 0) {
      return Buffer.alloc(0);
    }
    const out = Buffer.allocUnsafe(this.size);
    const firstPart = Math.min(this.size, this.capacity - this.start);
    this.buf.copy(out, 0, this.start, this.start + firstPart);
    if (firstPart < this.size) {
      this.buf.copy(out, firstPart, 0, this.size - firstPart);
    }
    return out;
  }

  get length(): number {
    return this.size;
  }

  clear(): void {
    this.start = 0;
    this.size = 0;
  }
}
