import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js'
import type { AudioAnalysis } from '../lib/audioAnalysis'

type OrbitSoundLabProps = {
  analysis: AudioAnalysis | null | undefined
  className?: string
}

type OrbitalMood = {
  energy: number
  width: number
  heat: number
  density: number
  lowBand: number
  midBand: number
  highBand: number
}

type OrbitModelId = 'mech-core' | 'halo-array' | 'prism-bloom' | 'spectral-veil' | 'custom-spectrum'

type OrbitModelOption = {
  id: OrbitModelId
  label: string
  note: string
}

type SceneRig = {
  root: THREE.Group
  update: (elapsed: number) => void
}

const CENTERPIECE_STL_URL = `${import.meta.env.BASE_URL}models/orbit-centerpiece.stl`
const stlLoader = new STLLoader()
let centerpieceGeometryPromise: Promise<THREE.BufferGeometry | null> | null = null
let hasLoggedCenterpieceTransform = false

const CENTERPIECE_BASE_TRANSFORM = {
  scale: 0.92,
  position: {
    x: 0.02,
    y: 0.22,
    z: -0.18,
  },
  rotation: {
    x: -1.6,
    y: 0,
    z: -0.14,
  },
} as const

const ORBIT_MODELS: OrbitModelOption[] = [
  {
    id: 'mech-core',
    label: 'Mech Core',
    note: '💀 Gunmetal street shell wrapped around the shared STL or skull core.💀 ',
  },
  {
    id: 'halo-array',
    label: 'Halo Array',
    note: '💀 Dark orbital lattice that keeps the STL or skull core suspended at center.💀',
  },
  {
    id: 'prism-bloom',
    label: 'Prism Bloom',
    note: '💀Faceted transient rig with the same centerpiece locked inside the bloom.💀',
  },
  {
    id: 'spectral-veil',
    label: 'Spectrum Veil',
    note: '💀Poster-wall spectrum sheet carrying the STL or skull form in the middle.💀',
  },
  {
    id: 'custom-spectrum',
    label: 'Alien Gear',
    note: '💀Biomech gear wheel orbiting the same center skull or STL body.💀',
  },
]

export default function OrbitSoundLab({ analysis, className }: Readonly<OrbitSoundLabProps>) {
  const mountRef = useRef<HTMLDivElement | null>(null)
  const [activeModel, setActiveModel] = useState<OrbitModelId>('mech-core')

  useEffect(() => {
    const mount = mountRef.current
    if (!mount) {
      return
    }

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    renderer.setClearColor(0x000000, 0)
    mount.appendChild(renderer.domElement)

    const scene = new THREE.Scene()
    scene.fog = new THREE.FogExp2(0x090709, 0.075)

    const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100)
    camera.position.set(0, 1.65, 6.4)

    const controls = new OrbitControls(camera, renderer.domElement)
    controls.enableDamping = true
    controls.enablePan = false
    controls.minDistance = 3.2
    controls.maxDistance = 11
    controls.maxPolarAngle = Math.PI * 0.78
    controls.autoRotate = !analysis
    controls.autoRotateSpeed = 0.5

    const ambientLight = new THREE.AmbientLight(0x6d5e60, 1.08)
    scene.add(ambientLight)

    const keyLight = new THREE.PointLight(0xe22347, 20, 30, 2)
    keyLight.position.set(4.8, 4.6, 3.6)
    scene.add(keyLight)

    const rimLight = new THREE.PointLight(0xf1e5d5, 12, 26, 2)
    rimLight.position.set(-5.2, -2.4, 4.4)
    scene.add(rimLight)

    const underLight = new THREE.PointLight(0x5f0d1e, 10, 22, 2)
    underLight.position.set(0, -3.2, 0.8)
    scene.add(underLight)

    const root = new THREE.Group()
    scene.add(root)

    const mood = buildOrbitalMood(analysis)
    let rig = buildSceneRig(activeModel, mood, analysis, null)
    root.add(rig.root)

    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(5.8, 128),
      new THREE.MeshBasicMaterial({
        color: 0x0f0c0f,
        transparent: true,
        opacity: 0.86,
      }),
    )
    floor.rotation.x = -Math.PI / 2
    floor.position.y = -1.6
    scene.add(floor)

    const floorRing = new THREE.Mesh(
      new THREE.RingGeometry(3.4, 3.48, 128),
      new THREE.MeshBasicMaterial({
        color: 0xe22347,
        transparent: true,
        opacity: 0.22,
        side: THREE.DoubleSide,
      }),
    )
    floorRing.rotation.x = -Math.PI / 2
    floorRing.position.y = -1.58
    scene.add(floorRing)

    const resize = () => {
      const width = mount.clientWidth
      const height = mount.clientHeight
      if (width === 0 || height === 0) {
        return
      }

      renderer.setSize(width, height, false)
      camera.aspect = width / height
      camera.updateProjectionMatrix()
    }

    resize()
    const resizeObserver = new ResizeObserver(() => {
      resize()
    })
    resizeObserver.observe(mount)

    const startTime = performance.now()
    let frameId = 0
    let isDisposed = false

    loadCenterpieceGeometry().then((geometry) => {
      if (isDisposed || !geometry) {
        return
      }

      root.remove(rig.root)
      disposeObjectResources(rig.root)
      rig = buildSceneRig(activeModel, mood, analysis, geometry)
      root.add(rig.root)
    })

    const animate = () => {
      const elapsed = (performance.now() - startTime) / 1000
      rig.update(elapsed)
      controls.update()
      renderer.render(scene, camera)
      frameId = requestAnimationFrame(animate)
    }

    animate()

    return () => {
      isDisposed = true
      cancelAnimationFrame(frameId)
      resizeObserver.disconnect()
      controls.dispose()
      scene.traverse((object: THREE.Object3D) => {
        disposeObjectResources(object)
      })
      renderer.dispose()
      renderer.domElement.remove()
    }
  }, [activeModel, analysis])

  const mood = buildOrbitalMood(analysis)

  return (
    <section className={['orbit-lab', className ?? ''].filter(Boolean).join(' ')}>
      <div className="orbit-lab-copy">
        <div>
          <p className="panel-label">Orbital mech bay</p>
          <h3>Cyber skull core bay</h3>
        </div>
        <p>
          Every orbit mode now centers the same object: your STL when it exists, or a built-in cyber skull when it does not. Drag to rotate, scroll to inspect pressure zones, and read each rig as a different modulation cage built around that central skull body.
        </p>
      </div>
      <div className="orbit-model-switcher" role="tablist" aria-label="Orbit visual models">
        {ORBIT_MODELS.map((model) => (
          <button
            key={model.id}
            type="button"
            role="tab"
            aria-selected={activeModel === model.id}
            className={['orbit-model-button', activeModel === model.id ? 'is-active' : '']
              .filter(Boolean)
              .join(' ')}
            onClick={() => setActiveModel(model.id)}
          >
            <span>{model.label}</span>
            <strong>{model.note}</strong>
          </button>
        ))}
      </div>
      <div className="orbit-lab-meta">
        <div>
          <span>Energy</span>
          <strong>{Math.round(mood.energy * 100)}%</strong>
        </div>
        <div>
          <span>Width</span>
          <strong>{Math.round(mood.width * 100)}%</strong>
        </div>
        <div>
          <span>Heat</span>
          <strong>{Math.round(mood.heat * 100)}%</strong>
        </div>
        <div>
          <span>Density</span>
          <strong>{Math.round(mood.density * 100)}%</strong>
        </div>
      </div>
      <div ref={mountRef} className="orbit-lab-canvas" aria-label="Interactive orbital sound visualizer" />
      <div className="orbit-lab-legend">
        <div>
          <span className="orbit-dot orbit-teal" />
          <p>Outer rigs shift with width and space while keeping the same center body locked in.</p>
        </div>
        <div>
          <span className="orbit-dot orbit-amber" />
          <p>The middle object is your STL, or a chosen cyber skull fallback, driven by low-end pressure and loudness.</p>
        </div>
        <div>
          <span className="orbit-dot orbit-ice" />
          <p>Each mode changes the cage, shards, and veil around that same centerpiece identity.</p>
        </div>
      </div>
    </section>
  )
}

