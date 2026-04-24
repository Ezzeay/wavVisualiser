import type { IAudioMetadata } from 'music-metadata'
import type { AudioAnalysis } from './audioAnalysis'
import {
  capitalize,
  clamp,
  formatBalance,
  formatChannels,
  formatCorrelation,
  formatDbfs,
  formatPercent,
  formatSampleRate,
} from './formatters'

export type MasteringStatus = 'good' | 'watch' | 'hot'

export type MasteringSignal = {
  label: string
  value: string
  status: MasteringStatus
  note: string
}

export type PreviewTwoStat = {
  label: string
  value: string
  note: string
}

export function buildMasteringReadinessScore(masteringSignals: MasteringSignal[]) {
  if (masteringSignals.length === 1 && masteringSignals[0]?.label === 'Status') {
    return '00'
  }

  let score = 100
  for (const signal of masteringSignals) {
    if (signal.status === 'hot') {
      score -= 18
      continue
    }

    if (signal.status === 'watch') {
      score -= 9
    }
  }

  return clamp(score, 24, 100).toFixed(0).padStart(2, '0')
}

export function buildPreviewTwoStats(
  analysis: AudioAnalysis | null | undefined,
  loudness: AudioAnalysis['loudness'] | undefined,
  format: IAudioMetadata['format'] | undefined,
): PreviewTwoStat[] {
  if (!analysis) {
    return [
      {
        label: 'Headroom',
        value: '--',
        note: 'Load a file to open the panoramic deck.',
      },
      {
        label: 'Stereo image',
        value: '--',
        note: 'Vectorscope and width grading appear here.',
      },
      {
        label: 'Energy focus',
        value: '--',
        note: 'The dominant tonal band becomes your quick translation cue.',
      },
      {
        label: 'Render profile',
        value: '--',
        note: 'Codec and sample-rate context are surfaced for mastering decisions.',
      },
    ]
  }

  return [
    {
      label: 'Headroom',
      value: formatDbfs(analysis.peak),
      note: loudness ? `Integrated ${loudness.integratedDb.toFixed(1)} dB` : 'Peak over full decode',
    },
    {
      label: 'Stereo image',
      value: formatPercent(analysis.stereoSpread),
      note: `Correlation ${formatCorrelation(analysis.stereoCorrelation)}`,
    },
    {
      label: 'Energy focus',
      value: capitalize(analysis.dominantBand),
      note: `${analysis.bandDistribution[analysis.dominantBand].toFixed(0)}% of the tonal profile`,
    },
    {
      label: 'Render profile',
      value: formatSampleRate(format?.sampleRate ?? analysis.sampleRate),
      note: `${format?.container ?? 'Decoded source'} / ${formatChannels(format?.numberOfChannels ?? analysis.channels)}`,
    },
  ]
}

export function buildMasteringSignals(
  analysis: AudioAnalysis | null | undefined,
): MasteringSignal[] {
  if (!analysis) {
    return [
      {
        label: 'Status',
        value: 'Waiting',
        status: 'watch',
        note: 'Load a track to generate mastering-oriented guidance.',
      },
    ]
  }

  return [
    buildDensitySignal(analysis),
    buildPunchSignal(analysis),
    buildStereoSignal(analysis),
    buildLowEndSignal(analysis),
    buildBalanceSignal(analysis),
  ]
}

function evaluateSignal(
  label: string,
  value: string,
  status: MasteringStatus,
  note: string,
): MasteringSignal {
  return { label, value, status, note }
}

function buildDensitySignal(analysis: AudioAnalysis) {
  const integrated = analysis.loudness.integratedDb
  if (integrated > -9) {
    return evaluateSignal(
      'Density',
      `${integrated.toFixed(1)} dB`,
      'hot',
      'Very dense. Back off limiting or clipping if the mix is folding in.',
    )
  }

  if (integrated < -18) {
    return evaluateSignal(
      'Density',
      `${integrated.toFixed(1)} dB`,
      'watch',
      'Conservative level. You may have room for more forwardness.',
    )
  }

  return evaluateSignal(
    'Density',
    `${integrated.toFixed(1)} dB`,
    'good',
    'In a workable mastering zone for many modern releases.',
  )
}

function buildPunchSignal(analysis: AudioAnalysis) {
  const crest = analysis.crestFactorDb
  if (crest < 6) {
    return evaluateSignal(
      'Punch',
      `${crest.toFixed(1)} dB`,
      'hot',
      'Transient contrast is low. The track may already be over-controlled.',
    )
  }

  if (crest > 16) {
    return evaluateSignal(
      'Punch',
      `${crest.toFixed(1)} dB`,
      'watch',
      'High crest factor. You may want more glue before final limiting.',
    )
  }

  return evaluateSignal(
    'Punch',
    `${crest.toFixed(1)} dB`,
    'good',
    'Transient profile looks usable for a final polish stage.',
  )
}

function buildStereoSignal(analysis: AudioAnalysis) {
  const correlation = analysis.stereoCorrelation ?? 0
  if (correlation < 0) {
    return evaluateSignal(
      'Stereo focus',
      formatCorrelation(analysis.stereoCorrelation),
      'hot',
      'Phase risk. Mono playback could collapse important material.',
    )
  }

  if (correlation > 0.98) {
    return evaluateSignal(
      'Stereo focus',
      formatCorrelation(analysis.stereoCorrelation),
      'watch',
      'Extremely centered. Width may feel constrained.',
    )
  }

  if (correlation < 0.15) {
    return evaluateSignal(
      'Stereo focus',
      formatCorrelation(analysis.stereoCorrelation),
      'watch',
      'Very wide. Double-check mono compatibility before printing.',
    )
  }

  return evaluateSignal(
    'Stereo focus',
    formatCorrelation(analysis.stereoCorrelation),
    'good',
    'Stereo image looks balanced enough for mastering decisions.',
  )
}

function buildLowEndSignal(analysis: AudioAnalysis) {
  const lowBand = analysis.bandDistribution.low
  if (lowBand > 55) {
    return evaluateSignal(
      'Low-end weight',
      `${lowBand.toFixed(0)}%`,
      'hot',
      'Bass is dominating the profile. Check translation on smaller systems.',
    )
  }

  if (lowBand < 18) {
    return evaluateSignal(
      'Low-end weight',
      `${lowBand.toFixed(0)}%`,
      'watch',
      'The bottom end may be underrepresented for a full-range master.',
    )
  }

  return evaluateSignal(
    'Low-end weight',
    `${lowBand.toFixed(0)}%`,
    'good',
    'Low-end balance is within a usable mastering window.',
  )
}

function buildBalanceSignal(analysis: AudioAnalysis) {
  const balanceOffset =
    analysis.channelBalance === null ? 0 : Math.abs(analysis.channelBalance - 50)

  if (balanceOffset > 10) {
    return evaluateSignal(
      'Channel balance',
      formatBalance(analysis.channelBalance),
      'hot',
      'Noticeable channel tilt. Correct image bias before final limiting.',
    )
  }

  if (balanceOffset > 4) {
    return evaluateSignal(
      'Channel balance',
      formatBalance(analysis.channelBalance),
      'watch',
      'Slight lateral lean. Worth checking with automation or bus processing.',
    )
  }

  return evaluateSignal(
    'Channel balance',
    formatBalance(analysis.channelBalance),
    'good',
    'Left-right energy reads centered enough for finishing work.',
  )
}