import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Stage,
  Layer,
  Group,
  Circle,
  Text,
  Arrow,
  Line,
  Rect,
  Image as KonvaImage,
} from 'react-konva'
import Konva from 'konva'
import useImage from 'use-image'
import type { CourtScale } from '../../hooks/useCourtScale'
import type { Annotation, PlayFrame } from '../../domain/play/models'
import pitchBg from '../../assets/pitch-bg.png'

/**
 * Storyboard PNG export of every animation frame, tiled in a 3-column grid.
 *
 * Renders each frame into its own hidden, non-interactive Konva stage using the
 * same court, tokens and annotation primitives as the live board, then composites
 * the captures into a single image and triggers a download.
 *
 * The pitch image is loaded once at the top of this component (via `use-image`,
 * which caches it) and shared by every frame, so all frames become ready together.
 */

const FRAME_W = 480
const FRAME_H = 240
export const STORYBOARD_GRID_COLS = 3
const GRID_GAP = 16

/** Mirrors the court-keep-aspect logic in `useCourtScale.computeScale` (2:1). */
function makeScale(w: number, h: number): CourtScale {
  const aspect = w / h
  let courtWidth: number
  let courtHeight: number
  if (aspect > 2) {
    courtHeight = h
    courtWidth = courtHeight * 2
  } else {
    courtWidth = w
    courtHeight = courtWidth / 2
  }
  const offsetX = (w - courtWidth) / 2
  const offsetY = (h - courtHeight) / 2
  return {
    stageWidth: w,
    stageHeight: h,
    offsetX,
    offsetY,
    courtWidth,
    courtHeight,
    scaleFactor: courtWidth / 800,
    toPixelX: (nx) => offsetX + nx * courtWidth,
    toPixelY: (ny) => offsetY + ny * courtHeight,
    toNormX: (px) => (px - offsetX) / courtWidth,
    toNormY: (py) => (py - offsetY) / courtHeight,
  }
}

// ── Court background layer ───────────────────────────────────────────────────

function CourtBg({
  scale,
  pitch,
}: {
  scale: CourtScale
  pitch: HTMLImageElement | undefined
}) {
  if (!pitch) {
    return <Layer listening={false} />
  }
  return (
    <Layer listening={false}>
      <KonvaImage
        image={pitch}
        x={scale.offsetX}
        y={scale.offsetY}
        width={scale.courtWidth}
        height={scale.courtHeight}
        listening={false}
      />
    </Layer>
  )
}

// ── Per-frame players / balls / annotations ──────────────────────────────────

function FrameTokens({ frame, scale }: { frame: PlayFrame; scale: CourtScale }) {
  const sf = scale.scaleFactor
  return (
    <Layer listening={false}>
      {frame.players.map((player) => {
        const r = 12 * sf
        const fontSize = Math.round(14 * sf)
        return (
          <Group
            key={player.id}
            x={scale.toPixelX(player.x)}
            y={scale.toPixelY(player.y)}
            listening={false}
          >
            <Circle
              radius={r}
              fill={player.color}
              stroke="#FFFFFF"
              strokeWidth={2 * sf}
              listening={false}
            />
            <Text
              x={-r}
              y={-fontSize * 0.6}
              width={r * 2}
              height={fontSize * 1.2}
              text={player.label}
              fill="#FFFFFF"
              fontStyle="bold"
              fontSize={Math.round(fontSize * 0.85)}
              align="center"
              verticalAlign="middle"
              listening={false}
            />
          </Group>
        )
      })}
      {frame.balls.map((ball) => {
        const r = 8 * sf
        return (
          <Group
            key={ball.id}
            x={scale.toPixelX(ball.x)}
            y={scale.toPixelY(ball.y)}
            listening={false}
          >
            <Circle radius={r + 1} fill="rgba(0,0,0,0.35)" offsetY={-3} listening={false} />
            <Circle
              radius={r}
              fill={ball.color || '#b0b0b0'}
              stroke="rgba(0,0,0,0.3)"
              strokeWidth={1}
              listening={false}
            />
          </Group>
        )
      })}
      {frame.annotations.map((ann) => (
        <FrameAnnotation key={ann.id} annotation={ann} scale={scale} />
      ))}
    </Layer>
  )
}

