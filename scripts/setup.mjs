// One-time setup: puts every runtime file the app needs inside public/, so it
// never has to reach the internet afterwards. Safe to re-run; it skips files it has.
import { cp, mkdir, readdir, rename, rm, stat, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const pub = join(root, 'public')
const nm = join(root, 'node_modules')

const hf = (repo, files) =>
  files.map((f) => ({
    url: `https://huggingface.co/${repo}/resolve/main/${f}`,
    to: `models/${repo}/${f}`,
  }))

const DOWNLOADS = [
  {
    url: 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task',
    to: 'models/hand_landmarker.task',
  },
  ...hf('Xenova/quickdraw-mobilevit-small', [
    'config.json',
    // Full precision on purpose: the quantized file guesses far worse.
    'onnx/model.onnx',
  ]),
  ...hf('Xenova/trocr-small-handwritten', [
    'config.json',
    'generation_config.json',
    'preprocessor_config.json',
    'tokenizer.json',
    'tokenizer_config.json',
    'onnx/encoder_model_quantized.onnx',
    'onnx/decoder_model_merged_quantized.onnx',
  ]),
  ...hf('Xenova/whisper-tiny.en', [
    'config.json',
    'generation_config.json',
    'preprocessor_config.json',
    'tokenizer.json',
    'tokenizer_config.json',
    'onnx/encoder_model_quantized.onnx',
    'onnx/decoder_model_merged_quantized.onnx',
  ]),
]

const exists = (p) => stat(p).then((s) => s.size > 0, () => false)

async function copyRuntime() {
  // Start clean so files from an older package version never linger.
  await rm(join(pub, 'wasm'), { recursive: true, force: true })
  const pick = async (from, to, wanted) => {
    await mkdir(join(pub, to), { recursive: true })
    for (const f of await readdir(join(nm, from))) if (wanted.test(f)) await cp(join(nm, from, f), join(pub, to, f))
  }
  await pick('@mediapipe/tasks-vision/wasm', 'wasm/mediapipe', /^vision_/)
  await pick('onnxruntime-web/dist', 'wasm/ort', /^ort-wasm-simd-threaded\.asyncify\.(wasm|mjs)$/)
  for (const d of ['cmaps', 'standard_fonts', 'wasm']) {
    await cp(join(nm, 'pdfjs-dist', d), join(pub, 'wasm/pdf', d), { recursive: true })
  }
  console.log('copied  runtime files from node_modules')
}

async function download({ url, to }) {
  const dest = join(pub, to)
  if (await exists(dest)) return console.log(`have    ${to}`)
  const res = await fetch(url)
  if (!res.ok) throw new Error(`${res.status} for ${url}`)
  const data = Buffer.from(await res.arrayBuffer())
  await mkdir(dirname(dest), { recursive: true })
  await writeFile(`${dest}.part`, data)
  await rename(`${dest}.part`, dest)
  console.log(`fetched ${to} (${(data.length / 1e6).toFixed(1)} MB)`)
}

try {
  await copyRuntime()
  for (const d of DOWNLOADS) await download(d)
  console.log('\nReady. The app now runs without internet: npm run dev')
} catch (e) {
  console.error(`\nSetup stopped: ${e.message}\nCheck your connection and run "npm run setup" again; finished files are kept.`)
  process.exit(1)
}
