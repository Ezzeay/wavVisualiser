import { parseBlob, type IAudioMetadata } from 'music-metadata'

export type FrequencyBand = 'low' | 'mid' | 'high'

export type WaveformPoint = {
  min: number
  max: number
}

export type LoudnessMetrics = {
  integratedDb: number
  shortTermDb: number
  momentaryDb: number
  dynamicRangeDb: number
  leftDb: number
  rightDb: number | null
  midDb: number
  sideDb: number | null
}

export type StereoPoint = {
  x: number
  y: number
  intensity: number
}

export type AudioAnalysis = {
  waveform: WaveformPoint[]
  peakEnvelope: number[]
  duration: number
  sampleRate: number
  channels: number
  peak: number
  rms: number
  crestFactorDb: number
  zeroCrossingsPerSecond: number
  stereoCorrelation: number | null
  stereoSpread: number | null
  channelBalance: number | null
  spectralCentroid: number
  spectralRolloff: number
  bandDistribution: Record<FrequencyBand, number>
  dominantBand: FrequencyBand
  spectrogram: number[][]
  vectorscope: StereoPoint[]
  loudness: LoudnessMetrics
}

export type AnalyzedAudioFile = {
  fileName: string
  fileSize: number
  metadata: IAudioMetadata
  analysis: AudioAnalysis
}

export async function analyzeAudioFile(file: File): Promise<AnalyzedAudioFile> {
  const metadata = await parseBlob(file, {
    duration: true,
    skipPostHeaders: false,
  })
  const buffer = await file.arrayBuffer()
  const audioContext = new AudioContext()

  try {
    const decoded = await audioContext.decodeAudioData(buffer.slice(0))
    return {
      fileName: file.name,
      fileSize: file.size,
      metadata,
      analysis: analyzeBuffer(decoded),
    }
  } finally {
    await audioContext.close()
  }
}

function analyzeBuffer(buffer: AudioBuffer): AudioAnalysis {
  const channels = Array.from({ length: buffer.numberOfChannels }, (_, index) =>
    buffer.getChannelData(index),
  )
  const sampleRate = buffer.sampleRate
  const duration = buffer.duration
  const sampleCount = buffer.length
  const sampleStep = Math.max(1, Math.floor(sampleCount / 220_000))

  let peak = 0
  let sumSquares = 0
  let inspectedSamples = 0
  let zeroCrossings = 0
  let previousSample = 0
  let leftEnergy = 0
  let rightEnergy = 0
  let crossEnergy = 0
  let midEnergy = 0
  let sideEnergy = 0

  for (let sampleIndex = 0; sampleIndex < sampleCount; sampleIndex += sampleStep) {
    const monoSample = getMonoSample(channels, sampleIndex)

    peak = Math.max(peak, Math.abs(monoSample))
    sumSquares += monoSample * monoSample
    inspectedSamples += 1

    if (
      sampleIndex > 0 &&
      ((monoSample >= 0 && previousSample < 0) ||
        (monoSample < 0 && previousSample >= 0))
    ) {
      zeroCrossings += 1
    }
    previousSample = monoSample

    if (channels.length >= 2) {
      const left = channels[0][sampleIndex]
      const right = channels[1][sampleIndex]
      const mid = (left + right) * 0.5
      const side = (left - right) * 0.5
      leftEnergy += left * left
      rightEnergy += right * right
      crossEnergy += left * right
      midEnergy += mid * mid
      sideEnergy += side * side
    }
  }

  const rms = Math.sqrt(sumSquares / Math.max(inspectedSamples, 1))
  const crestFactorDb = rms > 0 ? 20 * Math.log10(peak / rms) : 0
  const zeroCrossingsPerSecond = duration > 0 ? zeroCrossings / duration : 0
  const stereoCorrelation =
    channels.length >= 2 && leftEnergy > 0 && rightEnergy > 0
      ? crossEnergy / Math.sqrt(leftEnergy * rightEnergy)
      : null
  const stereoSpread =
    channels.length >= 2 && midEnergy + sideEnergy > 0
      ? sideEnergy / (midEnergy + sideEnergy)
      : null
  const channelBalance =
    channels.length >= 2 && leftEnergy + rightEnergy > 0
      ? (leftEnergy / (leftEnergy + rightEnergy)) * 100
      : null

  const waveform = buildWaveform(channels, 420)
  const peakEnvelope = buildPeakEnvelope(channels, 96)
  const spectralProfile = buildSpectralProfile(channels, sampleRate, sampleCount)
  const loudness = buildLoudnessMetrics(channels, sampleRate, sampleCount, peak)
  const vectorscope = buildVectorscope(channels, sampleCount)

  return {
    waveform,
    peakEnvelope,
    duration,
    sampleRate,
    channels: buffer.numberOfChannels,
    peak,
    rms,
    crestFactorDb,
    zeroCrossingsPerSecond,
    stereoCorrelation,
    stereoSpread,
    channelBalance,
    spectralCentroid: spectralProfile.centroid,
    spectralRolloff: spectralProfile.rolloff,
    bandDistribution: spectralProfile.bands,
    dominantBand: spectralProfile.dominantBand,
    spectrogram: spectralProfile.spectrogram,
    vectorscope,
    loudness,
  }
}

