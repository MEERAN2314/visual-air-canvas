import {
  AutoModelForImageClassification,
  AutoModelForVision2Seq,
  AutoProcessor,
  AutoTokenizer,
  env,
  pipeline,
  RawImage,
  Tensor,
  type AutomaticSpeechRecognitionPipeline,
  type PreTrainedModel,
  type Processor,
} from '@huggingface/transformers'

export type AiRequest =
  | { do: 'load'; what: 'guess' | 'read' | 'listen' }
  | { do: 'guess'; pixels: Float32Array; among: string[] }
  | { do: 'read'; image: ImageData }
  | { do: 'listen'; audio: Float32Array }

// Everything comes from this app's own public/ folder; the network is never used.
const base = new URL(import.meta.env.BASE_URL, self.location.origin).href
env.allowRemoteModels = false
env.allowLocalModels = true
env.useBrowserCache = false
// Must be a path, not a full URL: the library treats full URLs as remote and skips them.
env.localModelPath = `${import.meta.env.BASE_URL}models/`
env.backends.onnx.wasm!.wasmPaths = `${base}wasm/ort/`

const opts = { dtype: 'q8', device: 'wasm' } as const
const once = <T>(make: () => Promise<T>) => {
  let p: Promise<T> | null = null
  return () => (p ??= make().catch((e) => ((p = null), Promise.reject(e))))
}
const models = {
  guess: once<PreTrainedModel>(() =>
    AutoModelForImageClassification.from_pretrained('Xenova/quickdraw-mobilevit-small', { ...opts, dtype: 'fp32' }),
  ),
  read: once(async () => {
    const id = 'Xenova/trocr-small-handwritten'
    const [model, processor, tokenizer] = await Promise.all([
      AutoModelForVision2Seq.from_pretrained(id, opts) as Promise<PreTrainedModel>,
      AutoProcessor.from_pretrained(id) as Promise<Processor>,
      AutoTokenizer.from_pretrained(id),
    ])
    return { model, processor, tokenizer }
  }),
  listen: once(
    async () =>
      (await pipeline('automatic-speech-recognition', 'Xenova/whisper-tiny.en', opts)) as AutomaticSpeechRecognitionPipeline,
  ),
}

async function run(r: AiRequest): Promise<unknown> {
  if (r.do === 'load') return void (await models[r.what]())
  if (r.do === 'guess') {
    const model = await models.guess()
    const { logits } = await model({ pixel_values: new Tensor('float32', r.pixels, [1, 1, 28, 28]) })
    const labels = (model.config as unknown as { id2label: Record<number, string> }).id2label
    return Array.from(logits.data as Float32Array)
      .map((score, i) => ({ score, label: labels[i] }))
      .filter((g) => r.among.includes(g.label))
      .sort((a, b) => b.score - a.score)
      .slice(0, 3)
      .map((g) => g.label)
  }
  if (r.do === 'read') {
    const { model, processor, tokenizer } = await models.read()
    const image = new RawImage(new Uint8ClampedArray(r.image.data), r.image.width, r.image.height, 4).rgb()
    const { pixel_values } = await processor(image)
    const ids = (await model.generate({ inputs: pixel_values, max_new_tokens: 40 })) as Tensor
    return tokenizer.batch_decode(ids, { skip_special_tokens: true })[0]?.trim() ?? ''
  }
  const listen = await models.listen()
  const out = await listen(r.audio, { max_new_tokens: 24 })
  return (Array.isArray(out) ? out[0] : out).text.trim()
}

self.onmessage = async (e: MessageEvent<{ id: number; req: AiRequest }>) => {
  const { id, req } = e.data
  try {
    self.postMessage({ id, ok: await run(req) })
  } catch (err) {
    self.postMessage({ id, error: err instanceof Error ? err.message : String(err) })
  }
}
