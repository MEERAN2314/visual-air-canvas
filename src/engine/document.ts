import type { Item } from './types'

type Page = { items: Item[]; past: Item[][]; future: Item[][] }
const LIMIT = 200

/** The drawing, one page per slide, each with its own undo history. Item arrays are never mutated. */
export class Doc {
  private pages = new Map<number, Page>()
  private index = 0
  private base: Item[] | null = null
  onChange: () => void = () => {}

  private get page() {
    let p = this.pages.get(this.index)
    if (!p) this.pages.set(this.index, (p = { items: [], past: [], future: [] }))
    return p
  }
  get items() {
    return this.page.items
  }
  get hasPreview() {
    return this.base !== null
  }
  get canUndo() {
    return this.page.past.length > 0
  }
  get canRedo() {
    return this.page.future.length > 0
  }

  /** Show a change without recording it, e.g. while dragging. Finish with `commit`. */
  preview(items: Item[]) {
    this.base ??= this.page.items
    this.page.items = items
    this.onChange()
  }

  /** Record one undo step (covering any previews since the last one). */
  commit(items: Item[] = this.page.items) {
    const p = this.page
    const before = this.base ?? p.items
    this.base = null
    p.items = items
    if (before !== items) {
      p.past.push(before)
      if (p.past.length > LIMIT) p.past.shift()
      p.future = []
    }
    this.onChange()
  }

  add(item: Item) {
    this.commit([...this.items, item])
  }
  clear() {
    if (this.items.length) this.commit([])
  }

  undo() {
    this.commit()
    const p = this.page
    const prev = p.past.pop()
    if (!prev) return
    p.future.push(p.items)
    p.items = prev
    this.onChange()
  }
  redo() {
    this.commit()
    const p = this.page
    const next = p.future.pop()
    if (!next) return
    p.past.push(p.items)
    p.items = next
    this.onChange()
  }

  goTo(index: number) {
    this.commit()
    this.index = index
    this.onChange()
  }
  /** Forget every page except the first, for when a slide deck is closed or replaced. */
  dropSlides() {
    this.commit()
    this.pages = new Map([[0, this.pages.get(0) ?? { items: [], past: [], future: [] }]])
    this.index = 0
    this.onChange()
  }
}