function buildWaveform(channels: Float32Array[], bucketCount: number) {
  const sampleCount = channels[0]?.length ?? 0
  if (sampleCount === 0) {
    return []
  }

  const bucketSize = Math.max(1, Math.floor(sampleCount / bucketCount))
  const waveform: WaveformPoint[] = []

  for (let bucketIndex = 0; bucketIndex < bucketCount; bucketIndex += 1) {
    const start = bucketIndex * bucketSize
    const end = Math.min(sampleCount, start + bucketSize)
    let min = 1
    let max = -1

    for (let sampleIndex = start; sampleIndex < end; sampleIndex += 1) {
      const monoSample = getMonoSample(channels, sampleIndex)
      min = Math.min(min, monoSample)
      max = Math.max(max, monoSample)
    }

    waveform.push({ min, max })
  }

  return waveform
}

function buildPeakEnvelope(channels: Float32Array[], bucketCount: number) {
  const sampleCount = channels[0]?.length ?? 0
  if (sampleCount === 0) {
    return []
  }

  const bucketSize = Math.max(1, Math.floor(sampleCount / bucketCount))
  const envelope: number[] = []
  for (let bucketIndex = 0; bucketIndex < bucketCount; bucketIndex += 1) {
    const start = bucketIndex * bucketSize
    const end = Math.min(sampleCount, start + bucketSize)
    let peak = 0
    for (let sampleIndex = start; sampleIndex < end; sampleIndex += 1) {
      peak = Math.max(peak, Math.abs(getMonoSample(channels, sampleIndex)))
    }
    envelope.push(peak)
  }
  return envelope
}

function buildSpectralProfile(
  channels: Float32Array[],
  sampleRate: number,
  sampleCount: number,
) {
  const windowSize = 1024
  const frameCount = Math.min(56, Math.max(18, Math.floor(sampleCount / windowSize)))
  const binCount = 48
  const targetFrequencies = createTargetFrequencies(binCount, 28, sampleRate / 2)
  const spectrogram = Array.from(
    { length: frameCount },
    () => new Array<number>(binCount).fill(0),
  )
  const averagedMagnitudes = new Float64Array(binCount)
  const positions = createWindowPositions(sampleCount, windowSize, frameCount)
  const hannWindow = createHannWindow(windowSize)

  fillSpectrogramFrames({
    spectrogram,
    averagedMagnitudes,
    positions,
    channels,
    windowSize,
    sampleRate,
    targetFrequencies,
    hannWindow,
  })
  normalizeSpectrogram(spectrogram)

  const { centroid, rolloff, bands } = summarizeMagnitudes(
    averagedMagnitudes,
    targetFrequencies,
  )

  const dominantBand = (Object.entries(bands) as Array<[FrequencyBand, number]>).sort(
    (left, right) => right[1] - left[1],
  )[0]?.[0] ?? 'mid'

  return {
    centroid,
    rolloff,
    bands,
    dominantBand,
    spectrogram,
  }
}

type SpectrogramFrameConfig = {
  spectrogram: number[][]
  averagedMagnitudes: Float64Array
  positions: number[]
  channels: Float32Array[]
  windowSize: number
  sampleRate: number
  targetFrequencies: number[]
  hannWindow: Float64Array
}