function buildSceneRig(
  model: OrbitModelId,
  mood: OrbitalMood,
  analysis: AudioAnalysis | null | undefined,
  centerpieceGeometry: THREE.BufferGeometry | null,
): SceneRig {
  switch (model) {
    case 'halo-array':
      return createHaloArrayRig(mood, centerpieceGeometry)
    case 'prism-bloom':
      return createPrismBloomRig(mood, centerpieceGeometry)
    case 'spectral-veil':
      return createSpectralVeilRig(mood, centerpieceGeometry)
    case 'custom-spectrum':
      return createAlienGearRig(mood, analysis, centerpieceGeometry)
    default:
      return createMechCoreRig(mood, centerpieceGeometry)
  }
}

function createMechCoreRig(
  mood: OrbitalMood,
  centerpieceGeometry: THREE.BufferGeometry | null,
): SceneRig {
  const root = new THREE.Group()
  const shell = new THREE.Mesh(
    new THREE.IcosahedronGeometry(1.12, 7),
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color().setHSL(0.97, 0.12, 0.34 + mood.heat * 0.08),
      emissive: new THREE.Color().setHSL(0.98, 0.68, 0.12 + mood.energy * 0.12),
      emissiveIntensity: 1.35,
      roughness: 0.42,
      metalness: 0.86,
      clearcoat: 1,
      clearcoatRoughness: 0.18,
      transparent: true,
      opacity: 0.94,
      wireframe: true,
    }),
  )
  root.add(shell)

  const core = createCenterpieceAssembly(centerpieceGeometry, mood, {
    fallbackGeometry: new THREE.SphereGeometry(0.56 + mood.energy * 0.24, 48, 48),
    baseScale: 1.18 + mood.energy * 0.34,
    glowScale: 1.34 + mood.energy * 0.42,
    color: new THREE.Color().setHSL(0.03 + mood.lowBand * 0.0008, 0.78, 0.58),
    emissive: new THREE.Color().setHSL(0.99, 0.94, 0.24),
    emissiveIntensity: 1.95,
  })
  root.add(core)

  const rings = new THREE.Group()
  root.add(rings)
  const ringConfigs = [
    { radius: 1.7 + mood.width * 0.9, tube: 0.028, color: 0xe22347, tiltX: 0.4, tiltY: 0.2 },
    { radius: 2.2 + mood.heat * 0.7, tube: 0.042, color: 0xf1e5d5, tiltX: 1.1, tiltY: 0.3 },
    { radius: 2.85 + mood.density * 0.5, tube: 0.018, color: 0x4a3539, tiltX: 0.2, tiltY: 1.05 },
  ]

  for (const config of ringConfigs) {
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(config.radius, config.tube, 24, 240),
      new THREE.MeshBasicMaterial({ color: config.color, transparent: true, opacity: 0.72 }),
    )
    ring.rotation.x = config.tiltX
    ring.rotation.y = config.tiltY
    rings.add(ring)
  }

  const mechGroup = new THREE.Group()
  root.add(mechGroup)
  const shardMaterial = new THREE.MeshStandardMaterial({
    color: 0xd9cec6,
    emissive: 0x521221,
    emissiveIntensity: 0.78,
    roughness: 0.26,
    metalness: 0.94,
    flatShading: true,
  })

  for (let index = 0; index < 24; index += 1) {
    const angle = (index / 24) * Math.PI * 2
    const radius = 2.05 + Math.sin(index * 1.7) * 0.3 + mood.width * 0.55
    const shard = new THREE.Mesh(
      new THREE.BoxGeometry(0.12, 0.52 + (index % 3) * 0.15, 0.12),
      shardMaterial,
    )
    shard.position.set(
      Math.cos(angle) * radius,
      Math.sin(index * 0.8) * 0.55,
      Math.sin(angle) * radius,
    )
    shard.lookAt(0, 0, 0)
    mechGroup.add(shard)
  }

  const particles = createParticleField(mood)
  root.add(particles)

  return {
    root,
    update(elapsed) {
      const pulse = 1 + Math.sin(elapsed * (0.7 + mood.energy)) * (0.05 + mood.energy * 0.04)
      core.scale.setScalar(pulse)
      shell.rotation.x += 0.003 + mood.width * 0.0015
      shell.rotation.y += 0.004 + mood.energy * 0.002
      root.rotation.y += 0.0018 + mood.energy * 0.001
      root.rotation.z = Math.sin(elapsed * 0.2) * 0.05
      mechGroup.rotation.y -= 0.0035 + mood.density * 0.0015
      mechGroup.rotation.x = Math.cos(elapsed * 0.45) * 0.1
      rings.children[0].rotation.z += 0.006
      rings.children[1].rotation.x -= 0.0042
      rings.children[2].rotation.y += 0.0036
      particles.rotation.y += 0.0009 + mood.width * 0.0012
      particles.rotation.x = Math.sin(elapsed * 0.18) * 0.08
    },
  }
}

