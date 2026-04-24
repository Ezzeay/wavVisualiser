import {
  Suspense,
  lazy,
  startTransition,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type Dispatch,
  type DragEvent,
  type RefObject,
  type SetStateAction,
} from 'react'
import type { IAudioMetadata } from 'music-metadata'
import {
  analyzeAudioFile,
  type AnalyzedAudioFile,
  type FrequencyBand,
} from './lib/audioAnalysis'
import { drawMonitorPanels, drawOverviewPanel } from './lib/canvasPanels'
import {
  capitalize,
  formatBalance,
  formatBitrate,
  formatBytes,
  formatChannels,
  formatCorrelation,
  formatDbfs,
  formatFrequency,
  formatMeterValue,
  formatPercent,
  formatSampleRate,
  formatSignedDb,
  formatTagTypes,
  formatTimestamp,
  normalizeMeterValue,
} from './lib/formatters'
import {
  buildMasteringReadinessScore,
  buildMasteringSignals,
  buildPreviewTwoStats,
  type MasteringSignal,
} from './lib/mastering'
import logoMark from './assets/logo.png'
import extraGraphic from './assets/extra.png'
import './App.css'

const OrbitSoundLab = lazy(() => import('./components/OrbitSoundLab'))

type MediaElementAudioGraph = {
  audioContext: AudioContext
  source: MediaElementAudioSourceNode
}

type AnalyzerAudioElement = HTMLAudioElement & {
  __waveAtlasAudioGraph__?: MediaElementAudioGraph
}

type TrackState = AnalyzedAudioFile & {
  objectUrl: string
}

type MeterTone = 'gold' | 'teal' | 'coral' | 'ice'

const ACCEPTED_AUDIO =
  '.mp3,.wav,audio/mpeg,audio/mp3,audio/wav,audio/x-wav,audio/wave'

const INSIGHT_DESCRIPTIONS: Record<FrequencyBand, string> = {
  low: 'Low-end energy dominates the profile, so kicks, bass, and sub pressure are leading the picture.',
  mid: 'The track leans into the intelligibility band, which usually reads as vocal or harmonic density.',
  high: 'Presence, air, and brightness are doing most of the work in the current tonal balance.',
}

const MARQUEE_PRIMARY = [
  'Wave Atlas',
  'Preview 2.0',
  'Dark signal design',
  'Orbital mech bay',
  'Stereo diagnostics',
  'Spectrogram history',
  'WAV / MP3 decode',
  'Mastering cues',
]

const MARQUEE_SECONDARY = [
  'Corrupted signal',
  'Underground monitor',
  'Offline waveform',
  'Realtime analyzer',
  'Vectorscope field',
  'Gunmetal UI',
  'Street-built layout',
  'Wave-driven visuals',
]

const STATUS_ITEMS = [
  'Monitor wall online',
  'Preview 2.0 ready',
  'Alien Gear active',
  'Drop a WAV or MP3 to begin',
]