function fillSpectrogramFrames({
  spectrogram,
  averagedMagnitudes,
  positions,
  channels,
  windowSize,
  sampleRate,
  targetFrequencies,
  hannWindow,
}: SpectrogramFrameConfig) {
  for (let frameIndex = 0; frameIndex < positions.length; frameIndex += 1) {
    const startIndex = positions[frameIndex]
    for (let binIndex = 0; binIndex < targetFrequencies.length; binIndex += 1) {
      const magnitude = goertzelMagnitude(
        channels,
        startIndex,
        windowSize,
        sampleRate,
        targetFrequencies[binIndex],
        hannWindow,
      )
      spectrogram[frameIndex][binIndex] = magnitude
      averagedMagnitudes[binIndex] += magnitude
    }
  }
}

function normalizeSpectrogram(spectrogram: number[][]) {
  let maxMagnitude = 0
  for (const frame of spectrogram) {
    for (const value of frame) {
      maxMagnitude = Math.max(maxMagnitude, value)
    }
  }

  const normalizer = maxMagnitude > 0 ? maxMagnitude : 1
  for (const frame of spectrogram) {
    for (let index = 0; index < frame.length; index += 1) {
      frame[index] = Math.sqrt(frame[index] / normalizer)
    }
  }
}

function summarizeMagnitudes(
  averagedMagnitudes: Float64Array,
  targetFrequencies: number[],
) {
  let totalMagnitude = 0
  let weightedFrequency = 0
  let cumulativeMagnitude = 0
  let rolloff = 0
  const bandTotals: Record<FrequencyBand, number> = { low: 0, mid: 0, high: 0 }

  for (let index = 0; index < averagedMagnitudes.length; index += 1) {
    const magnitude = averagedMagnitudes[index]
    const frequency = targetFrequencies[index]
    totalMagnitude += magnitude
    weightedFrequency += magnitude * frequency
    bandTotals[getFrequencyBand(frequency)] += magnitude
  }

  const centroid = totalMagnitude > 0 ? weightedFrequency / totalMagnitude : 0
  const rolloffThreshold = totalMagnitude * 0.85

  for (let index = 0; index < averagedMagnitudes.length; index += 1) {
    cumulativeMagnitude += averagedMagnitudes[index]
    if (cumulativeMagnitude >= rolloffThreshold) {
      rolloff = targetFrequencies[index]
      break
    }
  }

  const bandTotalMagnitude = bandTotals.low + bandTotals.mid + bandTotals.high
  return {
    centroid,
    rolloff,
    bands: {
      low: bandTotalMagnitude > 0 ? (bandTotals.low / bandTotalMagnitude) * 100 : 0,
      mid: bandTotalMagnitude > 0 ? (bandTotals.mid / bandTotalMagnitude) * 100 : 0,
      high: bandTotalMagnitude > 0 ? (bandTotals.high / bandTotalMagnitude) * 100 : 0,
    },
  }
}

function getFrequencyBand(frequency: number): FrequencyBand {
  if (frequency < 250) {
    return 'low'
  }

  if (frequency < 4000) {
    return 'mid'
  }

  return 'high'
}

function buildLoudnessMetrics(
  channels: Float32Array[],
  sampleRate: number,
  sampleCount: number,
  peak: number,
): LoudnessMetrics {
  const integratedDb = rmsWindowDb(channels, 0, sampleCount)
  const momentaryDb = scanWindowDb(channels, Math.max(256, Math.floor(sampleRate * 0.4)))
  const shortTermDb = scanWindowDb(channels, Math.max(1024, Math.floor(sampleRate * 3)))
  const leftDb = rmsWindowDb(channels, 0, sampleCount, 'left')
  const rightDb = channels.length >= 2 ? rmsWindowDb(channels, 0, sampleCount, 'right') : null
  const midDb = rmsWindowDb(channels, 0, sampleCount, 'mid')
  const sideDb = channels.length >= 2 ? rmsWindowDb(channels, 0, sampleCount, 'side') : null

  return {
    integratedDb,
    shortTermDb,
    momentaryDb,
    dynamicRangeDb: peak > 0 ? 20 * Math.log10(peak) - integratedDb : 0,
    leftDb,
    rightDb,
    midDb,
    sideDb,
  }
}