function createHaloArrayRig(
  mood: OrbitalMood,
  centerpieceGeometry: THREE.BufferGeometry | null,
): SceneRig {
  const root = new THREE.Group()
  const core = createCenterpieceAssembly(centerpieceGeometry, mood, {
    fallbackGeometry: new THREE.TorusKnotGeometry(0.74 + mood.width * 0.18, 0.18, 240, 28, 3, 7),
    baseScale: 1.06 + mood.width * 0.16,
    glowScale: 1.2 + mood.energy * 0.22,
    color: new THREE.Color(0xcabdb4),
    emissive: new THREE.Color(0x5b1426),
    emissiveIntensity: 1.2,
  })
  root.add(core)

  const haloGroup = new THREE.Group()
  root.add(haloGroup)
  for (let index = 0; index < 5; index += 1) {
    const radius = 1.4 + index * 0.42 + mood.width * 0.2
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(radius, 0.016 + index * 0.005, 18, 220),
      new THREE.MeshBasicMaterial({
        color: index % 2 === 0 ? 0xe22347 : 0xefe3d6,
        transparent: true,
        opacity: 0.72 - index * 0.08,
      }),
    )
    ring.rotation.x = 0.35 + index * 0.22
    ring.rotation.y = 0.4 + index * 0.15
    haloGroup.add(ring)
  }

  const beadGroup = new THREE.Group()
  root.add(beadGroup)
  for (let index = 0; index < 48; index += 1) {
    const bead = new THREE.Mesh(
      new THREE.SphereGeometry(0.06 + (index % 4) * 0.012, 18, 18),
      new THREE.MeshStandardMaterial({
        color: index % 3 === 0 ? 0xe8d8c7 : 0x8e1730,
        emissive: index % 3 === 0 ? 0x5c1626 : 0x2c0d15,
        emissiveIntensity: 1.1,
        roughness: 0.22,
        metalness: 0.74,
      }),
    )
    const angle = (index / 48) * Math.PI * 2
    const radius = 2.35 + Math.sin(index * 0.7) * 0.18
    bead.position.set(Math.cos(angle) * radius, Math.sin(index * 0.35) * 1.1, Math.sin(angle) * radius)
    beadGroup.add(bead)
  }

  const particles = createParticleField(mood)
  root.add(particles)

  return {
    root,
    update(elapsed) {
      core.rotation.x += 0.008
      core.rotation.y -= 0.01
      haloGroup.rotation.y += 0.002 + mood.width * 0.002
      haloGroup.rotation.x = Math.sin(elapsed * 0.4) * 0.18
      beadGroup.rotation.y -= 0.0032
      beadGroup.rotation.z = Math.cos(elapsed * 0.32) * 0.16
      particles.rotation.y += 0.0015
      root.rotation.y += 0.0014
    },
  }
}

