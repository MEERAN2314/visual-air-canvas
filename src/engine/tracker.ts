import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision'
import { fitToStage, type Landmark } from './gestures'

export type TrackedHand = { landmarks: Landmark[]; world?: Landmark[]; side: 'Left' | 'Right' }

const asset = (p: string) => new URL(`${import.meta.env.BASE_URL}${p}`, location.origin).href

/** MediaPipe hand tracking, loaded entirely from this app's own files. */
export class Tracker {
  private constructor(private model: HandLandmarker) {}
  private lastTime = -1

  static async load() {
    const files = await FilesetResolver.forVisionTasks(asset('wasm/mediapipe'))
    const make = (delegate: 'GPU' | 'CPU') =>
      HandLandmarker.createFromOptions(files, {
        baseOptions: { modelAssetPath: asset('models/hand_landmarker.task'), delegate },
        runningMode: 'VIDEO',
        numHands: 2,
      })
    return new Tracker(await make('GPU').catch(() => make('CPU')))
  }

  /** Null when the camera has no new frame yet. */
  detect(video: HTMLVideoElement): TrackedHand[] | null {
    if (video.readyState < 2 || video.currentTime === this.lastTime) return null
    this.lastTime = video.currentTime
    const r = this.model.detectForVideo(video, performance.now())
    return r.landmarks.map((points, i) => ({
      landmarks: points.map((l) => fitToStage(l, video.videoWidth, video.videoHeight)),
      world: r.worldLandmarks[i],
      side: r.handedness[i]?.[0]?.categoryName === 'Left' ? 'Left' : 'Right',
    }))
  }

  close() {
    this.model.close()
  }
}
