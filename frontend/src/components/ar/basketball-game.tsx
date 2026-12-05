import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { Camera, RotateCcw, SwitchCamera, Volume2, VolumeX, Sparkles, Trophy, X } from 'lucide-react'
import {
  BASKETBALL_GRAVITY,
  BASKETBALL_RIM,
  BASKETBALL_RIM_RADIUS,
  BASKETBALL_START,
  calculateBasketballVelocity,
  isBasketballGoal,
} from '../../lib/interactive-ar/games'
import { soundEngine } from '../../lib/interactive-ar/sound-effects'
import { Button } from '../ui/button'
import { useCameraBackground } from './use-camera-background'

export interface BasketballGameProps {
  onClose?: () => void
}

const BEST_KEY = 'sportsnap.ar-best.basketball'

function readBasketballBest(): number {
  try {
    const value = Number(globalThis.localStorage?.getItem(BEST_KEY))
    return Number.isFinite(value) && value > 0 ? value : 0
  } catch {
    return 0
  }
}

function writeBasketballBest(value: number): void {
  try {
    globalThis.localStorage?.setItem(BEST_KEY, String(value))
  } catch {
    // Ignore storage errors in restricted contexts
  }
}

function disposeMesh(mesh: THREE.Mesh): void {
  mesh.geometry?.dispose()
  if (Array.isArray(mesh.material)) {
    for (const mat of mesh.material) {
      if ('map' in mat && mat.map instanceof THREE.Texture) mat.map.dispose()
      mat.dispose()
    }
  } else if (mesh.material instanceof THREE.Material) {
    if ('map' in mesh.material && mesh.material.map instanceof THREE.Texture) {
      mesh.material.map.dispose()
    }
    mesh.material.dispose()
  }
}