function createPrismBloomRig(
  mood: OrbitalMood,
  centerpieceGeometry: THREE.BufferGeometry | null,
): SceneRig {
  const root = new THREE.Group()
  const bloomGroup = new THREE.Group()
  root.add(bloomGroup)

  for (let index = 0; index < 18; index += 1) {
    const spike = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.24 + (index % 5) * 0.08, 0),
      new THREE.MeshPhysicalMaterial({
        color: index % 2 === 0 ? 0xe22347 : 0xe7dbce,
        emissive: index % 2 === 0 ? 0x5a1221 : 0x5f1a28,
        emissiveIntensity: 1.35,
        roughness: 0.24,
        metalness: 0.72,
        transparent: true,
        opacity: 0.88,
      }),
    )
    const angle = (index / 18) * Math.PI * 2
    const radius = 1.25 + (index % 3) * 0.48 + mood.energy * 0.24
    spike.position.set(
      Math.cos(angle) * radius,
      Math.sin(index * 0.7) * 1.3,
      Math.sin(angle) * radius,
    )
    spike.lookAt(0, 0, 0)
    bloomGroup.add(spike)
  }

  const shell = new THREE.Mesh(
    new THREE.IcosahedronGeometry(1.12 + mood.energy * 0.25, 2),
    new THREE.MeshBasicMaterial({
      color: 0xe7d8cf,
      transparent: true,
      opacity: 0.1,
      wireframe: true,
    }),
  )
  root.add(shell)

  const centerpiece = createCenterpieceAssembly(centerpieceGeometry, mood, {
    fallbackGeometry: new THREE.TorusKnotGeometry(0.84, 0.09 + mood.width * 0.06, 180, 20, 2, 5),
    baseScale: 1 + mood.energy * 0.12,
    glowScale: 1.22 + mood.heat * 0.24,
    color: new THREE.Color(0x2d2124),
    emissive: new THREE.Color(0x781428),
    emissiveIntensity: 1.1,
  })
  root.add(centerpiece)

  return {
    root,
    update(elapsed) {
      bloomGroup.rotation.y += 0.004 + mood.heat * 0.002
      bloomGroup.rotation.x = Math.sin(elapsed * 0.33) * 0.24
      shell.rotation.x -= 0.002
      shell.rotation.y += 0.0035
      centerpiece.rotation.x += 0.008
      centerpiece.rotation.z -= 0.006
      root.rotation.y += 0.0016
    },
  }
}

function createSpectralVeilRig(
  mood: OrbitalMood,
  centerpieceGeometry: THREE.BufferGeometry | null,
): SceneRig {
  const root = new THREE.Group()
  const texture = createSpectrumTexture(mood)
  const sheet = new THREE.Mesh(
    new THREE.PlaneGeometry(6.8, 3.8, 48, 24),
    new THREE.MeshBasicMaterial({
      map: texture,
      transparent: true,
      side: THREE.DoubleSide,
    }),
  )
  sheet.position.y = 0.4
  root.add(sheet)

  const traceGroup = new THREE.Group()
  root.add(traceGroup)
  const upperTrace = buildSpectralTrace(0xf2e6da, 0.88, 0.7 + mood.energy * 0.4)
  const lowerTrace = buildSpectralTrace(0xe22347, 0.42, 0.35 + mood.width * 0.3)
  traceGroup.add(upperTrace)
  traceGroup.add(lowerTrace)

  const grid = new THREE.Mesh(
    new THREE.PlaneGeometry(6.9, 3.9),
    new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0.08,
      color: 0x8b6e73,
      wireframe: true,
    }),
  )
  grid.position.z = -0.02
  grid.position.y = 0.4
  root.add(grid)

  const centerpiece = createCenterpieceAssembly(centerpieceGeometry, mood, {
    fallbackGeometry: new THREE.IcosahedronGeometry(0.62 + mood.energy * 0.16, 2),
    baseScale: 0.88 + mood.energy * 0.18,
    glowScale: 1.08 + mood.width * 0.12,
    color: new THREE.Color(0xd5c8bd),
    emissive: new THREE.Color(0x661324),
    emissiveIntensity: 1.35,
  })
  centerpiece.position.set(0, 0.18, 0.48)
  root.add(centerpiece)

  return {
    root,
    update(elapsed) {
      sheet.rotation.y = Math.sin(elapsed * 0.26) * 0.18
      traceGroup.rotation.y = Math.sin(elapsed * 0.22) * 0.12
      upperTrace.position.y = 0.2 + Math.sin(elapsed * 0.9) * 0.06
      lowerTrace.position.y = -0.5 + Math.cos(elapsed * 0.8) * 0.05
      centerpiece.rotation.y += 0.007 + mood.energy * 0.002
      centerpiece.rotation.x = Math.sin(elapsed * 0.45) * 0.16
      root.rotation.x = -0.08 + Math.sin(elapsed * 0.2) * 0.02
    },
  }
}