function buildVectorscope(channels: Float32Array[], sampleCount: number) {
  if (channels.length < 2) {
    return []
  }

  const points: StereoPoint[] = []
  const pointCount = Math.min(1600, Math.floor(sampleCount / 32))
  const step = Math.max(1, Math.floor(sampleCount / Math.max(pointCount, 1)))

  for (let sampleIndex = 0; sampleIndex < sampleCount; sampleIndex += step) {
    const left = channels[0][sampleIndex]
    const right = channels[1][sampleIndex]
    const x = (left - right) * 0.72
    const y = (left + right) * 0.72
    points.push({
      x,
      y,
      intensity: Math.min(1, Math.hypot(left, right)),
    })
  }

  return points
}

function scanWindowDb(channels: Float32Array[], windowSize: number) {
  const sampleCount = channels[0]?.length ?? 0
  if (sampleCount === 0) {
    return -96
  }

  const step = Math.max(1, Math.floor(windowSize / 2))
  let best = -96

  for (let start = 0; start < sampleCount; start += step) {
    const end = Math.min(sampleCount, start + windowSize)
    best = Math.max(best, rmsWindowDb(channels, start, end))
  }

  return best
}

function rmsWindowDb(
  channels: Float32Array[],
  start: number,
  end: number,
  mode: 'mono' | 'left' | 'right' | 'mid' | 'side' = 'mono',
) {
  let sumSquares = 0
  let samples = 0

  for (let sampleIndex = start; sampleIndex < end; sampleIndex += 1) {
    const sample = getSampleByMode(channels, sampleIndex, mode)
    sumSquares += sample * sample
    samples += 1
  }

  const rms = Math.sqrt(sumSquares / Math.max(samples, 1))
  return rms > 0 ? 20 * Math.log10(rms) : -96
}

function getSampleByMode(
  channels: Float32Array[],
  index: number,
  mode: 'mono' | 'left' | 'right' | 'mid' | 'side',
) {
  const left = channels[0]?.[index] ?? 0
  const right = channels[1]?.[index] ?? left

  switch (mode) {
    case 'left':
      return left
    case 'right':
      return right
    case 'mid':
      return (left + right) * 0.5
    case 'side':
      return (left - right) * 0.5
    default:
      return channels.length > 1 ? (left + right) * 0.5 : left
  }
}

function getMonoSample(channels: Float32Array[], index: number) {
  let monoSample = 0
  for (const channel of channels) {
    monoSample += channel[index]
  }
  return monoSample / channels.length
}

function goertzelMagnitude(
  channels: Float32Array[],
  startIndex: number,
  windowSize: number,
  sampleRate: number,
  frequency: number,
  window: Float64Array,
) {
  const omega = (2 * Math.PI * frequency) / sampleRate
  const coefficient = 2 * Math.cos(omega)
  let q0 = 0
  let q1 = 0
  let q2 = 0

  for (let frameIndex = 0; frameIndex < windowSize; frameIndex += 1) {
    const sample = getMonoSample(channels, startIndex + frameIndex) * window[frameIndex]
    q0 = coefficient * q1 - q2 + sample
    q2 = q1
    q1 = q0
  }

  return Math.sqrt(q1 * q1 + q2 * q2 - coefficient * q1 * q2)
}

function createWindowPositions(
  sampleCount: number,
  windowSize: number,
  windows: number,
) {
  if (sampleCount <= windowSize || windows <= 1) {
    return [0]
  }

  const lastStart = sampleCount - windowSize
  const positions: number[] = []
  for (let index = 0; index < windows; index += 1) {
    positions.push(Math.floor((lastStart / (windows - 1)) * index))
  }
  return positions
}

function createTargetFrequencies(count: number, minHz: number, maxHz: number) {
  const clampedMin = Math.max(20, minHz)
  const clampedMax = Math.max(clampedMin + 1, maxHz)
  return Array.from({ length: count }, (_, index) => {
    const ratio = index / Math.max(count - 1, 1)
    return clampedMin * (clampedMax / clampedMin) ** ratio
  })
}

function createHannWindow(size: number) {
  const window = new Float64Array(size)
  for (let index = 0; index < size; index += 1) {
    window[index] = 0.5 * (1 - Math.cos((2 * Math.PI * index) / (size - 1)))
  }
  return window
}