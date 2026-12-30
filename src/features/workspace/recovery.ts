import type { Draft } from "../../shared/api"

/** Serialize writes to one document without blocking other documents. A failed
 * write is reported to its caller, but doesn't poison a subsequent retry. */
export class DocumentWrites {
  private tails = new Map<string, Promise<unknown>>()

  async settle(id: string) {
    // The dirty check after joining determines whether closing needs a prompt.
    while (this.tails.has(id)) await this.tails.get(id)!.catch(() => {})
  }

  run<T>(id: string, operation: () => Promise<T>): Promise<T> {
    const previous = this.tails.get(id)
    const current = previous ? previous.catch(() => {}).then(operation) : Promise.resolve().then(operation)
    this.tails.set(id, current)
    const release = () => { if (this.tails.get(id) === current) this.tails.delete(id) }
    void current.then(release, release)
    return current
  }
}

/** Bound the time to the next recovery point even during continuous typing.
 * The markdown file is never touched by the checkpoint timer. */
export class DraftCheckpoints {
  private timers = new Map<string, ReturnType<typeof setTimeout>>()
  private writes = new DocumentWrites()
  private known = new Set<string>()

  constructor(
    private snapshot: (id: string) => Draft | null,
    private persist: (id: string, draft: Draft | null) => Promise<void>,
    private reportError: (error: unknown) => void,
  ) {}

  // Inactive checkpoints live on disk. A later quit must not interpret an
  // unloaded document as a request to discard its recovery file.
  suspend(id: string) {
    clearTimeout(this.timers.get(id))
    this.timers.delete(id)
    this.known.delete(id)
  }

  restored(id: string) { this.known.add(id) }

  changed(id: string) {
    if (this.timers.has(id)) return
    this.timers.set(id, setTimeout(() => {
      void this.flush(id).catch(this.reportError)
    }, 750))
  }

  flush(id: string, discard = false) {
    clearTimeout(this.timers.get(id))
    this.timers.delete(id)
    return this.writes.run(id, async () => {
      const draft = discard ? null : this.snapshot(id)
      if (!draft && !this.known.has(id)) return
      if (draft) this.known.add(id)
      await this.persist(id, draft)
      if (!draft) this.known.delete(id)
    })
  }

  flushPending(discard?: ReadonlySet<string>) {
    return Promise.all([...new Set([...this.timers.keys(), ...this.known])].map(id => this.flush(id, discard?.has(id))))
  }
}