function App() {
  const [track, setTrack] = useState<TrackState | null>(null)
  const [status, setStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>(
    'idle',
  )
  const [showBootScreen, setShowBootScreen] = useState(true)
  const [isBootScreenSettling, setIsBootScreenSettling] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [isDragging, setIsDragging] = useState(false)
  const [isPlaying, setIsPlaying] = useState(false)
  const [currentTime, setCurrentTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [isStageFullscreen, setIsStageFullscreen] = useState(false)
  const [isPreviewTwo, setIsPreviewTwo] = useState(false)

  const stageRef = useRef<HTMLElement | null>(null)
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const overviewCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const scopeCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const spectrumCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const spectrogramCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const vectorscopeCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const audioContextRef = useRef<AudioContext | null>(null)
  const analyserRef = useRef<AnalyserNode | null>(null)
  const timeDomainRef = useRef<Uint8Array<ArrayBuffer> | null>(null)
  const frequencyDomainRef = useRef<Uint8Array<ArrayBuffer> | null>(null)
  const animationFrameRef = useRef<number | null>(null)
  const activeUrlRef = useRef<string | null>(null)
  const loadTokenRef = useRef(0)
  const trackRef = useRef<TrackState | null>(null)
  const durationRef = useRef(0)
  const drawLivePanelsRef = useRef<() => void>(() => undefined)

  function releaseTrackUrl() {
    if (!activeUrlRef.current) {
      return
    }

    URL.revokeObjectURL(activeUrlRef.current)
    activeUrlRef.current = null
  }

  function drawOverview() {
    drawOverviewPanel({
      canvas: overviewCanvasRef.current,
      activeTrack: trackRef.current,
      audioElement: audioRef.current,
      duration: durationRef.current,
    })
  }

  function drawLivePanels() {
    drawMonitorPanels({
      drawOverview,
      activeTrack: trackRef.current,
      analyser: analyserRef.current,
      timeDomain: timeDomainRef.current,
      frequencyDomain: frequencyDomainRef.current,
      scopeCanvas: scopeCanvasRef.current,
      spectrumCanvas: spectrumCanvasRef.current,
      spectrogramCanvas: spectrogramCanvasRef.current,
      vectorscopeCanvas: vectorscopeCanvasRef.current,
    })
  }

  useEffect(() => {
    trackRef.current = track
    durationRef.current = duration
    drawLivePanelsRef.current = drawLivePanels
  }, [duration, track])

  useAnalyzerSetup({
    audioRef,
    audioContextRef,
    analyserRef,
    timeDomainRef,
    frequencyDomainRef,
    animationFrameRef,
    drawLivePanelsRef,
  })

  useAudioElementListeners({
    audioRef,
    audioContextRef,
    track,
    setIsPlaying,
    setCurrentTime,
    setDuration,
  })

  useStageSync({
    drawLivePanelsRef,
    stageRef,
    setIsStageFullscreen,
    track,
  })

  useEffect(() => {
    return () => {
      releaseTrackUrl()
    }
  }, [])

  useEffect(() => {
    const settleTimer = globalThis.setTimeout(() => {
      setIsBootScreenSettling(true)
    }, 1450)

    const hideTimer = globalThis.setTimeout(() => {
      setShowBootScreen(false)
    }, 1980)

    return () => {
      globalThis.clearTimeout(settleTimer)
      globalThis.clearTimeout(hideTimer)
    }
  }, [])

  const { handleFileSelection, handleDrop } = useTrackLoader({
    loadTokenRef,
    releaseTrackUrl,
    activeUrlRef,
    setStatus,
    setErrorMessage,
    setTrack,
    setCurrentTime,
    setDuration,
    setIsPlaying,
    setIsDragging,
  })

  const { togglePlayback, handleSeek, toggleStageFullscreen } = usePlaybackControls({
    audioRef,
    audioContextRef,
    stageRef,
    setStatus,
    setErrorMessage,
    setCurrentTime,
  })

  function togglePreviewTwo() {
    setIsPreviewTwo((currentValue) => !currentValue)
  }

  const metadata = track?.metadata
  const common = metadata?.common
  const format = metadata?.format
  const analysis = track?.analysis
  const loudness = analysis?.loudness
  const masteringSignals = buildMasteringSignals(analysis)
  const sampleDuration = duration || analysis?.duration || 0
  const bandEntries = analysis
    ? [
        { key: 'low', label: 'Low', value: analysis.bandDistribution.low },
        { key: 'mid', label: 'Mid', value: analysis.bandDistribution.mid },
        { key: 'high', label: 'High', value: analysis.bandDistribution.high },
      ]
    : []

  return (
    <>
      {showBootScreen ? <BootScreen isSettling={isBootScreenSettling} /> : null}
      <AppLayout
        appBooting={showBootScreen}
        stageRef={stageRef}
        audioRef={audioRef}
        overviewCanvasRef={overviewCanvasRef}
        scopeCanvasRef={scopeCanvasRef}
        spectrumCanvasRef={spectrumCanvasRef}
        spectrogramCanvasRef={spectrogramCanvasRef}
        vectorscopeCanvasRef={vectorscopeCanvasRef}
        track={track}
        metadata={metadata}
        common={common}
        format={format}
        analysis={analysis}
        loudness={loudness}
        status={status}
        errorMessage={errorMessage}
        isDragging={isDragging}
        setIsDragging={setIsDragging}
        isPlaying={isPlaying}
        currentTime={currentTime}
        sampleDuration={sampleDuration}
        isStageFullscreen={isStageFullscreen}
        isPreviewTwo={isPreviewTwo}
        masteringSignals={masteringSignals}
        bandEntries={bandEntries}
        handleDrop={handleDrop}
        handleFileSelection={handleFileSelection}
        toggleStageFullscreen={toggleStageFullscreen}
        togglePreviewTwo={togglePreviewTwo}
        togglePlayback={togglePlayback}
        handleSeek={handleSeek}
      />
    </>
  )
}

type BootScreenProps = {
  isSettling: boolean
}

function BootScreen({ isSettling }: Readonly<BootScreenProps>) {
  return (
    <div
      className={['boot-screen', isSettling ? 'is-settling' : '']
        .filter(Boolean)
        .join(' ')}
      aria-label="Wave Atlas loading screen"
    >
      <div className="boot-screen__grid" aria-hidden="true" />
      <div className="boot-screen__glow boot-screen__glow--left" aria-hidden="true" />
      <div className="boot-screen__glow boot-screen__glow--right" aria-hidden="true" />
      <div className="boot-screen__core surface">
        <div className="boot-screen__visuals" aria-hidden="true">
          <div className="boot-logo">
            <div className="logo-lockup logo-lockup--boot">
              <span className="logo-lockup__halo" />
              <span className="logo-lockup__tape logo-lockup__tape--top">Underground monitor unit</span>
              <img className="logo-lockup__image" src={logoMark} alt="" />
              <span className="logo-lockup__tape logo-lockup__tape--bottom">Wave Atlas signal crew</span>
            </div>
            <div className="boot-logo__wave">
              <span />
              <span />
              <span />
              <span />
              <span />
              <span />
              <span />
              <span />
              <span />
            </div>
          </div>

          <div className="boot-extra-card">
            <span className="boot-extra-card__stamp">Signal creature archive</span>
            <img className="boot-extra-card__image" src={extraGraphic} alt="" />
            <span className="boot-extra-card__caption">Street folklore plate / nocturnal mascot</span>
          </div>
        </div>
        <p className="boot-screen__eyebrow">New WAV Visualiser</p>
        <h1>Wave Atlas</h1>
        <p className="boot-screen__text">
          Booting the monitor wall, decoding the signal path, and shaping the
          wavefield for a cinematic preview.
        </p>
        <div className="boot-screen__status" aria-hidden="true">
          <span className="boot-screen__status-dot" />
          <span>Loading waveform engine</span>
        </div>
      </div>
    </div>
  )
}

type AppLayoutProps = {
  appBooting: boolean
  stageRef: RefObject<HTMLElement | null>
  audioRef: RefObject<HTMLAudioElement | null>
  overviewCanvasRef: RefObject<HTMLCanvasElement | null>
  scopeCanvasRef: RefObject<HTMLCanvasElement | null>
  spectrumCanvasRef: RefObject<HTMLCanvasElement | null>
  spectrogramCanvasRef: RefObject<HTMLCanvasElement | null>
  vectorscopeCanvasRef: RefObject<HTMLCanvasElement | null>
  track: TrackState | null
  metadata: IAudioMetadata | undefined
  common: IAudioMetadata['common'] | undefined
  format: IAudioMetadata['format'] | undefined
  analysis: TrackState['analysis'] | null | undefined
  loudness: TrackState['analysis']['loudness'] | undefined
  status: 'idle' | 'loading' | 'ready' | 'error'
  errorMessage: string | null
  isDragging: boolean
  setIsDragging: Dispatch<SetStateAction<boolean>>
  isPlaying: boolean
  currentTime: number
  sampleDuration: number
  isStageFullscreen: boolean
  isPreviewTwo: boolean
  masteringSignals: MasteringSignal[]
  bandEntries: Array<{ key: string; label: string; value: number }>
  handleDrop: (event: DragEvent<HTMLLabelElement>) => void
  handleFileSelection: (event: ChangeEvent<HTMLInputElement>) => void
  toggleStageFullscreen: () => void | Promise<void>
  togglePreviewTwo: () => void
  togglePlayback: () => void
  handleSeek: (event: ChangeEvent<HTMLInputElement>) => void
}

function AppLayout({
  appBooting,
  stageRef,
  audioRef,
  overviewCanvasRef,
  scopeCanvasRef,
  spectrumCanvasRef,
  spectrogramCanvasRef,
  vectorscopeCanvasRef,
  track,
  metadata,
  common,
  format,
  analysis,
  loudness,
  status,
  errorMessage,
  isDragging,
  setIsDragging,
  isPlaying,
  currentTime,
  sampleDuration,
  isStageFullscreen,
  isPreviewTwo,
  masteringSignals,
  bandEntries,
  handleDrop,
  handleFileSelection,
  toggleStageFullscreen,
  togglePreviewTwo,
  togglePlayback,
  handleSeek,
}: Readonly<AppLayoutProps>) {
  return (
    <main className={['app-shell', appBooting ? 'is-booting' : ''].filter(Boolean).join(' ')}>
      <div className="ambient ambient-left" aria-hidden="true" />
      <div className="ambient ambient-right" aria-hidden="true" />

      <section className="top-shell surface" aria-label="Editorial overview rail">
        <div className="marquee-stack">
          <MarqueeBand items={MARQUEE_PRIMARY} />
          <MarqueeBand items={MARQUEE_SECONDARY} reverse />
        </div>
        <div className="status-row" aria-label="Current platform status">
          {STATUS_ITEMS.map((item, index) => (
            <span className="status-row__group" key={item}>
              <span className="status-row__item">
                {item}
              </span>
              {index < STATUS_ITEMS.length - 1 ? (
                <span className="status-row__divider" aria-hidden="true">
                  /
                </span>
              ) : null}
            </span>
          ))}
        </div>
      </section>

      <section className="hero surface hero-dense">
        <div className="hero-copy">
          <p className="eyebrow">Wave Atlas</p>
          <h1>Quad-monitor the whole song, not just one line.</h1>
          <p className="hero-text">
            The monitor wall now exposes waveform, oscilloscope, spectrum,
            spectrogram, vectorscope, loudness, peak history, and stereo balance in
            one recent, denser layout with a fullscreen preview mode.
          </p>
          <ul className="hero-badges" aria-label="Core capabilities">
            <li>Quad monitor wall</li>
            <li>Fullscreen stage</li>
            <li>Vectorscope + stereo tools</li>
            <li>Spectrogram history</li>
            <li>Loudness rack</li>
          </ul>
          <div className="hero-crest surface" aria-label="Wave Atlas street crest">
            <div className="logo-lockup logo-lockup--hero" aria-hidden="true">
              <span className="logo-lockup__halo" />
              <img className="logo-lockup__image" src={logoMark} alt="" />
            </div>
            <div className="hero-crest__copy">
              <span>Underground seal</span>
              <strong>Basement-rig signal lab with a bootleg flyer attitude.</strong>
              <p>
                Your uploaded logo now leads the identity and the shell wraps it
                with a sharper sticker, tape, and back-alley monitor-room look.
              </p>
            </div>
          </div>
        </div>

        <label
          className={[
            'upload-panel',
            isDragging ? 'is-dragging' : '',
            status === 'loading' ? 'is-busy' : '',
          ]
            .filter(Boolean)
            .join(' ')}
          onDragEnter={() => setIsDragging(true)}
          onDragLeave={() => setIsDragging(false)}
          onDragOver={(event) => event.preventDefault()}
          onDrop={handleDrop}
        >
          <input type="file" accept={ACCEPTED_AUDIO} onChange={handleFileSelection} />
          <div className="upload-panel__header">
            <div>
              <div className="upload-mark">WAV / MP3 intake</div>
              <p className="upload-kicker">Featured analyzer drop</p>
            </div>
            <span className="upload-pill">
              {status === 'loading' ? 'Processing' : 'Ready for source'}
            </span>
          </div>
          <div className="upload-panel__body">
            <div className="upload-panel__lead">
              <h2>{status === 'loading' ? 'Analyzing file…' : 'Drop audio here or browse'}</h2>
              <p>
                Import a reference, stem, or full mix. The app decodes the PCM,
                renders an offline analysis board, and keeps live playback meters on
                top of it.
              </p>
            </div>
            <div className="upload-panel__stats" aria-label="Input feature summary">
              <div className="upload-stat">
                <span>Mode</span>
                <strong>Offline decode</strong>
              </div>
              <div className="upload-stat">
                <span>Output</span>
                <strong>Waveform + metrics</strong>
              </div>
              <div className="upload-stat">
                <span>Stage</span>
                <strong>Preview 2.0 ready</strong>
              </div>
              <div className="upload-stat">
                <span>Best use</span>
                <strong>Large display</strong>
              </div>
            </div>
          </div>
          <div className="upload-actions">
            <span className="upload-button">Choose file</span>
            <span className="ghost-note">Best on a large display or fullscreen stage</span>
          </div>
        </label>
      </section>

      {errorMessage ? <p className="status-banner error">{errorMessage}</p> : null}
      {status === 'loading' ? (
        <p className="status-banner">
          Building waveform, spectrogram, stereo map, and loudness modules…
        </p>
      ) : null}

      <MonitorStageSection
        stageRef={stageRef}
        track={track}
        metadata={metadata}
        common={common}
        format={format}
        analysis={analysis}
        loudness={loudness}
        currentTime={currentTime}
        sampleDuration={sampleDuration}
        isStageFullscreen={isStageFullscreen}
        isPreviewTwo={isPreviewTwo}
        isPlaying={isPlaying}
        masteringSignals={masteringSignals}
        bandEntries={bandEntries}
        overviewCanvasRef={overviewCanvasRef}
        scopeCanvasRef={scopeCanvasRef}
        spectrumCanvasRef={spectrumCanvasRef}
        spectrogramCanvasRef={spectrogramCanvasRef}
        vectorscopeCanvasRef={vectorscopeCanvasRef}
        toggleStageFullscreen={toggleStageFullscreen}
        togglePreviewTwo={togglePreviewTwo}
        togglePlayback={togglePlayback}
        handleSeek={handleSeek}
      />

      <audio ref={audioRef} src={track?.objectUrl} preload="metadata">
        <track kind="captions" label="Audio captions unavailable" />
      </audio>

      {isPreviewTwo ? null : (
        <InspectorSection
          track={track}
          metadata={metadata}
          common={common}
          format={format}
          analysis={analysis}
          loudness={loudness}
          sampleDuration={sampleDuration}
          bandEntries={bandEntries}
        />
      )}
    </main>
  )
}

type MarqueeBandProps = {
  items: string[]
  reverse?: boolean
}

function MarqueeBand({ items, reverse = false }: Readonly<MarqueeBandProps>) {
  const repeated = [...items, ...items]

  return (
    <div className={['marquee-band', reverse ? 'is-reverse' : ''].filter(Boolean).join(' ')}>
      <div className="marquee-band__track">
        {repeated.map((item, index) => (
          <span className="marquee-band__item" key={`${item}-${index}`}>
            {item}
          </span>
        ))}
      </div>
    </div>
  )
}

type MonitorStageSectionProps = {
  stageRef: RefObject<HTMLElement | null>
  track: TrackState | null
  metadata: IAudioMetadata | undefined
  common: IAudioMetadata['common'] | undefined
  format: IAudioMetadata['format'] | undefined
  analysis: TrackState['analysis'] | null | undefined
  loudness: TrackState['analysis']['loudness'] | undefined
  currentTime: number
  sampleDuration: number
  isStageFullscreen: boolean
  isPreviewTwo: boolean
  isPlaying: boolean
  masteringSignals: MasteringSignal[]
  bandEntries: Array<{ key: string; label: string; value: number }>
  overviewCanvasRef: RefObject<HTMLCanvasElement | null>
  scopeCanvasRef: RefObject<HTMLCanvasElement | null>
  spectrumCanvasRef: RefObject<HTMLCanvasElement | null>
  spectrogramCanvasRef: RefObject<HTMLCanvasElement | null>
  vectorscopeCanvasRef: RefObject<HTMLCanvasElement | null>
  toggleStageFullscreen: () => void | Promise<void>
  togglePreviewTwo: () => void
  togglePlayback: () => void
  handleSeek: (event: ChangeEvent<HTMLInputElement>) => void
}

type WaveformOverviewTileProps = {
  track: TrackState | null
  format: IAudioMetadata['format'] | undefined
  analysis: TrackState['analysis'] | null | undefined
  currentTime: number
  sampleDuration: number
  overviewCanvasRef: RefObject<HTMLCanvasElement | null>
  handleSeek: (event: ChangeEvent<HTMLInputElement>) => void
}

function WaveformOverviewTile({
  track,
  format,
  analysis,
  currentTime,
  sampleDuration,
  overviewCanvasRef,
  handleSeek,
}: Readonly<WaveformOverviewTileProps>) {
  const waveformDescriptor = analysis
    ? `${capitalize(analysis.dominantBand)}-leaning signal portrait with offline waveform contour and mastering-facing context.`
    : 'Drop a WAV or MP3 to turn this lane into a compact signal brief with waveform shape, playback position, and tonal cues.'

  return (
    <article className="stage-tile stage-overview">
      <div className="canvas-heading">
        <div>
          <p className="panel-label">Waveform</p>
          <h3>Timeline preview</h3>
        </div>
        <span className="panel-note">Peak history overlay + live playhead</span>
      </div>

      <div className="stage-overview__body">
        <div className="stage-overview__main">
          <div className="timeline-block stage-timeline">
            <div className="timeline-meta">
              <span>{formatTimestamp(currentTime)}</span>
              <span>{formatTimestamp(sampleDuration)}</span>
            </div>
            <input
              className="timeline-slider"
              type="range"
              min="0"
              max={sampleDuration || 0}
              step="0.01"
              value={Math.min(currentTime, sampleDuration || 0)}
              onChange={handleSeek}
              disabled={!track}
            />
          </div>

          <canvas ref={overviewCanvasRef} className="overview-canvas" />
        </div>

        <aside className="waveform-brief" aria-label="Waveform signal brief">
          <div className="waveform-brief__media">
            <span className="waveform-brief__stamp">Signal brief / waveform lane</span>
            <img className="waveform-brief__image" src={extraGraphic} alt="" />
          </div>

          <div className="waveform-brief__copy">
            <p className="waveform-brief__eyebrow">What this lane shows</p>
            <p className="waveform-brief__description">{waveformDescriptor}</p>
          </div>

          <div className="waveform-brief__facts">
            <div>
              <span>Source</span>
              <strong>{track?.fileName ?? 'Awaiting upload'}</strong>
            </div>
            <div>
              <span>Sample rate</span>
              <strong>{format?.sampleRate ? `${format.sampleRate} Hz` : 'Unavailable'}</strong>
            </div>
            <div>
              <span>Peak</span>
              <strong>{analysis ? formatDbfs(analysis.peak) : '--'}</strong>
            </div>
            <div>
              <span>Dominant band</span>
              <strong>{analysis ? capitalize(analysis.dominantBand) : '--'}</strong>
            </div>
          </div>
        </aside>
      </div>
    </article>
  )
}

function MonitorStageSection({
  stageRef,
  track,
  metadata,
  common,
  format,
  analysis,
  loudness,
  currentTime,
  sampleDuration,
  isStageFullscreen,
  isPreviewTwo,
  isPlaying,
  masteringSignals,
  bandEntries,
  overviewCanvasRef,
  scopeCanvasRef,
  spectrumCanvasRef,
  spectrogramCanvasRef,
  vectorscopeCanvasRef,
  toggleStageFullscreen,
  togglePreviewTwo,
  togglePlayback,
  handleSeek,
}: Readonly<MonitorStageSectionProps>) {
  return (
    <section
      ref={stageRef}
      className={[
        'monitor-stage',
        'surface',
        isStageFullscreen ? 'is-fullscreen' : '',
        isPreviewTwo ? 'is-preview-two' : '',
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <div className="stage-header">
        <div className="stage-title-block">
          <p className="panel-label">{isPreviewTwo ? 'Preview 2.0' : 'Monitor wall'}</p>
          <h2>{common?.title ?? track?.fileName ?? 'Quad monitoring preview'}</h2>
          <p className="panel-caption wide">
            {isPreviewTwo
              ? 'A panoramic mastering deck that keeps waveform, stereo, loudness, metadata, and translation cues in one high-clarity surface.'
              : 'Inspired by modern metering suites: a clean quad stage, denser tool rack, and a fullscreen presentation mode for a second monitor feel.'}
          </p>
        </div>

        <div className="stage-actions">
          <button
            className={['preview-two-button', isPreviewTwo ? 'is-active' : '']
              .filter(Boolean)
              .join(' ')}
            onClick={togglePreviewTwo}
          >
            <span>Preview Our 3D Mode</span>
            <strong>{isPreviewTwo ? 'Active' : 'Panoramic mode'}</strong>
          </button>
          <button className="ghost-button" onClick={toggleStageFullscreen}>
            {isStageFullscreen ? 'Exit fullscreen' : 'Fullscreen preview'}
          </button>
          <button className="play-toggle" onClick={togglePlayback} disabled={!track}>
            {isPlaying ? 'Pause' : 'Play'}
          </button>
        </div>
      </div>

      {isPreviewTwo ? (
        <PreviewTwoRail
          track={track}
          analysis={analysis}
          loudness={loudness}
          format={format}
          masteringSignals={masteringSignals}
        />
      ) : null}

      {isPreviewTwo ? (
        <Suspense fallback={<OrbitLabFallback />}>
          <OrbitSoundLab analysis={analysis} className="preview-two-orbit" />
        </Suspense>
      ) : null}

      <div className="stage-layout">
        <div className="stage-grid">
          <WaveformOverviewTile
            track={track}
            format={format}
            analysis={analysis}
            currentTime={currentTime}
            sampleDuration={sampleDuration}
            overviewCanvasRef={overviewCanvasRef}
            handleSeek={handleSeek}
          />

          <div className="stage-mini-grid">
            <article className="stage-tile stage-mini">
              <div className="canvas-heading compact-heading">
                <div>
                  <p className="panel-label">Spectrum</p>
                  <h3>Live analyzer</h3>
                </div>
                <span className="panel-note">Low-end weighted log bars</span>
              </div>
              <canvas ref={spectrumCanvasRef} className="visual-canvas" />
            </article>

            <article className="stage-tile stage-mini">
              <div className="canvas-heading compact-heading">
                <div>
                  <p className="panel-label">Spectrogram</p>
                  <h3>Frequency history</h3>
                </div>
                <span className="panel-note">Offline spectral print</span>
              </div>
              <canvas ref={spectrogramCanvasRef} className="visual-canvas" />
            </article>

            <article className="stage-tile stage-mini">
              <div className="canvas-heading compact-heading">
                <div>
                  <p className="panel-label">Stereo</p>
                  <h3>Vectorscope</h3>
                </div>
                <span className="panel-note">Field shape + correlation context</span>
              </div>
              <canvas ref={vectorscopeCanvasRef} className="visual-canvas" />
            </article>

            <article className="stage-tile stage-mini">
              <div className="canvas-heading compact-heading">
                <div>
                  <p className="panel-label">Time domain</p>
                  <h3>Oscilloscope</h3>
                </div>
                <span className="panel-note">Immediate waveform trace</span>
              </div>
              <canvas ref={scopeCanvasRef} className="visual-canvas" />
            </article>
          </div>
        </div>

        <aside className="tool-rack">
          <section className="rack-card">
            <div className="canvas-heading compact-gap">
              <div>
                <p className="panel-label">Loudness</p>
                <h3>Meter stack</h3>
              </div>
              <span className="panel-note">Integrated + short-term style reads</span>
            </div>

            <div className="meter-stack">
              <MeterBar label="Integrated" value={loudness?.integratedDb} tone="gold" />
              <MeterBar label="Short-term" value={loudness?.shortTermDb} tone="teal" />
              <MeterBar label="Momentary" value={loudness?.momentaryDb} tone="coral" />
              <MeterBar
                label="Dynamic range"
                value={loudness?.dynamicRangeDb}
                tone="ice"
                mode="range"
              />
            </div>
          </section>

          <section className="rack-card">
            <div className="canvas-heading compact-gap">
              <div>
                <p className="panel-label">Stereo tools</p>
                <h3>Field diagnostics</h3>
              </div>
              <span className="panel-note">Balance, spread, and mid-side loudness</span>
            </div>

            <div className="mini-metric-grid">
              <MetricCard label="Correlation" value={formatCorrelation(analysis?.stereoCorrelation)} />
              <MetricCard label="Spread" value={formatPercent(analysis?.stereoSpread)} />
              <MetricCard label="L/R balance" value={formatBalance(analysis?.channelBalance)} />
              <MetricCard label="Mid level" value={formatSignedDb(loudness?.midDb)} />
              <MetricCard label="Side level" value={formatSignedDb(loudness?.sideDb)} />
              <MetricCard label="Dominant band" value={analysis ? capitalize(analysis.dominantBand) : '--'} />
            </div>
          </section>

          <section className="rack-card">
            <div className="canvas-heading compact-gap">
              <div>
                <p className="panel-label">Mastering view</p>
                <h3>Action board</h3>
              </div>
              <span className="panel-note">Quick calls for loudness, width, and balance</span>
            </div>

            <div className="mastering-list">
              {masteringSignals.map((signal) => (
                <div className={`mastering-item mastering-${signal.status}`} key={signal.label}>
                  <div className="mastering-head">
                    <span>{signal.label}</span>
                    <strong>{signal.value}</strong>
                  </div>
                  <p>{signal.note}</p>
                </div>
              ))}
            </div>
          </section>

          <section className="rack-card">
            <div className="canvas-heading compact-gap">
              <div>
                <p className="panel-label">Peak history</p>
                <h3>Envelope strip</h3>
              </div>
              <span className="panel-note">Macro dynamics over the full song</span>
            </div>

            <div className="peak-strip" role="img" aria-label="Peak history strip">
              {analysis?.peakEnvelope?.length ? (
                analysis.peakEnvelope.map((value, index) => (
                  <span
                    key={`${index}-${value}`}
                    className="peak-column"
                    style={{ height: `${Math.max(10, value * 100)}%` }}
                  />
                ))
              ) : (
                <p className="empty-copy">No envelope yet.</p>
              )}
            </div>
          </section>

        </aside>
      </div>

      <div className="stage-footer-grid">
        <section className="rack-card rack-card-compact">
          <div className="canvas-heading compact-gap">
            <div>
              <p className="panel-label">Peak history</p>
              <h3>Envelope strip</h3>
            </div>
            <span className="panel-note">Macro dynamics over the full song</span>
          </div>

          <div className="peak-strip" role="img" aria-label="Peak history strip">
            {analysis?.peakEnvelope?.length ? (
              analysis.peakEnvelope.map((value, index) => (
                <span
                  key={`${index}-${value}`}
                  className="peak-column"
                  style={{ height: `${Math.max(10, value * 100)}%` }}
                />
              ))
            ) : (
              <p className="empty-copy">No envelope yet.</p>
            )}
          </div>
        </section>

        <section className="rack-card rack-card-compact">
          <div className="canvas-heading compact-gap">
            <div>
              <p className="panel-label">Transport</p>
              <h3>Source snapshot</h3>
            </div>
            <span className="panel-note">Fast access to file and playback context</span>
          </div>

          <div className="source-summary source-summary-grid">
            <div>
              <span>File</span>
              <strong>{track?.fileName ?? 'No source loaded yet'}</strong>
            </div>
            <div>
              <span>Container</span>
              <strong>{format?.container ?? 'Unavailable'}</strong>
            </div>
            <div>
              <span>Codec</span>
              <strong>{format?.codec ?? 'Unavailable'}</strong>
            </div>
            <div>
              <span>Size</span>
              <strong>{track ? formatBytes(track.fileSize) : '--'}</strong>
            </div>
          </div>
        </section>
      </div>

      {isPreviewTwo ? (
        <div className="preview-two-details">
          <DetailsPanel
            track={track}
            metadata={metadata}
            common={common}
            format={format}
            analysis={analysis}
            sampleDuration={sampleDuration}
          />
          <AnalyticsPanel
            analysis={analysis}
            loudness={loudness}
            bandEntries={bandEntries}
          />
        </div>
      ) : null}
    </section>
  )
}

type PreviewTwoRailProps = {
  track: TrackState | null
  analysis: TrackState['analysis'] | null | undefined
  loudness: TrackState['analysis']['loudness'] | undefined
  format: IAudioMetadata['format'] | undefined
  masteringSignals: MasteringSignal[]
}

function PreviewTwoRail({
  track,
  analysis,
  loudness,
  format,
  masteringSignals,
}: Readonly<PreviewTwoRailProps>) {
  const score = buildMasteringReadinessScore(masteringSignals)
  const stats = buildPreviewTwoStats(analysis, loudness, format)

  return (
    <div className="preview-two-rail">
      <section className="preview-two-score">
        <p className="panel-label">Panoramic grading</p>
        <div className="preview-two-score-head">
          <div>
            <h3>{track?.fileName ?? 'Preview 2.0 deck'}</h3>
            <p>
              One command surface for loudness, width, density, codec context, and
              tonal translation before you print a master.
            </p>
          </div>
          <strong>{score}</strong>
        </div>
      </section>

      <div className="preview-two-chip-grid">
        {stats.map((stat) => (
          <article className="preview-two-chip" key={stat.label}>
            <span>{stat.label}</span>
            <strong>{stat.value}</strong>
            <p>{stat.note}</p>
          </article>
        ))}
      </div>
    </div>
  )
}

type InspectorSectionProps = {
  track: TrackState | null
  metadata: IAudioMetadata | undefined
  common: IAudioMetadata['common'] | undefined
  format: IAudioMetadata['format'] | undefined
  analysis: TrackState['analysis'] | null | undefined
  loudness: TrackState['analysis']['loudness'] | undefined
  sampleDuration: number
  bandEntries: Array<{ key: string; label: string; value: number }>
}

function InspectorSection({
  track,
  metadata,
  common,
  format,
  analysis,
  loudness,
  sampleDuration,
  bandEntries,
}: Readonly<InspectorSectionProps>) {
  return (
    <section className="inspector-grid">
      <DetailsPanel
        track={track}
        metadata={metadata}
        common={common}
        format={format}
        analysis={analysis}
        sampleDuration={sampleDuration}
      />
      <AnalyticsPanel
        analysis={analysis}
        loudness={loudness}
        bandEntries={bandEntries}
      />
    </section>
  )
}

type DetailsPanelProps = {
  track: TrackState | null
  metadata: IAudioMetadata | undefined
  common: IAudioMetadata['common'] | undefined
  format: IAudioMetadata['format'] | undefined
  analysis: TrackState['analysis'] | null | undefined
  sampleDuration: number
}

function DetailsPanel({
  track,
  metadata,
  common,
  format,
  analysis,
  sampleDuration,
}: Readonly<DetailsPanelProps>) {
  return (
    <aside className="surface details-panel">
      <div className="panel-heading compact">
        <div>
          <p className="panel-label">Inspector</p>
          <h2>{common?.title ?? track?.fileName ?? 'Track metadata'}</h2>
        </div>
        <p className="panel-caption">Everything the file says about itself.</p>
      </div>

      <section className="panel-section">
        <div className="panel-section__head">
          <span>Source facts</span>
          <strong>Container and decode profile</strong>
        </div>
        <div className="detail-grid detail-grid-metadata">
          <MetricCard label="Duration" value={formatTimestamp(sampleDuration)} />
          <MetricCard
            label="Sample rate"
            value={formatSampleRate(format?.sampleRate ?? analysis?.sampleRate)}
          />
          <MetricCard label="Bit rate" value={formatBitrate(format?.bitrate)} />
          <MetricCard
            label="Channels"
            value={formatChannels(format?.numberOfChannels ?? analysis?.channels)}
          />
          <MetricCard label="Codec" value={format?.codec ?? 'Unavailable'} />
          <MetricCard label="Lossless" value={format?.lossless ? 'Yes' : 'No'} />
        </div>
      </section>

      <section className="panel-section">
        <div className="panel-section__head">
          <span>Embedded tags</span>
          <strong>Artist, album, and release context</strong>
        </div>
        <div className="tag-stack tag-stack-grid">
          <TagRow label="Artist" value={common?.artist} />
          <TagRow label="Album" value={common?.album} />
          <TagRow label="Year" value={common?.year?.toString()} />
          <TagRow label="Genre" value={common?.genre?.join(', ')} />
          <TagRow label="Tag types" value={formatTagTypes(metadata)} />
        </div>
      </section>

      <section className="panel-section panel-section-highlight">
        <div className="panel-section__head">
          <span>Dominant balance</span>
          <strong>{analysis ? capitalize(analysis.dominantBand) : 'Waiting for audio'}</strong>
        </div>
        <div className="dominant-band">
          <p className="panel-label">Dominant balance</p>
          <strong>{analysis ? capitalize(analysis.dominantBand) : 'Waiting for audio'}</strong>
          <p>
            {analysis
              ? INSIGHT_DESCRIPTIONS[analysis.dominantBand]
              : 'Load a file to resolve tonal balance.'}
          </p>
        </div>
      </section>
    </aside>
  )
}

type AnalyticsPanelProps = {
  analysis: TrackState['analysis'] | null | undefined
  loudness: TrackState['analysis']['loudness'] | undefined
  bandEntries: Array<{ key: string; label: string; value: number }>
}

function AnalyticsPanel({
  analysis,
  loudness,
  bandEntries,
}: Readonly<AnalyticsPanelProps>) {
  return (
    <section className="surface analytics-panel">
      <div className="panel-heading compact">
        <div>
          <p className="panel-label">Signal metrics</p>
          <h2>Dynamics and tone profile</h2>
        </div>
        <p className="panel-caption wide">
          Offline metrics for mix translation, balance checks, and mastering context.
        </p>
      </div>

      <div className="analytics-layout">
        <section className="panel-section analytics-section-main">
          <div className="panel-section__head">
            <span>Measurement board</span>
            <strong>Core dynamic and spectral reads</strong>
          </div>
          <div className="detail-grid large analytics-metric-grid">
            <MetricCard label="Peak" value={analysis ? formatDbfs(analysis.peak) : '--'} />
            <MetricCard label="RMS" value={analysis ? formatDbfs(analysis.rms) : '--'} />
            <MetricCard
              label="Crest factor"
              value={analysis ? `${analysis.crestFactorDb.toFixed(1)} dB` : '--'}
            />
            <MetricCard
              label="Zero crossings"
              value={analysis ? `${analysis.zeroCrossingsPerSecond.toFixed(0)} /s` : '--'}
            />
            <MetricCard
              label="Spectral centroid"
              value={analysis ? formatFrequency(analysis.spectralCentroid) : '--'}
            />
            <MetricCard
              label="Rolloff (85%)"
              value={analysis ? formatFrequency(analysis.spectralRolloff) : '--'}
            />
            <MetricCard label="Left level" value={formatSignedDb(loudness?.leftDb)} />
            <MetricCard label="Right level" value={formatSignedDb(loudness?.rightDb)} />
          </div>
        </section>

        <section className="panel-section panel-section-highlight analytics-section-side">
          <div className="band-copy">
            <p className="panel-label">Energy distribution</p>
            <h3>Low / mid / high split</h3>
            <p>
              A compact tonal portrait sampled across the decoded track so the
              read stays stable before playback even starts.
            </p>
          </div>

          <div className="band-chart" role="img" aria-label="Frequency band distribution chart">
            {bandEntries.length > 0 ? (
              bandEntries.map(({ key, label, value }) => (
                <div className="band-row" key={key}>
                  <div className="band-label-row">
                    <span>{label}</span>
                    <span>{value.toFixed(0)}%</span>
                  </div>
                  <div className="band-track">
                    <div className={`band-fill band-${key}`} style={{ width: `${value}%` }} />
                  </div>
                </div>
              ))
            ) : (
              <p className="empty-copy">No energy map yet.</p>
            )}
          </div>
        </section>
      </div>
    </section>
  )
}

function OrbitLabFallback() {
  return (
    <section className="orbit-lab orbit-lab-loading">
      <div className="orbit-lab-copy">
        <div>
          <p className="panel-label">Orbital mech bay</p>
          <h3>Loading orbit scene</h3>
        </div>
        <p>
          Spinning up the controllable sound chassis for Preview 2.0.
        </p>
      </div>
      <div className="orbit-lab-canvas orbit-lab-canvas-loading" aria-hidden="true" />
    </section>
  )
}

type MetricCardProps = {
  label: string
  value: string
}

function MetricCard({ label, value }: Readonly<MetricCardProps>) {
  return (
    <div className="metric-card">
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  )
}

type TagRowProps = {
  label: string
  value: string | undefined
}

function TagRow({ label, value }: Readonly<TagRowProps>) {
  return (
    <div className="tag-row">
      <span>{label}</span>
      <strong>{value && value.trim().length > 0 ? value : 'Unavailable'}</strong>
    </div>
  )
}

type MeterBarProps = {
  label: string
  value: number | null | undefined
  tone: MeterTone
  mode?: 'db' | 'range'
}

function MeterBar({ label, value, tone, mode = 'db' }: Readonly<MeterBarProps>) {
  const normalized = normalizeMeterValue(value, mode)
  return (
    <div className="meter-row">
      <div className="meter-copy">
        <span>{label}</span>
        <strong>{formatMeterValue(value, mode)}</strong>
      </div>
      <div className="meter-track">
        <div className={`meter-fill meter-${tone}`} style={{ width: `${normalized}%` }} />
      </div>
    </div>
  )
}

type AnalyzerSetupArgs = {
  audioRef: RefObject<HTMLAudioElement | null>
  audioContextRef: RefObject<AudioContext | null>
  analyserRef: RefObject<AnalyserNode | null>
  timeDomainRef: RefObject<Uint8Array<ArrayBuffer> | null>
  frequencyDomainRef: RefObject<Uint8Array<ArrayBuffer> | null>
  animationFrameRef: RefObject<number | null>
  drawLivePanelsRef: RefObject<() => void>
}

function useAnalyzerSetup({
  audioRef,
  audioContextRef,
  analyserRef,
  timeDomainRef,
  frequencyDomainRef,
  animationFrameRef,
  drawLivePanelsRef,
}: AnalyzerSetupArgs) {
  useEffect(() => {
    const audioElement = audioRef.current as AnalyzerAudioElement | null
    if (!audioElement || audioContextRef.current) {
      return
    }

    let graph = audioElement.__waveAtlasAudioGraph__
    if (!graph) {
      const audioContext = new AudioContext()
      graph = {
        audioContext,
        source: audioContext.createMediaElementSource(audioElement),
      }
      audioElement.__waveAtlasAudioGraph__ = graph
    }

    const { audioContext, source } = graph
    const analyser = audioContext.createAnalyser()
    analyser.fftSize = 2048
    analyser.minDecibels = -96
    analyser.maxDecibels = -12
    analyser.smoothingTimeConstant = 0.84

    source.connect(analyser)
    analyser.connect(audioContext.destination)

    audioContextRef.current = audioContext
    analyserRef.current = analyser
    timeDomainRef.current = new Uint8Array(analyser.fftSize)
    frequencyDomainRef.current = new Uint8Array(analyser.frequencyBinCount)

    const animate = () => {
      drawLivePanelsRef.current?.()
      animationFrameRef.current = requestAnimationFrame(animate)
    }

    animate()

    return () => {
      if (animationFrameRef.current !== null) {
        cancelAnimationFrame(animationFrameRef.current)
      }
      analyser.disconnect()
      source.disconnect()
      audioContextRef.current = null
      analyserRef.current = null
      timeDomainRef.current = null
      frequencyDomainRef.current = null
    }
  }, [
    analyserRef,
    animationFrameRef,
    audioContextRef,
    audioRef,
    drawLivePanelsRef,
    frequencyDomainRef,
    timeDomainRef,
  ])
}

type AudioElementListenersArgs = {
  audioRef: RefObject<HTMLAudioElement | null>
  audioContextRef: RefObject<AudioContext | null>
  track: TrackState | null
  setIsPlaying: Dispatch<SetStateAction<boolean>>
  setCurrentTime: Dispatch<SetStateAction<number>>
  setDuration: Dispatch<SetStateAction<number>>
}

function useAudioElementListeners({
  audioRef,
  audioContextRef,
  track,
  setIsPlaying,
  setCurrentTime,
  setDuration,
}: AudioElementListenersArgs) {
  useEffect(() => {
    const audioElement = audioRef.current
    if (!audioElement) {
      return
    }

    const handlePlay = () => {
      setIsPlaying(true)
      void audioContextRef.current?.resume()
    }

    const handlePause = () => {
      setIsPlaying(false)
    }

    const handleTimeUpdate = () => {
      setCurrentTime(audioElement.currentTime)
    }

    const handleLoadedMetadata = () => {
      const mediaDuration = Number.isFinite(audioElement.duration)
        ? audioElement.duration
        : track?.analysis.duration ?? 0
      setDuration(mediaDuration)
    }

    const handleEnded = () => {
      setIsPlaying(false)
      setCurrentTime(audioElement.duration || 0)
    }

    audioElement.addEventListener('play', handlePlay)
    audioElement.addEventListener('pause', handlePause)
    audioElement.addEventListener('timeupdate', handleTimeUpdate)
    audioElement.addEventListener('loadedmetadata', handleLoadedMetadata)
    audioElement.addEventListener('ended', handleEnded)

    return () => {
      audioElement.removeEventListener('play', handlePlay)
      audioElement.removeEventListener('pause', handlePause)
      audioElement.removeEventListener('timeupdate', handleTimeUpdate)
      audioElement.removeEventListener('loadedmetadata', handleLoadedMetadata)
      audioElement.removeEventListener('ended', handleEnded)
    }
  }, [audioContextRef, audioRef, setCurrentTime, setDuration, setIsPlaying, track])
}

type StageSyncArgs = {
  drawLivePanelsRef: RefObject<() => void>
  stageRef: RefObject<HTMLElement | null>
  setIsStageFullscreen: Dispatch<SetStateAction<boolean>>
  track: TrackState | null
}

function useStageSync({
  drawLivePanelsRef,
  stageRef,
  setIsStageFullscreen,
  track,
}: StageSyncArgs) {
  useEffect(() => {
    const handleResize = () => {
      drawLivePanelsRef.current?.()
    }

    const handleFullscreenChange = () => {
      setIsStageFullscreen(document.fullscreenElement === stageRef.current)
      drawLivePanelsRef.current?.()
    }

    drawLivePanelsRef.current?.()
    window.addEventListener('resize', handleResize)
    document.addEventListener('fullscreenchange', handleFullscreenChange)

    return () => {
      window.removeEventListener('resize', handleResize)
      document.removeEventListener('fullscreenchange', handleFullscreenChange)
    }
  }, [drawLivePanelsRef, setIsStageFullscreen, stageRef, track])
}

type TrackLoaderArgs = {
  loadTokenRef: RefObject<number>
  releaseTrackUrl: () => void
  activeUrlRef: RefObject<string | null>
  setStatus: Dispatch<SetStateAction<'idle' | 'loading' | 'ready' | 'error'>>
  setErrorMessage: Dispatch<SetStateAction<string | null>>
  setTrack: Dispatch<SetStateAction<TrackState | null>>
  setCurrentTime: Dispatch<SetStateAction<number>>
  setDuration: Dispatch<SetStateAction<number>>
  setIsPlaying: Dispatch<SetStateAction<boolean>>
  setIsDragging: Dispatch<SetStateAction<boolean>>
}

function useTrackLoader({
  loadTokenRef,
  releaseTrackUrl,
  activeUrlRef,
  setStatus,
  setErrorMessage,
  setTrack,
  setCurrentTime,
  setDuration,
  setIsPlaying,
  setIsDragging,
}: TrackLoaderArgs) {
  async function loadTrack(file: File) {
    const isSupported =
      /\.(mp3|wav)$/i.test(file.name) ||
      [
        'audio/mpeg',
        'audio/mp3',
        'audio/wav',
        'audio/x-wav',
        'audio/wave',
      ].includes(file.type)

    if (!isSupported) {
      setStatus('error')
      setErrorMessage(
        'Use a WAV or MP3 file so the browser can decode and inspect it correctly.',
      )
      return
    }

    const token = Date.now()
    loadTokenRef.current = token
    setStatus('loading')
    setErrorMessage(null)

    try {
      const analyzedTrack = await analyzeAudioFile(file)
      if (loadTokenRef.current !== token) {
        return
      }

      const objectUrl = URL.createObjectURL(file)
      releaseTrackUrl()
      activeUrlRef.current = objectUrl

      startTransition(() => {
        setTrack({ ...analyzedTrack, objectUrl })
        setCurrentTime(0)
        setDuration(
          analyzedTrack.metadata.format.duration ?? analyzedTrack.analysis.duration,
        )
        setIsPlaying(false)
        setStatus('ready')
      })
    } catch (error) {
      if (loadTokenRef.current !== token) {
        return
      }

      const message =
        error instanceof Error
          ? error.message
          : 'Unable to analyze the selected file.'
      setStatus('error')
      setErrorMessage(message)
    }
  }

  function handleFileSelection(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    if (!file) {
      return
    }

    void loadTrack(file)
    event.target.value = ''
  }

  function handleDrop(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault()
    setIsDragging(false)
    const file = event.dataTransfer.files?.[0]
    if (!file) {
      return
    }

    void loadTrack(file)
  }

  return { handleFileSelection, handleDrop }
}

type PlaybackControlsArgs = {
  audioRef: RefObject<HTMLAudioElement | null>
  audioContextRef: RefObject<AudioContext | null>
  stageRef: RefObject<HTMLElement | null>
  setStatus: Dispatch<SetStateAction<'idle' | 'loading' | 'ready' | 'error'>>
  setErrorMessage: Dispatch<SetStateAction<string | null>>
  setCurrentTime: Dispatch<SetStateAction<number>>
}

function usePlaybackControls({
  audioRef,
  audioContextRef,
  stageRef,
  setStatus,
  setErrorMessage,
  setCurrentTime,
}: PlaybackControlsArgs) {
  function togglePlayback() {
    const audioElement = audioRef.current
    if (!audioElement) {
      return
    }

    if (audioElement.paused) {
      void audioContextRef.current?.resume()
      void audioElement.play().catch(() => {
        setStatus('error')
        setErrorMessage(
          'Playback was blocked by the browser. Interact with the page and try again.',
        )
      })
      return
    }

    audioElement.pause()
  }

  function handleSeek(event: ChangeEvent<HTMLInputElement>) {
    const audioElement = audioRef.current
    const nextTime = Number(event.target.value)
    setCurrentTime(nextTime)

    if (audioElement) {
      audioElement.currentTime = nextTime
    }
  }

  async function toggleStageFullscreen() {
    if (!stageRef.current) {
      return
    }

    if (document.fullscreenElement === stageRef.current) {
      await document.exitFullscreen()
      return
    }

    await stageRef.current.requestFullscreen()
  }

  return { togglePlayback, handleSeek, toggleStageFullscreen }
}

export default App