function createAlienGearRig(
  mood: OrbitalMood,
  analysis: AudioAnalysis | null | undefined,
  centerpieceGeometry: THREE.BufferGeometry | null,
): SceneRig {
  const root = new THREE.Group()

  const waveformProfile = buildWaveformProfile(analysis)
  const envelopeProfile = buildEnvelopeProfile(analysis)

  const outerCrown = new THREE.Mesh(
    createWaveformRibbonGeometry(waveformProfile, 2.45 + mood.width * 0.32, 0.34 + mood.energy * 0.2),
    new THREE.MeshPhysicalMaterial({
      color: 0xd9cfc5,
      emissive: 0x661324,
      emissiveIntensity: 1.6,
      roughness: 0.24,
      metalness: 0.84,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
    }),
  )
  outerCrown.rotation.x = Math.PI / 2
  root.add(outerCrown)

  const innerCrown = new THREE.Mesh(
    createWaveformRibbonGeometry(waveformProfile, 1.62 + mood.density * 0.25, 0.2 + mood.heat * 0.14),
    new THREE.MeshPhysicalMaterial({
      color: 0xe22347,
      emissive: 0x651121,
      emissiveIntensity: 1.35,
      roughness: 0.22,
      metalness: 0.82,
      transparent: true,
      opacity: 0.8,
      side: THREE.DoubleSide,
    }),
  )
  innerCrown.rotation.x = Math.PI / 2
  innerCrown.rotation.z = Math.PI / waveformProfile.length
  root.add(innerCrown)

  const gearTeeth = new THREE.Group()
  root.add(gearTeeth)

  const toothMaterial = new THREE.MeshStandardMaterial({
    color: 0xf0e4d7,
    emissive: 0x4c0f1b,
    emissiveIntensity: 0.9,
    roughness: 0.2,
    metalness: 0.94,
    flatShading: true,
  })

  for (let index = 0; index < envelopeProfile.length; index += 1) {
    const angle = (index / envelopeProfile.length) * Math.PI * 2
    const amplitude = envelopeProfile[index]
    const radius = 2.1 + amplitude * 0.85
    const toothHeight = 0.28 + amplitude * (1.45 + mood.energy * 0.65)
    const tooth = new THREE.Mesh(
      new THREE.BoxGeometry(0.1, toothHeight, 0.18 + amplitude * 0.18),
      toothMaterial,
    )
    tooth.position.set(
      Math.cos(angle) * radius,
      Math.sin(index * 0.45) * 0.24,
      Math.sin(angle) * radius,
    )
    tooth.lookAt(0, tooth.position.y * 0.25, 0)
    tooth.rotateX(Math.PI / 2)
    gearTeeth.add(tooth)
  }

  const commandCore = createCenterpieceAssembly(centerpieceGeometry, mood, {
    fallbackGeometry: new THREE.IcosahedronGeometry(0.58 + mood.lowBand * 0.0042, 2),
    baseScale: 1.04 + mood.lowBand * 0.0026,
    glowScale: 1.26 + mood.energy * 0.3,
    color: new THREE.Color(0xe22347),
    emissive: new THREE.Color(0x9c1732),
    emissiveIntensity: 2,
  })
  root.add(commandCore)

  const alienSpine = new THREE.Group()
  root.add(alienSpine)
  for (let index = 0; index < 12; index += 1) {
    const angle = (index / 12) * Math.PI * 2
    const pod = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.16 + (index % 3) * 0.06, 0),
      new THREE.MeshPhysicalMaterial({
        color: index % 2 === 0 ? 0xe7dbce : 0x7a1026,
        emissive: index % 2 === 0 ? 0x671526 : 0x3c0a15,
        emissiveIntensity: 1.45,
        roughness: 0.2,
        metalness: 0.78,
      }),
    )
    const radius = 1.18 + (index % 4) * 0.18 + mood.width * 0.22
    pod.position.set(Math.cos(angle) * radius, Math.sin(index * 0.8) * 0.45, Math.sin(angle) * radius)
    alienSpine.add(pod)
  }

  const particles = createParticleField(mood)
  root.add(particles)

  return {
    root,
    update(elapsed) {
      const pulse = 1 + Math.sin(elapsed * (1.1 + mood.energy * 1.4)) * (0.06 + mood.energy * 0.06)
      commandCore.scale.setScalar(pulse)
      outerCrown.rotation.z += 0.006 + mood.width * 0.0025
      innerCrown.rotation.z -= 0.0045 + mood.heat * 0.003
      gearTeeth.rotation.y += 0.0035 + mood.density * 0.0022
      gearTeeth.rotation.x = Math.sin(elapsed * 0.42) * 0.12
      alienSpine.rotation.y -= 0.005 + mood.energy * 0.0025
      alienSpine.rotation.z = Math.cos(elapsed * 0.36) * 0.18
      particles.rotation.y += 0.0018 + mood.width * 0.0012
      particles.rotation.x = Math.sin(elapsed * 0.21) * 0.08
      root.rotation.y += 0.0014 + mood.energy * 0.0016
      root.rotation.x = Math.sin(elapsed * 0.18) * 0.05
    },
  }
}

function createParticleField(mood: OrbitalMood) {
  const particleCount = 180
  const positions = new Float32Array(particleCount * 3)
  const colors = new Float32Array(particleCount * 3)
  const palette = [new THREE.Color(0xe22347), new THREE.Color(0xf1e5d5), new THREE.Color(0x4a3539)]

  for (let index = 0; index < particleCount; index += 1) {
    const stride = index * 3
    const angle = Math.random() * Math.PI * 2
    const spread = 2.4 + Math.random() * 2.2 + mood.energy * 0.8
    const height = (Math.random() - 0.5) * (2.2 + mood.width)
    positions[stride] = Math.cos(angle) * spread
    positions[stride + 1] = height
    positions[stride + 2] = Math.sin(angle) * spread
    const color = palette[index % palette.length]
    colors[stride] = color.r
    colors[stride + 1] = color.g
    colors[stride + 2] = color.b
  }

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3))

  return new THREE.Points(
    geometry,
    new THREE.PointsMaterial({
      size: 0.05 + mood.energy * 0.05,
      vertexColors: true,
      transparent: true,
      opacity: 0.8,
      sizeAttenuation: true,
    }),
  )
}

type CenterpieceAssemblyOptions = {
  fallbackGeometry: THREE.BufferGeometry
  baseScale: number
  glowScale: number
  color: THREE.Color
  emissive: THREE.Color
  emissiveIntensity: number
}

