import type { AudioAnalysis, StereoPoint, WaveformPoint } from './audioAnalysis'
import { clamp, formatCorrelation } from './formatters'

type AnalysisTrackLike = {
  analysis: AudioAnalysis
}

type OverviewPanelArgs = {
  canvas: HTMLCanvasElement | null
  activeTrack: AnalysisTrackLike | null
  audioElement: HTMLAudioElement | null
  duration: number
}

export function drawOverviewPanel({
  canvas,
  activeTrack,
  audioElement,
  duration,
}: OverviewPanelArgs) {
  const waveform = activeTrack?.analysis.waveform
  const envelope = activeTrack?.analysis.peakEnvelope

  if (!canvas) {
    return
  }

  const prepared = prepareCanvas(canvas)
  if (!prepared) {
    return
  }

  const { ctx, width, height } = prepared
  drawPanelBackground(ctx, width, height)
  drawCanvasGrid(ctx, width, height, 8)

  if (!waveform || !activeTrack) {
    drawEmptyCanvasState(ctx, width, height, 'Drop a track to render the waveform preview')
    return
  }

  drawPeakEnvelope(ctx, envelope ?? [], width, height)
  drawWaveformPath(
    ctx,
    waveform,
    width,
    height,
    'rgba(160, 176, 194, 0.38)',
    'rgba(116, 149, 174, 0.14)',
  )

  const safeDuration = audioElement?.duration || duration || activeTrack.analysis.duration
  const progress =
    audioElement && safeDuration > 0
      ? Math.min(audioElement.currentTime / safeDuration, 1)
      : 0

  if (progress <= 0) {
    return
  }

  ctx.save()
  ctx.beginPath()
  ctx.rect(0, 0, width * progress, height)
  ctx.clip()
  drawWaveformPath(
    ctx,
    waveform,
    width,
    height,
    'rgba(246, 173, 60, 0.95)',
    'rgba(77, 193, 178, 0.24)',
  )
  ctx.restore()

  ctx.strokeStyle = 'rgba(255, 248, 227, 0.95)'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(width * progress, 14)
  ctx.lineTo(width * progress, height - 14)
  ctx.stroke()
}

type MonitorPanelsArgs = {
  drawOverview: () => void
  activeTrack: AnalysisTrackLike | null
  analyser: AnalyserNode | null
  timeDomain: Uint8Array<ArrayBuffer> | null
  frequencyDomain: Uint8Array<ArrayBuffer> | null
  scopeCanvas: HTMLCanvasElement | null
  spectrumCanvas: HTMLCanvasElement | null
  spectrogramCanvas: HTMLCanvasElement | null
  vectorscopeCanvas: HTMLCanvasElement | null
}

export function drawMonitorPanels({
  drawOverview,
  activeTrack,
  analyser,
  timeDomain,
  frequencyDomain,
  scopeCanvas,
  spectrumCanvas,
  spectrogramCanvas,
  vectorscopeCanvas,
}: MonitorPanelsArgs) {
  drawOverview()
  drawOscilloscope(scopeCanvas, timeDomain, analyser)
  drawSpectrum(spectrumCanvas, frequencyDomain, analyser)
  drawSpectrogram(spectrogramCanvas, activeTrack?.analysis.spectrogram ?? null)
  drawVectorscope(
    vectorscopeCanvas,
    activeTrack?.analysis.vectorscope ?? null,
    activeTrack?.analysis.stereoCorrelation ?? null,
  )
}

function prepareCanvas(canvas: HTMLCanvasElement) {
  const bounds = canvas.getBoundingClientRect()
  if (bounds.width === 0 || bounds.height === 0) {
    return null
  }

  const scale = window.devicePixelRatio || 1
  const nextWidth = Math.floor(bounds.width * scale)
  const nextHeight = Math.floor(bounds.height * scale)

  if (canvas.width !== nextWidth || canvas.height !== nextHeight) {
    canvas.width = nextWidth
    canvas.height = nextHeight
  }

  const ctx = canvas.getContext('2d')
  if (!ctx) {
    return null
  }

  ctx.setTransform(scale, 0, 0, scale, 0, 0)
  return { ctx, width: bounds.width, height: bounds.height }
}

function drawPanelBackground(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
) {
  ctx.clearRect(0, 0, width, height)
  const gradient = ctx.createLinearGradient(0, 0, width, height)
  gradient.addColorStop(0, 'rgba(6, 11, 18, 0.96)')
  gradient.addColorStop(1, 'rgba(8, 16, 24, 0.88)')
  ctx.fillStyle = gradient
  roundRect(ctx, 0, 0, width, height, 20)
  ctx.fill()
}

