export type Slide = { src: CanvasImageSource; w: number; h: number }
export type Deck = { count: number; get: (i: number) => Promise<Slide>; close: () => void }

async function openPdf(file: File) {
  const [pdfjs, { default: workerSrc }] = await Promise.all([
    import('pdfjs-dist'),
    import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
  ])
  pdfjs.GlobalWorkerOptions.workerSrc = workerSrc
  const assets = new URL(`${import.meta.env.BASE_URL}wasm/pdf/`, location.origin).href
  const task = pdfjs.getDocument({
    data: await file.arrayBuffer(),
    cMapUrl: `${assets}cmaps/`,
    cMapPacked: true,
    standardFontDataUrl: `${assets}standard_fonts/`,
    wasmUrl: `${assets}wasm/`,
  })
  const pdf = await task.promise
  return {
    count: pdf.numPages,
    close: () => void task.destroy(),
    page: async (n: number): Promise<Slide> => {
      const page = await pdf.getPage(n + 1)
      const size = page.getViewport({ scale: 1 })
      const viewport = page.getViewport({ scale: Math.min(1920 / size.width, 1080 / size.height) })
      const canvas = document.createElement('canvas')
      canvas.width = viewport.width
      canvas.height = viewport.height
      await page.render({ canvas, viewport }).promise
      return { src: canvas, w: canvas.width, h: canvas.height }
    },
  }
}

/** Opens images and PDFs as one deck, in the order they were picked. Pages render when first shown. */
export async function openDeck(files: File[]): Promise<Deck> {
  const pages: (() => Promise<Slide>)[] = []
  const closers: (() => void)[] = []
  for (const f of files) {
    if (f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf')) {
      const pdf = await openPdf(f)
      closers.push(pdf.close)
      for (let i = 0; i < pdf.count; i++) pages.push(() => pdf.page(i))
    } else if (f.type.startsWith('image/')) {
      const img = await createImageBitmap(f)
      closers.push(() => img.close())
      pages.push(async () => ({ src: img, w: img.width, h: img.height }))
    }
  }
  if (!pages.length) throw new Error('unsupported')
  const cache = new Map<number, Promise<Slide>>()
  return {
    count: pages.length,
    get: (i) => {
      if (!cache.has(i)) cache.set(i, pages[i]())
      return cache.get(i)!
    },
    close: () => closers.forEach((c) => c()),
  }
}