function createCenterpieceAssembly(
  centerpieceGeometry: THREE.BufferGeometry | null,
  mood: OrbitalMood,
  options: CenterpieceAssemblyOptions,
) {
  const root = new THREE.Group()

  if (centerpieceGeometry === null) {
    root.add(createSkullCenterpiece(mood, options))
    return root
  }

  root.position.set(
    CENTERPIECE_BASE_TRANSFORM.position.x,
    CENTERPIECE_BASE_TRANSFORM.position.y,
    CENTERPIECE_BASE_TRANSFORM.position.z,
  )
  root.rotation.set(
    CENTERPIECE_BASE_TRANSFORM.rotation.x,
    CENTERPIECE_BASE_TRANSFORM.rotation.y,
    CENTERPIECE_BASE_TRANSFORM.rotation.z,
  )

  const geometry = centerpieceGeometry

  const baseMesh = new THREE.Mesh(
    geometry,
    new THREE.MeshPhysicalMaterial({
      color: options.color,
      emissive: options.emissive,
      emissiveIntensity: options.emissiveIntensity,
      roughness: 0.24,
      metalness: 0.84,
      clearcoat: 1,
      clearcoatRoughness: 0.16,
      transparent: true,
      opacity: 0.92,
    }),
  )
  baseMesh.scale.setScalar(options.baseScale * CENTERPIECE_BASE_TRANSFORM.scale)
  root.add(baseMesh)

  if (centerpieceGeometry) {
    const wireShell = new THREE.Mesh(
      centerpieceGeometry,
      new THREE.MeshBasicMaterial({
        color: 0xf2e7dc,
        transparent: true,
        opacity: 0.14 + mood.width * 0.12,
        wireframe: true,
      }),
    )
    wireShell.scale.setScalar(options.baseScale * CENTERPIECE_BASE_TRANSFORM.scale * 1.035)
    root.add(wireShell)
  }

  const glowShell = new THREE.Mesh(
    geometry,
    new THREE.MeshBasicMaterial({
      color: options.emissive,
      transparent: true,
      opacity: 0.12 + mood.energy * 0.12,
    }),
  )
  glowShell.scale.setScalar(options.glowScale * CENTERPIECE_BASE_TRANSFORM.scale)
  root.add(glowShell)

  return root
}

function createSkullCenterpiece(mood: OrbitalMood, options: CenterpieceAssemblyOptions) {
  const skullRoot = new THREE.Group()
  skullRoot.scale.setScalar(options.baseScale)
  skullRoot.rotation.x = 0.1

  const boneMaterial = new THREE.MeshPhysicalMaterial({
    color: options.color,
    emissive: options.emissive,
    emissiveIntensity: options.emissiveIntensity * 0.72,
    roughness: 0.3,
    metalness: 0.66,
    clearcoat: 1,
    clearcoatRoughness: 0.2,
    transparent: true,
    opacity: 0.92,
  })

  const metalMaterial = new THREE.MeshPhysicalMaterial({
    color: 0x1b171a,
    emissive: 0x4d0f1c,
    emissiveIntensity: 0.9 + mood.heat * 0.5,
    roughness: 0.22,
    metalness: 0.94,
    clearcoat: 1,
    clearcoatRoughness: 0.14,
  })

  const shadowMaterial = new THREE.MeshBasicMaterial({
    color: 0x090608,
    transparent: true,
    opacity: 0.92,
  })

  const glowMaterial = new THREE.MeshBasicMaterial({
    color: options.emissive,
    transparent: true,
    opacity: 0.12 + mood.energy * 0.1,
  })

  const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.68, 48, 48), boneMaterial)
  cranium.position.y = 0.22
  cranium.scale.set(1.04, 1.12, 0.96)
  skullRoot.add(cranium)

  const templeLeft = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.38, 0.52), metalMaterial)
  templeLeft.position.set(-0.58, 0.18, 0.02)
  templeLeft.rotation.z = 0.18
  skullRoot.add(templeLeft)

  const templeRight = templeLeft.clone()
  templeRight.position.x = 0.58
  templeRight.rotation.z = -0.18
  skullRoot.add(templeRight)

  const jawGroup = new THREE.Group()
  jawGroup.position.set(0, -0.24, 0.06)
  jawGroup.rotation.x = 0.1 + mood.energy * 0.08
  skullRoot.add(jawGroup)

  const jaw = new THREE.Mesh(new THREE.CapsuleGeometry(0.38, 0.46, 10, 18), boneMaterial)
  jaw.position.set(0, -0.26, 0.02)
  jaw.scale.set(1.1, 0.8, 0.9)
  jawGroup.add(jaw)

  const jawPlate = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.16, 0.22), metalMaterial)
  jawPlate.position.set(0, -0.48, 0.22)
  jawGroup.add(jawPlate)

  const cheekLeft = new THREE.Mesh(new THREE.SphereGeometry(0.24, 24, 24), boneMaterial)
  cheekLeft.position.set(-0.5, -0.1, 0.08)
  cheekLeft.scale.set(1.3, 0.68, 0.92)
  skullRoot.add(cheekLeft)

  const cheekRight = cheekLeft.clone()
  cheekRight.position.x = 0.48
  skullRoot.add(cheekRight)

  const zygomaticLeft = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.5, 8, 12), boneMaterial)
  zygomaticLeft.position.set(-0.4, -0.18, 0.28)
  zygomaticLeft.rotation.z = Math.PI / 3.2
  zygomaticLeft.rotation.y = -0.24
  skullRoot.add(zygomaticLeft)

  const zygomaticRight = zygomaticLeft.clone()
  zygomaticRight.position.x = 0.4
  zygomaticRight.rotation.z = -Math.PI / 3.2
  zygomaticRight.rotation.y = 0.24
  skullRoot.add(zygomaticRight)

  const eyeSocketLeft = new THREE.Mesh(new THREE.SphereGeometry(0.19, 24, 24), shadowMaterial)
  eyeSocketLeft.position.set(-0.24, 0.12, 0.48)
  eyeSocketLeft.scale.set(1.2, 0.9, 0.78)
  skullRoot.add(eyeSocketLeft)

  const eyeSocketRight = eyeSocketLeft.clone()
  eyeSocketRight.position.x = 0.24
  skullRoot.add(eyeSocketRight)

  const eyeGlowLeft = new THREE.Mesh(
    new THREE.SphereGeometry(0.082 + mood.energy * 0.05, 18, 18),
    new THREE.MeshBasicMaterial({
      color: 0xff5e76,
      transparent: true,
      opacity: 0.7 + mood.energy * 0.18,
    }),
  )
  eyeGlowLeft.position.set(-0.24, 0.1, 0.46)
  skullRoot.add(eyeGlowLeft)

  const eyeGlowRight = eyeGlowLeft.clone()
  eyeGlowRight.position.x = 0.24
  skullRoot.add(eyeGlowRight)

  const nasalCavity = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.34, 3), shadowMaterial)
  nasalCavity.position.set(0, -0.02, 0.56)
  nasalCavity.rotation.z = Math.PI
  skullRoot.add(nasalCavity)

  const browRidge = new THREE.Mesh(new THREE.CapsuleGeometry(0.46, 0.2, 8, 16), boneMaterial)
  browRidge.position.set(0, 0.34, 0.24)
  browRidge.rotation.z = Math.PI / 2
  browRidge.scale.set(1.08, 0.52, 0.58)
  skullRoot.add(browRidge)

  const hornLeft = new THREE.Mesh(
    new THREE.TorusGeometry(0.44, 0.08, 16, 48, Math.PI * 0.72),
    metalMaterial,
  )
  hornLeft.position.set(-0.48, 0.56, -0.04)
  hornLeft.rotation.set(-0.48, -0.2, 1.22)
  skullRoot.add(hornLeft)

  const hornRight = hornLeft.clone()
  hornRight.position.x = 0.48
  hornRight.rotation.set(-0.48, 0.2, -1.22)
  skullRoot.add(hornRight)

  const crownSpine = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.72, 0.24), metalMaterial)
  crownSpine.position.set(0, 0.78, -0.18)
  crownSpine.rotation.x = -0.26
  skullRoot.add(crownSpine)

  const teethRoot = new THREE.Group()
  teethRoot.position.set(0, -0.6, 0.48)
  jawGroup.add(teethRoot)
  for (let index = 0; index < 6; index += 1) {
    const tooth = new THREE.Mesh(
      new THREE.ConeGeometry(index % 2 === 0 ? 0.046 : 0.036, 0.16 + (index % 2) * 0.04, 4),
      boneMaterial,
    )
    tooth.position.set(-0.22 + index * 0.088, -0.03, 0)
    tooth.rotation.x = Math.PI
    teethRoot.add(tooth)
  }

  const lowerTusks = new THREE.Group()
  jawGroup.add(lowerTusks)
  for (const side of [-1, 1]) {
    const tusk = new THREE.Mesh(new THREE.ConeGeometry(0.042, 0.28, 5), boneMaterial)
    tusk.position.set(side * 0.24, -0.36, 0.34)
    tusk.rotation.set(Math.PI * 0.9, 0, side * 0.16)
    lowerTusks.add(tusk)
  }

  const aura = new THREE.Mesh(new THREE.IcosahedronGeometry(0.98, 2), glowMaterial)
  aura.scale.setScalar(options.glowScale)
  skullRoot.add(aura)

  const wireAura = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.92, 2),
    new THREE.MeshBasicMaterial({
      color: 0xf2e7dc,
      transparent: true,
      opacity: 0.16 + mood.width * 0.08,
      wireframe: true,
    }),
  )
  wireAura.scale.setScalar(options.glowScale * 0.98)
  skullRoot.add(wireAura)

  return skullRoot
}