function drawCanvasGrid(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  columns: number,
) {
  ctx.save()
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)'
  ctx.lineWidth = 1
  for (let index = 1; index < columns; index += 1) {
    const x = (width / columns) * index
    ctx.beginPath()
    ctx.moveTo(x, 0)
    ctx.lineTo(x, height)
    ctx.stroke()
  }

  ctx.beginPath()
  ctx.moveTo(0, height / 2)
  ctx.lineTo(width, height / 2)
  ctx.stroke()
  ctx.restore()
}

function drawPeakEnvelope(
  ctx: CanvasRenderingContext2D,
  envelope: number[],
  width: number,
  height: number,
) {
  if (envelope.length === 0) {
    return
  }

  const step = width / envelope.length
  ctx.save()
  const gradient = ctx.createLinearGradient(0, 0, 0, height)
  gradient.addColorStop(0, 'rgba(246, 173, 60, 0.28)')
  gradient.addColorStop(1, 'rgba(77, 193, 178, 0.12)')
  ctx.fillStyle = gradient

  envelope.forEach((value, index) => {
    const barHeight = Math.max(4, value * height * 0.42)
    const x = index * step
    ctx.fillRect(x, height - barHeight - 8, Math.max(step - 1, 1), barHeight)
  })
  ctx.restore()
}

function drawWaveformPath(
  ctx: CanvasRenderingContext2D,
  waveform: WaveformPoint[],
  width: number,
  height: number,
  strokeStyle: string,
  fillStyle: string,
) {
  const centerY = height / 2
  const stepX = width / Math.max(waveform.length - 1, 1)

  ctx.beginPath()
  waveform.forEach((point, index) => {
    const x = index * stepX
    const y = centerY - point.max * centerY * 0.82
    if (index === 0) {
      ctx.moveTo(x, y)
    } else {
      ctx.lineTo(x, y)
    }
  })

  for (let index = waveform.length - 1; index >= 0; index -= 1) {
    const point = waveform[index]
    const x = index * stepX
    const y = centerY - point.min * centerY * 0.82
    ctx.lineTo(x, y)
  }

  ctx.closePath()
  ctx.fillStyle = fillStyle
  ctx.fill()
  ctx.strokeStyle = strokeStyle
  ctx.lineWidth = 1.5
  ctx.stroke()
}

function drawOscilloscope(
  canvas: HTMLCanvasElement | null,
  timeDomain: Uint8Array<ArrayBuffer> | null,
  analyser: AnalyserNode | null,
) {
  const prepared = canvas ? prepareCanvas(canvas) : null
  if (!prepared) {
    return
  }

  const { ctx, width, height } = prepared
  drawPanelBackground(ctx, width, height)
  drawCanvasGrid(ctx, width, height, 6)

  if (!timeDomain || !analyser) {
    drawEmptyCanvasState(ctx, width, height, 'Time-domain trace will appear here')
    return
  }

  analyser.getByteTimeDomainData(timeDomain)
  const sliceWidth = width / timeDomain.length

  ctx.beginPath()
  ctx.strokeStyle = 'rgba(77, 193, 178, 0.98)'
  ctx.lineWidth = 2

  for (let index = 0; index < timeDomain.length; index += 1) {
    const amplitude = timeDomain[index] / 128 - 1
    const x = index * sliceWidth
    const y = height / 2 + amplitude * (height * 0.34)
    if (index === 0) {
      ctx.moveTo(x, y)
    } else {
      ctx.lineTo(x, y)
    }
  }

  ctx.stroke()
}

function drawSpectrum(
  canvas: HTMLCanvasElement | null,
  frequencyDomain: Uint8Array<ArrayBuffer> | null,
  analyser: AnalyserNode | null,
) {
  const prepared = canvas ? prepareCanvas(canvas) : null
  if (!prepared) {
    return
  }

  const { ctx, width, height } = prepared
  drawPanelBackground(ctx, width, height)
  drawCanvasGrid(ctx, width, height, 6)

  if (!frequencyDomain || !analyser) {
    drawEmptyCanvasState(ctx, width, height, 'Frequency bars will appear here')
    return
  }

  analyser.getByteFrequencyData(frequencyDomain)
  const bars = buildSpectrumBars(frequencyDomain, 72)
  const barWidth = width / bars.length
  const gradient = ctx.createLinearGradient(0, 0, 0, height)
  gradient.addColorStop(0, 'rgba(246, 173, 60, 0.98)')
  gradient.addColorStop(0.55, 'rgba(243, 112, 78, 0.88)')
  gradient.addColorStop(1, 'rgba(77, 193, 178, 0.75)')

  bars.forEach((bar, index) => {
    const x = index * barWidth
    const barHeight = Math.max(4, (bar / 255) * (height - 28))
    ctx.fillStyle = gradient
    ctx.fillRect(x + 1, height - barHeight - 10, Math.max(barWidth - 2, 2), barHeight)
  })
}