function FrameAnnotation({ annotation, scale }: { annotation: Annotation; scale: CourtScale }) {
  const sf = scale.scaleFactor
  switch (annotation.type) {
    case 'arrow': {
      const points = annotation.points.flatMap((p) => [
        scale.toPixelX(p.x),
        scale.toPixelY(p.y),
      ])
      const sw = annotation.strokeWidth * sf
      return (
        <Arrow
          points={points}
          stroke={annotation.color}
          strokeWidth={sw}
          fill={annotation.color}
          dash={annotation.dashed ? [8 * sf, 4 * sf] : undefined}
          pointerLength={10 * sf}
          pointerWidth={8 * sf}
          lineCap="round"
          lineJoin="round"
          listening={false}
        />
      )
    }
    case 'line': {
      const points = annotation.points.flatMap((p) => [
        scale.toPixelX(p.x),
        scale.toPixelY(p.y),
      ])
      const sw = annotation.strokeWidth * sf
      return (
        <Line
          points={points}
          stroke={annotation.color}
          strokeWidth={sw}
          dash={annotation.dashed ? [8 * sf, 4 * sf] : undefined}
          lineCap="round"
          lineJoin="round"
          listening={false}
        />
      )
    }
    case 'zone': {
      return (
        <Rect
          x={scale.toPixelX(annotation.x)}
          y={scale.toPixelY(annotation.y)}
          width={annotation.width * scale.courtWidth}
          height={annotation.height * scale.courtHeight}
          fill={annotation.color}
          opacity={annotation.opacity}
          listening={false}
        />
      )
    }
    case 'text': {
      return (
        <Text
          x={scale.toPixelX(annotation.x)}
          y={scale.toPixelY(annotation.y)}
          text={annotation.text}
          fill={annotation.color}
          fontSize={annotation.fontSize * sf}
          listening={false}
        />
      )
    }
    default:
      return null
  }
}

// ── Composite a grid of frame captures into a single canvas dataURL ─────────

function compositeStoryboard(dataUrls: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    const cols = STORYBOARD_GRID_COLS
    const rows = Math.ceil(dataUrls.length / cols)
    const canvas = document.createElement('canvas')
    canvas.width = cols * FRAME_W + (cols - 1) * GRID_GAP
    canvas.height = rows * FRAME_H + (rows - 1) * GRID_GAP
    const ctx = canvas.getContext('2d')
    if (!ctx) {
      reject(new Error('Canvas 2D context unavailable'))
      return
    }
    ctx.fillStyle = '#0f0f1a'
    ctx.fillRect(0, 0, canvas.width, canvas.height)

    const images = dataUrls.map(
      (url) =>
        new Promise<HTMLImageElement>((resolveImg, rejectImg) => {
          const img = new Image()
          img.onload = () => resolveImg(img)
          img.onerror = () => rejectImg(new Error('Could not decode a frame image'))
          img.src = url
        }),
    )

    Promise.all(images)
      .then((imgs) => {
        imgs.forEach((img, i) => {
          const col = i % cols
          const row = Math.floor(i / cols)
          ctx.drawImage(
            img,
            col * (FRAME_W + GRID_GAP),
            row * (FRAME_H + GRID_GAP),
            FRAME_W,
            FRAME_H,
          )
        })
        resolve(canvas.toDataURL('image/png'))
      })
      .catch(reject)
  })
}

interface StoryboardRendererProps {
  frames: PlayFrame[]
  filename: string
  /** Called with the composite PNG data URL when ready (pitch loaded + all frames rendered). */
  onExport: (dataUrl: string) => void
}

export default function StoryboardRenderer({ frames, filename, onExport }: StoryboardRendererProps) {
  const [pitch] = useImage(pitchBg)
  const stageRefs = useRef<Array<Konva.Stage | null>>([])
  const [ready, setReady] = useState(false)
  const firedRef = useRef(false)
  const scale = useMemo(() => makeScale(FRAME_W, FRAME_H), [])

  const setStageRef = (index: number) => (node: Konva.Stage | null) => {
    stageRefs.current[index] = node
    const all = stageRefs.current
    if (all.length !== frames.length) return
    if (all.some((n) => !n)) return
    setReady(true)
  }

  // Once every stage is mounted and the pitch image is available, export.
  useEffect(() => {
    if (!ready || !pitch || firedRef.current) return
    firedRef.current = true
    const dataUrls = stageRefs.current.map((s) => s!.toDataURL({ pixelRatio: 2 }))
    compositeStoryboard(dataUrls)
      .then((dataUrl) => {
        const a = document.createElement('a')
        a.download = `${filename}.png`
        a.href = dataUrl
        a.click()
        onExport(dataUrl)
      })
      .catch((err) => {
        console.error('Storyboard export failed', err)
      })
  }, [ready, pitch, frames, filename, onExport])

  return (
    <div style={{ display: 'none' }} aria-hidden>
      {frames.map((frame, i) => (
        <div key={frame.id ?? i} style={{ width: FRAME_W, height: FRAME_H }}>
          <Stage ref={setStageRef(i)} width={FRAME_W} height={FRAME_H} listening={false}>
            <CourtBg scale={scale} pitch={pitch} />
            <FrameTokens frame={frame} scale={scale} />
          </Stage>
        </div>
      ))}
    </div>
  )
}