function loadCenterpieceGeometry() {
  if (centerpieceGeometryPromise !== null) {
    return centerpieceGeometryPromise
  }

  centerpieceGeometryPromise = new Promise((resolve) => {
    stlLoader.load(
      CENTERPIECE_STL_URL,
      (geometry) => {
        geometry.computeBoundingBox()
        geometry.computeVertexNormals()

        const normalizedGeometry = geometry.clone()
        normalizedGeometry.computeBoundingBox()
        const boundingBox = normalizedGeometry.boundingBox
        if (!boundingBox) {
          resolve(normalizedGeometry)
          return
        }

        const size = new THREE.Vector3()
        const center = new THREE.Vector3()
        boundingBox.getSize(size)
        boundingBox.getCenter(center)

        const maxAxis = Math.max(size.x, size.y, size.z, 0.0001)
        const scale = 1.9 / maxAxis
        normalizedGeometry.translate(-center.x, -center.y, -center.z)
        normalizedGeometry.scale(scale, scale, scale)

        if (!hasLoggedCenterpieceTransform) {
          console.info('[Wave Atlas] STL centerpiece loaded', {
            url: CENTERPIECE_STL_URL,
            normalizedBounds: {
              x: Number(size.x.toFixed(3)),
              y: Number(size.y.toFixed(3)),
              z: Number(size.z.toFixed(3)),
            },
            baseTransform: CENTERPIECE_BASE_TRANSFORM,
            note:
              'Adjust CENTERPIECE_BASE_TRANSFORM in src/components/OrbitSoundLab.tsx to align the STL.',
          })
          hasLoggedCenterpieceTransform = true
        }

        resolve(normalizedGeometry)
      },
      undefined,
      () => resolve(null),
    )
  })

  return centerpieceGeometryPromise
}