function drawSpectrogram(
  canvas: HTMLCanvasElement | null,
  spectrogram: number[][] | null,
) {
  const prepared = canvas ? prepareCanvas(canvas) : null
  if (!prepared) {
    return
  }

  const { ctx, width, height } = prepared
  drawPanelBackground(ctx, width, height)

  if (!spectrogram || spectrogram.length === 0) {
    drawEmptyCanvasState(ctx, width, height, 'Spectrogram history will appear here')
    return
  }

  const rows = spectrogram.length
  const columns = spectrogram[0]?.length ?? 0
  if (columns === 0) {
    drawEmptyCanvasState(ctx, width, height, 'Spectrogram history will appear here')
    return
  }

  const cellWidth = width / rows
  const cellHeight = height / columns

  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      const value = spectrogram[row][column]
      ctx.fillStyle = getSpectrogramColor(value)
      const x = row * cellWidth
      const y = height - (column + 1) * cellHeight
      ctx.fillRect(x, y, Math.ceil(cellWidth + 1), Math.ceil(cellHeight + 1))
    }
  }

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.06)'
  ctx.lineWidth = 1
  for (let row = 1; row < 6; row += 1) {
    const y = (height / 6) * row
    ctx.beginPath()
    ctx.moveTo(0, y)
    ctx.lineTo(width, y)
    ctx.stroke()
  }
}

function drawVectorscope(
  canvas: HTMLCanvasElement | null,
  points: StereoPoint[] | null,
  correlation: number | null,
) {
  const prepared = canvas ? prepareCanvas(canvas) : null
  if (!prepared) {
    return
  }

  const { ctx, width, height } = prepared
  drawPanelBackground(ctx, width, height)
  const centerX = width / 2
  const centerY = height / 2
  const radius = Math.min(width, height) * 0.34

  ctx.save()
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)'
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.arc(centerX, centerY, radius, 0, Math.PI * 2)
  ctx.stroke()
  ctx.beginPath()
  ctx.moveTo(centerX, centerY - radius)
  ctx.lineTo(centerX, centerY + radius)
  ctx.moveTo(centerX - radius, centerY)
  ctx.lineTo(centerX + radius, centerY)
  ctx.stroke()
  ctx.restore()

  if (!points || points.length === 0) {
    drawEmptyCanvasState(ctx, width, height, 'Stereo field will appear here')
    return
  }

  points.forEach((point) => {
    const x = centerX + point.x * radius
    const y = centerY - point.y * radius
    ctx.fillStyle = `rgba(77, 193, 178, ${0.14 + point.intensity * 0.45})`
    ctx.beginPath()
    ctx.arc(x, y, 1.35 + point.intensity * 1.4, 0, Math.PI * 2)
    ctx.fill()
  })

  ctx.fillStyle = 'rgba(255, 247, 230, 0.92)'
  ctx.font = '600 13px Bahnschrift, Aptos, sans-serif'
  ctx.textAlign = 'left'
  ctx.fillText(`Corr ${formatCorrelation(correlation)}`, 18, 22)
}

function buildSpectrumBars(data: Uint8Array, count: number) {
  const bars: number[] = []
  for (let index = 0; index < count; index += 1) {
    const start = Math.floor((index / count) ** 2 * data.length)
    const end = Math.max(
      start + 1,
      Math.floor(((index + 1) / count) ** 2 * data.length),
    )
    let total = 0
    for (let offset = start; offset < end; offset += 1) {
      total += data[offset]
    }
    bars.push(total / (end - start))
  }
  return bars
}

function getSpectrogramColor(value: number) {
  const amount = clamp(value, 0, 1)
  const hue = 220 - amount * 180
  const saturation = 68 + amount * 24
  const lightness = 14 + amount * 58
  return `hsl(${hue} ${saturation}% ${lightness}%)`
}

function drawEmptyCanvasState(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  label: string,
) {
  ctx.fillStyle = 'rgba(227, 235, 243, 0.72)'
  ctx.font = '500 14px Bahnschrift, Aptos, sans-serif'
  ctx.textAlign = 'center'
  ctx.fillText(label, width / 2, height / 2 + 5)
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
) {
  ctx.beginPath()
  ctx.moveTo(x + radius, y)
  ctx.arcTo(x + width, y, x + width, y + height, radius)
  ctx.arcTo(x + width, y + height, x, y + height, radius)
  ctx.arcTo(x, y + height, x, y, radius)
  ctx.arcTo(x, y, x + width, y, radius)
  ctx.closePath()
}