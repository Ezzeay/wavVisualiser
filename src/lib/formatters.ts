import type { IAudioMetadata } from 'music-metadata'

export function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value))
}

export function normalizeMeterValue(
  value: number | null | undefined,
  mode: 'db' | 'range',
) {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return 0
  }

  if (mode === 'range') {
    return clamp((value / 24) * 100, 0, 100)
  }

  return clamp(((value + 60) / 60) * 100, 0, 100)
}

export function formatMeterValue(
  value: number | null | undefined,
  mode: 'db' | 'range',
) {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return '--'
  }

  if (mode === 'range') {
    return `${value.toFixed(1)} dB`
  }

  return `${value.toFixed(1)} dB`
}

export function formatTimestamp(value: number) {
  if (!Number.isFinite(value) || value <= 0) {
    return '00:00'
  }

  const totalSeconds = Math.floor(value)
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60

  if (hours > 0) {
    return `${hours}:${minutes.toString().padStart(2, '0')}:${seconds
      .toString()
      .padStart(2, '0')}`
  }

  return `${minutes.toString().padStart(2, '0')}:${seconds
    .toString()
    .padStart(2, '0')}`
}

export function formatBytes(value: number) {
  if (!Number.isFinite(value) || value <= 0) {
    return '--'
  }

  const units = ['B', 'KB', 'MB', 'GB']
  let size = value
  let unitIndex = 0
  while (size >= 1024 && unitIndex < units.length - 1) {
    size /= 1024
    unitIndex += 1
  }
  return `${size.toFixed(size >= 10 || unitIndex === 0 ? 0 : 1)} ${units[unitIndex]}`
}

export function formatFrequency(value: number) {
  if (!Number.isFinite(value) || value <= 0) {
    return '--'
  }
  if (value >= 1000) {
    return `${(value / 1000).toFixed(2)} kHz`
  }
  return `${value.toFixed(0)} Hz`
}

export function formatDbfs(value: number) {
  if (!Number.isFinite(value) || value <= 0) {
    return '--'
  }
  return `${(20 * Math.log10(value)).toFixed(1)} dBFS`
}

export function formatSignedDb(value: number | null | undefined) {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return 'Unavailable'
  }
  return `${value.toFixed(1)} dB`
}

export function formatBitrate(value: number | undefined) {
  if (!value || !Number.isFinite(value)) {
    return 'Unavailable'
  }
  return `${Math.round(value / 1000)} kbps`
}

export function formatChannels(value: number | undefined) {
  if (!value) {
    return 'Unavailable'
  }
  if (value === 1) {
    return 'Mono'
  }
  if (value === 2) {
    return 'Stereo'
  }
  return `${value} channels`
}

export function formatSampleRate(value: number | undefined) {
  if (!value) {
    return 'Unavailable'
  }
  return `${(value / 1000).toFixed(value % 1000 === 0 ? 1 : 2)} kHz`
}

export function formatCorrelation(value: number | null | undefined) {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return 'Unavailable'
  }
  return value.toFixed(2)
}

export function formatPercent(value: number | null | undefined) {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return 'Unavailable'
  }
  return `${(value * 100).toFixed(0)}%`
}

export function formatBalance(value: number | null | undefined) {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return 'Unavailable'
  }

  const delta = value - 50
  if (Math.abs(delta) < 1) {
    return 'Centered'
  }

  return `${Math.abs(delta).toFixed(0)}% ${delta > 0 ? 'L' : 'R'}`
}

export function formatTagTypes(metadata: IAudioMetadata | undefined) {
  if (!metadata?.format.tagTypes || metadata.format.tagTypes.length === 0) {
    return 'Unavailable'
  }
  return metadata.format.tagTypes.join(', ')
}

export function capitalize(value: string) {
  return `${value.charAt(0).toUpperCase()}${value.slice(1)}`
}