export function BasketballGame({ onClose }: BasketballGameProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const videoRef = useRef<HTMLVideoElement>(null)
  const floorMatRef = useRef<THREE.MeshStandardMaterial | null>(null)
  const camera = useCameraBackground(videoRef)

  const [score, setScore] = useState(0)
  const [streak, setStreak] = useState(0)
  const [highScore, setHighScore] = useState(readBasketballBest)
  const [feedback, setFeedback] = useState<string | null>('Vuốt lên để ném bóng vào rổ!')
  const [soundEnabled, setSoundEnabled] = useState(true)
  const [renderAttempt, setRenderAttempt] = useState(0)
  const [webglError, setWebglError] = useState<string | null>(null)
  const cameraActiveRef = useRef(camera.active)
  const webglDiagRef = useRef({
    canvasWidth: 0,
    canvasHeight: 0,
    contextLost: false,
    renderedFrames: 0,
  })

  // Game references
  const stateRef = useRef<{
    score: number
    streak: number
    highScore: number
    soundEnabled: boolean
    isAiming: boolean
    startPos: { x: number; y: number; time: number }
    ballState: 'idle' | 'flying' | 'scored' | 'missed'
    ballVelocity: THREE.Vector3
    ballSpin: THREE.Vector3
    resetRequested: boolean
    confetti: Array<{ mesh: THREE.Mesh; vel: THREE.Vector3; rot: THREE.Vector3 }>
  }>({
    score: 0,
    streak: 0,
    highScore: readBasketballBest(),
    soundEnabled: true,
    isAiming: false,
    startPos: { x: 0, y: 0, time: 0 },
    ballState: 'idle',
    ballVelocity: new THREE.Vector3(),
    ballSpin: new THREE.Vector3(),
    resetRequested: false,
    confetti: [],
  })

  // Keep stateRef synced with React state
  useEffect(() => {
    stateRef.current.score = score
    stateRef.current.streak = streak
    stateRef.current.highScore = highScore
    stateRef.current.soundEnabled = soundEnabled
  }, [score, streak, highScore, soundEnabled])

    // Update floor opacity smoothly without rebuilding the scene
  useEffect(() => {
    cameraActiveRef.current = camera.active
    if (floorMatRef.current) {
      floorMatRef.current.opacity = camera.active ? 0.3 : 0.96
      floorMatRef.current.needsUpdate = true
    }
  }, [camera.active])

  useEffect(() => {
    if (import.meta.env.DEV) {
      if (typeof window !== 'undefined' && window.location.search.includes('e2e=1')) {
        ;(window as unknown as { __SPORTSNAP_AR__?: () => unknown }).__SPORTSNAP_AR__ = () => ({
          label: 'basketball',
          mode: 'basketball',
          phase: 'playing',
          score: stateRef.current.score,
          streak: stateRef.current.streak,
          left: null,
          result: null,
          best: stateRef.current.highScore,
          ballState: stateRef.current.ballState,
          canvasWidth: webglDiagRef.current.canvasWidth,
          canvasHeight: webglDiagRef.current.canvasHeight,
          contextLost: webglDiagRef.current.contextLost,
          renderedFrames: webglDiagRef.current.renderedFrames,
        })
        return () => {
          delete (window as unknown as Record<string, unknown>).__SPORTSNAP_AR__
        }
      }
    }
  }, [])

  // Three.js main game loop and scene setup (resilient to 0x0 initial layout and WebGL context loss)
  useEffect(() => {
    const container = containerRef.current
    if (!container) return
    const state = stateRef.current
    state.isAiming = false
    state.ballState = 'idle'
    state.ballVelocity.set(0, 0, 0)
    state.ballSpin.set(0, 0, 0)
    webglDiagRef.current = { canvasWidth: 0, canvasHeight: 0, contextLost: false, renderedFrames: 0 }

    const initialWidth = Math.max(container.clientWidth, 1)
    const initialHeight = Math.max(container.clientHeight, 1)

    // Scene, Camera, Renderer
    const scene = new THREE.Scene()
    const threeCamera = new THREE.PerspectiveCamera(50, initialWidth / initialHeight, 0.1, 100)
    threeCamera.position.set(0, 1.45, 3.6)
    threeCamera.lookAt(0, 1.52, -2.4)

    let renderer: THREE.WebGLRenderer
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'default' })
    } catch {
      webglDiagRef.current.contextLost = true
      let cancelled = false
      queueMicrotask(() => {
        if (!cancelled) setWebglError('Trình duyệt chưa khởi tạo được đồ họa 3D (WebGL). Bấm Tải lại sân 3D để thử lại.')
      })
      return () => { cancelled = true }
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    renderer.setSize(initialWidth, initialHeight)
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = THREE.PCFSoftShadowMap
    const domElement = renderer.domElement
    domElement.style.display = 'block'
    domElement.style.width = '100%'
    domElement.style.height = '100%'
    container.appendChild(domElement)

    let contextLost = false
    let animId = 0

    const syncSize = () => {
      const w = container.clientWidth
      const h = container.clientHeight
      if (w <= 0 || h <= 0) return false
      threeCamera.aspect = w / h
      threeCamera.updateProjectionMatrix()
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
      renderer.setSize(w, h, false)
      webglDiagRef.current.canvasWidth = domElement.width
      webglDiagRef.current.canvasHeight = domElement.height
      return true
    }

    // Lighting
    const ambientLight = new THREE.AmbientLight(0xffffff, 1.0)
    scene.add(ambientLight)

    const dirLight = new THREE.DirectionalLight(0xffffff, 1.8)
    dirLight.position.set(3, 8, 5)
    dirLight.castShadow = true
    dirLight.shadow.mapSize.width = 1024
    dirLight.shadow.mapSize.height = 1024
    scene.add(dirLight)

    const rimLight = new THREE.PointLight(0xff9922, 1.2, 5)
    rimLight.position.set(0, 2.3, -2.2)
    scene.add(rimLight)

    // Court Floor (Soft slate court, translucent only when camera AR is active)
    const floorGeo = new THREE.PlaneGeometry(12, 16)
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0x2b3e4e,
      roughness: 0.7,
      metalness: 0.08,
      transparent: true,
      opacity: cameraActiveRef.current ? 0.3 : 0.96,
    })
    floorMatRef.current = floorMat
    const floor = new THREE.Mesh(floorGeo, floorMat)
    floor.rotation.x = -Math.PI / 2
    floor.position.y = 0
    floor.receiveShadow = true
    scene.add(floor)

    // Court key lines
    const lineGeo = new THREE.RingGeometry(1.2, 1.26, 32)
    const lineMat = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide, opacity: 0.4, transparent: true })
    const line = new THREE.Mesh(lineGeo, lineMat)
    line.rotation.x = -Math.PI / 2
    line.position.set(0, 0.01, -0.6)
    scene.add(line)

    // Build Basketball Hoop
    const hoopGroup = new THREE.Group()

    // 1. Backboard
    const backboardGeo = new THREE.BoxGeometry(1.6, 1.0, 0.04)
    const backboardMat = new THREE.MeshStandardMaterial({
      color: 0xf5f7fb,
      roughness: 0.2,
      metalness: 0.1,
      transparent: true,
      opacity: 0.92,
    })
    const backboard = new THREE.Mesh(backboardGeo, backboardMat)
    backboard.position.set(0, 2.45, -2.6)
    backboard.castShadow = true
    backboard.receiveShadow = true
    hoopGroup.add(backboard)

    // Backboard inner target square (clean 4-edge outline without wireframe diagonals)
    const innerRectPts = [
      new THREE.Vector3(-0.28, -0.21, 0), new THREE.Vector3(0.28, -0.21, 0),
      new THREE.Vector3(0.28, -0.21, 0), new THREE.Vector3(0.28, 0.21, 0),
      new THREE.Vector3(0.28, 0.21, 0), new THREE.Vector3(-0.28, 0.21, 0),
      new THREE.Vector3(-0.28, 0.21, 0), new THREE.Vector3(-0.28, -0.21, 0),
    ]
    const innerBoxGeo = new THREE.BufferGeometry().setFromPoints(innerRectPts)
    const innerBoxMat = new THREE.LineBasicMaterial({ color: 0xd9381e })
    const innerBox = new THREE.LineSegments(innerBoxGeo, innerBoxMat)
    innerBox.position.set(0, 2.36, -2.578)
    hoopGroup.add(innerBox)

    // 2. Rim
    const rimRadius = BASKETBALL_RIM_RADIUS
    const rimGeo = new THREE.TorusGeometry(rimRadius, 0.016, 16, 32)
    const rimMat = new THREE.MeshStandardMaterial({ color: 0xff4500, roughness: 0.3, metalness: 0.6 })
    const rim = new THREE.Mesh(rimGeo, rimMat)
    rim.rotation.x = Math.PI / 2
    rim.position.set(BASKETBALL_RIM.x, BASKETBALL_RIM.y, BASKETBALL_RIM.z)
    rim.castShadow = true
    hoopGroup.add(rim)

    // 3. Net
    const netPoints = []
    for (let i = 0; i <= 8; i++) {
      const radius = 0.22 - (i / 8) * 0.09
      const y = -(i / 8) * 0.42
      netPoints.push(new THREE.Vector2(radius, y))
    }
    const netGeo = new THREE.LatheGeometry(netPoints, 16)
    const netMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      wireframe: true,
      transparent: true,
      opacity: 0.65,
    })
    const net = new THREE.Mesh(netGeo, netMat)
    net.position.set(BASKETBALL_RIM.x, BASKETBALL_RIM.y, BASKETBALL_RIM.z)
    hoopGroup.add(net)

    // 4. Pole & Arm
    const poleGeo = new THREE.CylinderGeometry(0.06, 0.06, 3.2, 16)
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.7, roughness: 0.3 })
    const pole = new THREE.Mesh(poleGeo, poleMat)
    pole.position.set(0, 1.6, -2.95)
    hoopGroup.add(pole)

    const armGeo = new THREE.BoxGeometry(0.08, 0.08, 0.5)
    const arm = new THREE.Mesh(armGeo, poleMat)
    arm.position.set(0, 2.45, -2.78)
    hoopGroup.add(arm)

    scene.add(hoopGroup)

    // Procedural Basketball Texture
    function createBasketballTexture(): THREE.CanvasTexture {
      const canvas = document.createElement('canvas')
      canvas.width = 512
      canvas.height = 256
      const ctx = canvas.getContext('2d')
      if (ctx) {
        ctx.fillStyle = '#dc5815'
        ctx.fillRect(0, 0, canvas.width, canvas.height)

        ctx.fillStyle = '#b7440b'
        for (let i = 0; i < 4000; i++) {
          const x = Math.random() * canvas.width
          const y = Math.random() * canvas.height
          ctx.fillRect(x, y, 2, 2)
        }

        ctx.strokeStyle = '#1a1a1a'
        ctx.lineWidth = 8
        ctx.beginPath()
        ctx.moveTo(0, 128)
        ctx.lineTo(512, 128)
        ctx.moveTo(128, 0)
        ctx.lineTo(128, 256)
        ctx.moveTo(384, 0)
        ctx.lineTo(384, 256)
        ctx.arc(256, 128, 90, 0, Math.PI * 2)
        ctx.stroke()
      }
      const tex = new THREE.CanvasTexture(canvas)
      tex.wrapS = THREE.RepeatWrapping
      tex.wrapT = THREE.ClampToEdgeWrapping
      return tex
    }

    // Basketball Mesh
    const ballRadius = 0.12
    const ballGeo = new THREE.SphereGeometry(ballRadius, 32, 32)
    const ballTexture = createBasketballTexture()
    const ballMat = new THREE.MeshStandardMaterial({
      map: ballTexture,
      roughness: 0.55,
      metalness: 0.05,
    })
    const ball = new THREE.Mesh(ballGeo, ballMat)
    ball.castShadow = true
    scene.add(ball)

    // Ball initial rest position
    const idleBallPos = new THREE.Vector3(BASKETBALL_START.x, BASKETBALL_START.y, BASKETBALL_START.z)
    ball.position.copy(idleBallPos)

    // Confetti generator for celebratory goals
    function spawnConfetti(origin: THREE.Vector3) {
      const colors = [0xffd700, 0xff4500, 0x00ff88, 0x00d4ff, 0xff0077, 0xffffff]
      const count = 50
      for (let i = 0; i < count; i++) {
        const cGeo = new THREE.PlaneGeometry(0.04, 0.03)
        const cMat = new THREE.MeshBasicMaterial({
          color: colors[Math.floor(Math.random() * colors.length)],
          side: THREE.DoubleSide,
        })
        const cMesh = new THREE.Mesh(cGeo, cMat)
        cMesh.position.copy(origin)
        scene.add(cMesh)

        const angle = Math.random() * Math.PI * 2
        const speed = 1.2 + Math.random() * 2.5
        const vel = new THREE.Vector3(
          Math.cos(angle) * speed * 0.7,
          Math.random() * 2.2 + 1.2,
          Math.sin(angle) * speed * 0.7,
        )
        const rot = new THREE.Vector3(
          (Math.random() - 0.5) * 15,
          (Math.random() - 0.5) * 15,
          (Math.random() - 0.5) * 15,
        )
        stateRef.current.confetti.push({ mesh: cMesh, vel, rot })
      }
    }

    // Ball reset logic
    let resetTimer: number | null = null
    function scheduleBallReset(delay = 1800) {
      if (resetTimer) window.clearTimeout(resetTimer)
      resetTimer = window.setTimeout(() => {
        ball.position.copy(idleBallPos)
        stateRef.current.ballVelocity.set(0, 0, 0)
        stateRef.current.ballSpin.set(0, 0, 0)
        stateRef.current.ballState = 'idle'
      }, delay)
    }

    // Unified Pointer Events for Shooting
    function onPointerDown(e: PointerEvent) {
      if (stateRef.current.ballState !== 'idle') return
      try { container?.setPointerCapture?.(e.pointerId) } catch { /* ignore capture error */ }
      stateRef.current.isAiming = true
      stateRef.current.startPos = { x: e.clientX, y: e.clientY, time: performance.now() }
      setFeedback('Thả tay để ném!')
    }

    function onPointerUp(e: PointerEvent) {
      if (!stateRef.current.isAiming || stateRef.current.ballState !== 'idle') return
      stateRef.current.isAiming = false

      const dx = e.clientX - stateRef.current.startPos.x
      const dy = e.clientY - stateRef.current.startPos.y
      const dt = performance.now() - stateRef.current.startPos.time

      const velocity = calculateBasketballVelocity(dx, dy, dt)
      if (velocity) {
        ball.position.copy(idleBallPos)
        stateRef.current.ballVelocity.set(velocity.lateral, velocity.upward, velocity.forward)
        stateRef.current.ballSpin.set(-8, 0, (Math.random() - 0.5) * 4)
        stateRef.current.ballState = 'flying'

        if (stateRef.current.soundEnabled) soundEngine.playBounce()
        soundEngine.triggerHaptic('light')
        setFeedback(null)
      } else {
        setFeedback('Vuốt thẳng lên trên để ném bóng!')
      }
    }

    function onPointerCancel() {
      stateRef.current.isAiming = false
    }

    container.addEventListener('pointerdown', onPointerDown)
    window.addEventListener('pointerup', onPointerUp)
    window.addEventListener('pointercancel', onPointerCancel)

    // Animation & Physics Loop
    let lastTime = performance.now()
    const gravity = BASKETBALL_GRAVITY
    const rimPos = rim.position
    const backboardZ = backboard.position.z + 0.03

    function animate() {
      if (contextLost) return
      animId = requestAnimationFrame(animate)
      const now = performance.now()
      const dt = Math.min((now - lastTime) / 1000, 0.05)
      lastTime = now

      if (container && (domElement.width <= 1 || domElement.height <= 1)) {
        syncSize()
      }

      if (stateRef.current.resetRequested) {
        stateRef.current.resetRequested = false
        if (resetTimer) {
          window.clearTimeout(resetTimer)
          resetTimer = null
        }
        ball.position.copy(idleBallPos)
        stateRef.current.ballVelocity.set(0, 0, 0)
        stateRef.current.ballSpin.set(0, 0, 0)
        stateRef.current.ballState = 'idle'
        stateRef.current.isAiming = false
        for (const p of stateRef.current.confetti) {
          scene.remove(p.mesh)
          disposeMesh(p.mesh)
        }
        stateRef.current.confetti = []
      }

      // Idle ball floating animation
      if (stateRef.current.ballState === 'idle') {
        ball.position.y = idleBallPos.y + Math.sin(now * 0.004) * 0.03
        ball.rotation.y += 0.015
      }

      // Flying Physics
      if (stateRef.current.ballState === 'flying' || stateRef.current.ballState === 'scored' || stateRef.current.ballState === 'missed') {
        const vel = stateRef.current.ballVelocity
        const spin = stateRef.current.ballSpin

        // Fixed substepping for numerical stability and goal detection regardless of frame rate
        const subDt = 1 / 120
        let remaining = dt
        while (remaining > 1e-6) {
          const stepDt = Math.min(remaining, subDt)
          remaining -= stepDt

          // Apply gravity
          vel.y += gravity * stepDt

          // Update position
          ball.position.addScaledVector(vel, stepDt)
          ball.rotation.x += spin.x * stepDt
          ball.rotation.y += spin.y * stepDt
          ball.rotation.z += spin.z * stepDt

          // 1. Backboard collision
          if (
            ball.position.z <= backboardZ + ballRadius &&
            ball.position.z >= backboardZ - 0.1 &&
            Math.abs(ball.position.x) <= 0.8 &&
            ball.position.y >= 1.95 &&
            ball.position.y <= 2.95 &&
            vel.z < 0
          ) {
            vel.z = -vel.z * 0.65
            vel.y *= 0.8
            vel.x += (Math.random() - 0.5) * 0.4
            if (stateRef.current.soundEnabled) soundEngine.playBounce()
            soundEngine.triggerHaptic('medium')
          }

          // 2. Goal / Rim Check
          const distToRimCenter = Math.hypot(ball.position.x - rimPos.x, ball.position.z - rimPos.z)
          const verticalDist = ball.position.y - rimPos.y

          if (
            stateRef.current.ballState === 'flying' &&
            isBasketballGoal(ball.position, vel.y, rimPos, rimRadius)
          ) {
            stateRef.current.ballState = 'scored'
            vel.y *= 0.4
            vel.x *= 0.5
            vel.z *= 0.5

            // Score and Streak
            const newScore = stateRef.current.score + 2
            const newStreak = stateRef.current.streak + 1
            setScore(newScore)
            setStreak(newStreak)
            if (newScore > stateRef.current.highScore) {
              setHighScore(newScore)
              writeBasketballBest(newScore)
            }

            setFeedback(`VÀO RỔ! +2 ĐIỂM 🎉 (${newStreak > 1 ? `Chuỗi: ${newStreak} quả!` : 'Cú ném đẹp mắt!'})`)

            if (stateRef.current.soundEnabled) {
              soundEngine.playSwish()
              soundEngine.playCheer()
            }
            soundEngine.triggerHaptic('success')
            spawnConfetti(rimPos)
            scheduleBallReset(2200)
            break
          } else if (
            distToRimCenter > rimRadius * 0.82 &&
            Math.abs(distToRimCenter - rimRadius) < ballRadius + 0.016 &&
            Math.abs(verticalDist) < ballRadius + 0.016
          ) {
            // Rim edge collision: reflect outward and separate ball from torus so it never multi-triggers
            const normalX = (ball.position.x - rimPos.x) / (distToRimCenter || 1)
            const normalZ = (ball.position.z - rimPos.z) / (distToRimCenter || 1)
            const outwardSign = distToRimCenter >= rimRadius ? 1 : -1
            const pushDist = rimRadius + outwardSign * (ballRadius + 0.025)
            ball.position.x = rimPos.x + normalX * pushDist
            ball.position.z = rimPos.z + normalZ * pushDist
            vel.y = Math.max(0.9, Math.abs(vel.y) * 0.55)
            vel.x = vel.x * 0.4 + normalX * outwardSign * 1.4
            vel.z = vel.z * 0.4 + normalZ * outwardSign * 1.4
            if (stateRef.current.soundEnabled) soundEngine.playRimHit()
            soundEngine.triggerHaptic('light')
          }

          // Floor bounce / Out of bounds
          if (ball.position.y <= ballRadius) {
            ball.position.y = ballRadius
            if (Math.abs(vel.y) > 0.8) {
              vel.y = -vel.y * 0.55
              vel.x *= 0.7
              vel.z *= 0.7
              if (stateRef.current.soundEnabled) soundEngine.playBounce()
            } else {
              vel.set(0, 0, 0)
            }
            if (stateRef.current.ballState === 'flying') {
              stateRef.current.ballState = 'missed'
              setStreak(0)
              setFeedback('Trượt rồi! Đừng nản, thử lại nào!')
              scheduleBallReset(1500)
              break
            }
          }
        }
      }

      // Update Confetti
      for (let i = stateRef.current.confetti.length - 1; i >= 0; i--) {
        const p = stateRef.current.confetti[i]
        p.vel.y += gravity * 0.3 * dt
        p.mesh.position.addScaledVector(p.vel, dt)
        p.mesh.rotation.x += p.rot.x * dt
        p.mesh.rotation.y += p.rot.y * dt
        p.mesh.rotation.z += p.rot.z * dt
        if (p.mesh.position.y < 0) {
          scene.remove(p.mesh)
          disposeMesh(p.mesh)
          stateRef.current.confetti.splice(i, 1)
        }
      }

      if (container && container.clientWidth > 0 && container.clientHeight > 0 && !contextLost) {
        renderer.render(scene, threeCamera)
        webglDiagRef.current.canvasWidth = domElement.width
        webglDiagRef.current.canvasHeight = domElement.height
        webglDiagRef.current.renderedFrames += 1
      }
    }

    const onContextLost = (event: Event) => {
      event.preventDefault()
      contextLost = true
      webglDiagRef.current.contextLost = true
      cancelAnimationFrame(animId)
      setWebglError('Kết nối đồ họa 3D (WebGL) tạm bị gián đoạn. Bấm Tải lại sân 3D để tiếp tục.')
    }

    const onContextRestored = () => {
      contextLost = false
      webglDiagRef.current.contextLost = false
      setWebglError(null)
      syncSize()
      lastTime = performance.now()
      animate()
    }

    domElement.addEventListener('webglcontextlost', onContextLost, false)
    domElement.addEventListener('webglcontextrestored', onContextRestored, false)

    // Sync dimensions immediately and whenever container resizes (e.g., <dialog> showModal or orientation change)
    syncSize()
    const resizeObserver = new ResizeObserver(() => {
      syncSize()
    })
    resizeObserver.observe(container)
    window.addEventListener('resize', syncSize)

    animate()

    return () => {
      cancelAnimationFrame(animId)
      resizeObserver.disconnect()
      window.removeEventListener('resize', syncSize)
      container.removeEventListener('pointerdown', onPointerDown)
      window.removeEventListener('pointerup', onPointerUp)
      window.removeEventListener('pointercancel', onPointerCancel)
      domElement.removeEventListener('webglcontextlost', onContextLost)
      domElement.removeEventListener('webglcontextrestored', onContextRestored)
      if (resetTimer) window.clearTimeout(resetTimer)

      // Thorough cleanup + release browser WebGL context slot immediately
      scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh) disposeMesh(obj)
      })
      for (const item of state.confetti) {
        disposeMesh(item.mesh)
      }
      state.confetti = []
      state.isAiming = false
      state.ballState = 'idle'

      floorMatRef.current = null
      renderer.dispose()
      try {
        const gl = renderer.getContext()
        if (gl && !gl.isContextLost()) renderer.forceContextLoss()
      } catch {
        // Ignore context-loss cleanup errors on restricted WebGL implementations
      }
      if (container.contains(domElement)) {
        container.removeChild(domElement)
      }
    }
  }, [renderAttempt])

  function resetGame() {
    stateRef.current.resetRequested = true
    setScore(0)
    setStreak(0)
    setFeedback('Đã đặt lại điểm số! Vuốt để ném.')
  }

  return (
    <div
      data-game-stage="true"
      className="relative flex h-[min(68svh,34rem)] min-h-[420px] w-full flex-col overflow-hidden rounded-2xl border border-border bg-gradient-to-b from-[#e4f2ec] via-[#eef3f6] to-[#d5e8df] text-slate-900 select-none dark:from-slate-900 dark:via-slate-900 dark:to-emerald-950/70 dark:text-white"
    >
      {/* Background Live Camera Video */}
      <video
        ref={videoRef}
        playsInline
        muted
        autoPlay
        className={`absolute inset-0 size-full object-cover transition-opacity duration-200 ${camera.active ? 'opacity-100' : 'opacity-0 pointer-events-none'} ${camera.facingMode === 'user' ? '-scale-x-100' : ''}`}
      />

      {/* Camera Live Indicator */}
      {camera.active && (
        <div className="pointer-events-none absolute top-20 left-3 z-10 flex items-center gap-1.5 rounded-full bg-emerald-600/95 px-2.5 py-0.5 text-[11px] font-semibold text-white shadow-md backdrop-blur-sm">
          <span className="size-2 rounded-full bg-white animate-pulse" />
          <span>Camera AR Phòng Thật</span>
        </div>
      )}

      {/* 3D WebGL Canvas Container */}
      <div ref={containerRef} className="absolute inset-0 size-full cursor-grab active:cursor-grabbing touch-none" />

      {/* WebGL Recovery Overlay */}
      {webglError && (
        <div role="alert" className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 bg-slate-950/90 p-6 text-center text-white">
          <p className="max-w-xs text-sm text-amber-300">{webglError}</p>
          <Button
            variant="outline"
            className="min-h-11 border-white/30 bg-white/10 text-white hover:bg-white/20"
            onClick={() => {
              setWebglError(null)
              setRenderAttempt((n) => n + 1)
            }}
          >
            <RotateCcw size={16} aria-hidden="true" />Tải lại sân 3D
          </Button>
        </div>
      )}

      {/* Top HUD: Score & Labeled Controls */}
      <div className="relative z-10 flex items-start justify-between gap-2 bg-gradient-to-b from-slate-900/75 via-slate-900/35 to-transparent p-3 text-white">
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <div className="flex items-center gap-1.5 rounded-lg border border-emerald-400/50 bg-slate-950/85 px-3 py-1 font-bold text-emerald-300 shadow-sm backdrop-blur-sm">
            <Trophy size={16} />
            <span className="text-sm">Điểm:</span>
            <span className="text-lg tabular-nums">{score}</span>
          </div>

          {streak > 1 && (
            <div className="flex items-center gap-1 rounded-lg border border-amber-400/50 bg-slate-950/85 px-2.5 py-1 text-xs font-semibold text-amber-300 shadow-sm backdrop-blur-sm">
              <Sparkles size={14} />
              <span>Chuỗi: {streak}🔥</span>
            </div>
          )}
        </div>

        <div data-game-hud="true" className="flex items-start gap-2">
          <Button
            variant="ghost"
            data-hud-round="true"
            className="h-auto min-h-11 flex-col gap-0.5 rounded-full border border-white/25 bg-slate-950/80 px-2.5 py-1.5 text-white shadow-sm backdrop-blur-sm hover:bg-slate-900"
            onClick={() => setSoundEnabled(!soundEnabled)}
            aria-label={soundEnabled ? 'Tắt âm thanh' : 'Bật âm thanh'}
          >
            {soundEnabled ? <Volume2 size={15} /> : <VolumeX size={15} />}
            <span className="text-[10px] leading-none font-medium">Âm thanh</span>
          </Button>

          <Button
            variant="ghost"
            data-hud-round="true"
            className={`h-auto min-h-11 flex-col gap-0.5 rounded-full border px-2.5 py-1.5 shadow-sm backdrop-blur-sm transition-colors ${camera.active ? 'border-emerald-300/60 bg-emerald-600 text-white hover:bg-emerald-500' : 'border-white/25 bg-slate-950/80 text-white hover:bg-slate-900'}`}
            onClick={camera.toggle}
            aria-label={camera.active ? 'Tắt camera thực tế' : 'Bật camera thực tế'}
          >
            <Camera size={15} />
            <span className="text-[10px] leading-none font-medium">Camera</span>
          </Button>

          <Button
            variant="ghost"
            data-hud-round="true"
            disabled={!camera.active}
            className="h-auto min-h-11 flex-col gap-0.5 rounded-full border border-white/25 bg-slate-950/80 px-2.5 py-1.5 text-white shadow-sm backdrop-blur-sm hover:bg-slate-900 disabled:opacity-50"
            onClick={camera.flip}
            aria-label="Đổi camera trước/sau"
          >
            <SwitchCamera size={15} />
            <span className="text-[10px] leading-none font-medium">Đổi cam</span>
          </Button>

          <Button
            variant="ghost"
            data-hud-round="true"
            className="h-auto min-h-11 flex-col gap-0.5 rounded-full border border-white/25 bg-slate-950/80 px-2.5 py-1.5 text-white shadow-sm backdrop-blur-sm hover:bg-slate-900"
            onClick={resetGame}
            aria-label="Chơi lại"
          >
            <RotateCcw size={15} />
            <span className="text-[10px] leading-none font-medium">Chơi lại</span>
          </Button>

          {onClose && (
            <Button
              variant="ghost"
              className="size-11 min-h-11 rounded-full border border-white/20 bg-slate-950/75 p-0 text-white shadow-sm backdrop-blur-sm hover:bg-slate-900"
              onClick={onClose}
              aria-label="Đóng"
              title="Đóng trò chơi"
            >
              <X size={16} />
            </Button>
          )}
        </div>
      </div>

      {/* Feedback Banner placed at TOP so it never overlaps the basketball */}
      {feedback && (
        <div className="pointer-events-none absolute inset-x-0 top-18 z-10 flex justify-center px-4">
          <div role="status" className="rounded-full border border-white/25 bg-slate-950/85 px-4 py-1.5 text-center text-xs font-semibold text-amber-300 shadow-lg backdrop-blur-md">
            {feedback}
          </div>
        </div>
      )}

      {/* Bottom Hint */}
      <div className="pointer-events-none absolute inset-x-0 bottom-3 z-10 mt-auto flex flex-col items-center justify-center text-center">
        <div className="flex items-center gap-1.5 rounded-full border border-white/15 bg-slate-950/80 px-3 py-1 text-[11px] text-white/95 backdrop-blur-sm">
          <span>👆 Vuốt từ quả bóng thẳng lên rổ để ném</span>
          {highScore > 0 && <span className="text-amber-300">· Kỷ lục máy này: {highScore}</span>}
        </div>
        {camera.error && (
          <p className="mt-1 text-[10px] text-rose-700 dark:text-rose-300">{camera.error}</p>
        )}
      </div>
    </div>
  )
}