function createSpectrumTexture(mood: OrbitalMood) {
  const canvas = document.createElement('canvas')
  canvas.width = 1600
  canvas.height = 900
  const ctx = canvas.getContext('2d')
  if (!ctx) {
    return new THREE.CanvasTexture(canvas)
  }

  const background = ctx.createLinearGradient(0, 0, 0, canvas.height)
  background.addColorStop(0, '#050405')
  background.addColorStop(1, '#12070c')
  ctx.fillStyle = background
  ctx.fillRect(0, 0, canvas.width, canvas.height)

  ctx.strokeStyle = 'rgba(255, 240, 232, 0.16)'
  ctx.lineWidth = 2
  for (let x = 0; x <= canvas.width; x += 44) {
    ctx.beginPath()
    ctx.moveTo(x, 0)
    ctx.lineTo(x, canvas.height)
    ctx.stroke()
  }

  const fill = ctx.createLinearGradient(0, 0, canvas.width, 0)
  fill.addColorStop(0, '#1d0c10')
  fill.addColorStop(0.25, '#651121')
  fill.addColorStop(0.55, '#e22347')
  fill.addColorStop(0.8, '#f08b9d')
  fill.addColorStop(1, '#f2e6da')

  ctx.beginPath()
  ctx.moveTo(0, canvas.height * 0.78)
  for (let x = 0; x <= canvas.width; x += 18) {
    const normalized = x / canvas.width
    const envelope = Math.sin(normalized * 7.6) * 0.12 + Math.sin(normalized * 17.2) * 0.06
    const crest = Math.pow(normalized, 0.72) * 0.48
    const y = canvas.height * (0.62 - crest - envelope * (0.6 + mood.energy))
    ctx.lineTo(x, y)
  }
  ctx.lineTo(canvas.width, canvas.height)
  ctx.lineTo(0, canvas.height)
  ctx.closePath()
  ctx.fillStyle = fill
  ctx.fill()

  ctx.lineWidth = 7
  ctx.strokeStyle = '#f3e9e0'
  ctx.beginPath()
  for (let x = 0; x <= canvas.width; x += 18) {
    const normalized = x / canvas.width
    const detail = Math.sin(normalized * 13.4) * 0.06 + Math.cos(normalized * 22.7) * 0.04
    const lift = Math.pow(normalized, 0.8) * 0.35
    const y = canvas.height * (0.58 - lift - detail * (0.9 + mood.width))
    if (x === 0) {
      ctx.moveTo(x, y)
    } else {
      ctx.lineTo(x, y)
    }
  }
  ctx.stroke()

  return new THREE.CanvasTexture(canvas)
}

function buildSpectralTrace(color: number, verticalScale: number, intensity: number) {
  const points: THREE.Vector3[] = []
  for (let index = 0; index <= 120; index += 1) {
    const x = (index / 120) * 6.4 - 3.2
    const wave = Math.sin(index * 0.22) * 0.3 + Math.cos(index * 0.11) * 0.18
    const y = wave * verticalScale * intensity
    points.push(new THREE.Vector3(x, y, 0.08))
  }

  const geometry = new THREE.BufferGeometry().setFromPoints(points)
  const material = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.75 })
  return new THREE.Line(geometry, material)
}

function buildWaveformProfile(analysis: AudioAnalysis | null | undefined) {
  if (!analysis?.waveform.length) {
    return Array.from({ length: 96 }, (_, index) =>
      clamp01(0.4 + Math.sin(index * 0.21) * 0.18 + Math.cos(index * 0.11) * 0.1),
    )
  }

  return sampleProfile(analysis.waveform, 96, (point) => clamp01((Math.abs(point.min) + Math.abs(point.max)) * 0.58))
}

function buildEnvelopeProfile(analysis: AudioAnalysis | null | undefined) {
  if (!analysis?.peakEnvelope.length) {
    return Array.from({ length: 48 }, (_, index) => clamp01(0.32 + Math.sin(index * 0.37) * 0.14))
  }

  return sampleProfile(analysis.peakEnvelope, 48, (value) => clamp01(value))
}

function sampleProfile<T>(source: T[], targetCount: number, mapper: (value: T) => number) {
  if (source.length === 0) {
    return []
  }

  return Array.from({ length: targetCount }, (_, index) => {
    const sourceIndex = Math.min(source.length - 1, Math.floor((index / targetCount) * source.length))
    return mapper(source[sourceIndex])
  })
}

function createWaveformRibbonGeometry(profile: number[], radius: number, depthScale: number) {
  const shape = new THREE.Shape()
  shape.moveTo(0, -0.09)
  shape.lineTo(0.16, 0)
  shape.lineTo(0, 0.09)
  shape.lineTo(-0.12, 0)
  shape.closePath()

  const points = profile.map((value, index) => {
    const angle = (index / profile.length) * Math.PI * 2
    const displacedRadius = radius + value * 0.95
    const y = (value - 0.5) * depthScale
    return new THREE.Vector3(
      Math.cos(angle) * displacedRadius,
      y,
      Math.sin(angle) * displacedRadius,
    )
  })

  points.push(points[0].clone())
  const curve = new THREE.CatmullRomCurve3(points, true)
  return new THREE.ExtrudeGeometry(shape, {
    steps: profile.length * 2,
    bevelEnabled: false,
    extrudePath: curve,
  })
}

function buildOrbitalMood(analysis: AudioAnalysis | null | undefined): OrbitalMood {
  if (!analysis) {
    return {
      energy: 0.18,
      width: 0.22,
      heat: 0.16,
      density: 0.2,
      lowBand: 26,
      midBand: 38,
      highBand: 36,
    }
  }

  return {
    energy: clamp01((96 + analysis.loudness.integratedDb) / 96),
    width: clamp01(analysis.stereoSpread ?? 0.24),
    heat: clamp01(analysis.bandDistribution.low / 100),
    density: clamp01((18 - Math.min(18, analysis.crestFactorDb)) / 18),
    lowBand: analysis.bandDistribution.low,
    midBand: analysis.bandDistribution.mid,
    highBand: analysis.bandDistribution.high,
  }
}

function clamp01(value: number) {
  return Math.min(1, Math.max(0, value))
}

function disposeObjectResources(object: THREE.Object3D) {
  const mesh = object as THREE.Mesh
  mesh.geometry?.dispose?.()

  const material = mesh.material
  if (!material) {
    return
  }

  if (Array.isArray(material)) {
    disposeMaterialList(material)
    return
  }

  material.dispose()
}

function disposeMaterialList(materials: THREE.Material[]) {
  for (const material of materials) {
    material.dispose()
  }
}
