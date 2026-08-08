import {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'

import {
  Canvas,
  useFrame,
} from '@react-three/fiber'

import {
  Grid,
  Html,
  Line,
  Sparkles,
} from '@react-three/drei'

import * as THREE from 'three'

import './PrivateMeshSplash.css'

type SplashStage = 0 | 1 | 2 | 3 | 4

type Vector3Tuple = [
  number,
  number,
  number,
]

interface PrivateMeshSplashProps {
  onComplete: () => void
}

interface Bank {
  id: string
  name: string
  position: Vector3Tuple
  entry: Vector3Tuple
  malicious?: boolean
}

interface BankNodeProps {
  bank: Bank
  stage: SplashStage
}

interface DataStreamProps {
  bank: Bank
  stage: SplashStage
}

const GREEN = '#2ee59d'
const GREEN_BRIGHT = '#a0ffda'

const RED = '#ff4655'
const RED_BRIGHT = '#ffadb4'

const BLACK = '#020506'

const DEFENSE_GATE_POSITION: Vector3Tuple = [
  1.42,
  -0.56,
  0.04,
]

const BANKS: Bank[] = [
  {
    id: 'northstar',
    name: 'NORTHSTAR',
    position: [
      -3.15,
      1.65,
      -0.8,
    ],
    entry: [
      -7,
      3.4,
      -6,
    ],
  },
  {
    id: 'atlas',
    name: 'ATLAS',
    position: [
      -2.85,
      -1.65,
      0.42,
    ],
    entry: [
      -6.5,
      -3.6,
      -5,
    ],
  },
  {
    id: 'meridian',
    name: 'MERIDIAN',
    position: [
      3.05,
      1.62,
      0.7,
    ],
    entry: [
      6.8,
      3.4,
      -5.4,
    ],
  },
  {
    id: 'nova',
    name: 'NOVA',
    position: [
      3.32,
      -1.5,
      -0.18,
    ],
    entry: [
      7.2,
      -3.7,
      -5.7,
    ],
    malicious: true,
  },
]

const LOCAL_DATA_POINTS: Vector3Tuple[] = [
  [
    -0.25,
    0.18,
    0.1,
  ],
  [
    0.22,
    0.2,
    -0.08,
  ],
  [
    -0.12,
    -0.22,
    0.18,
  ],
  [
    0.25,
    -0.18,
    0.1,
  ],
  [
    0.02,
    0.02,
    -0.27,
  ],
  [
    -0.3,
    -0.04,
    -0.12,
  ],
  [
    0.16,
    -0.02,
    0.27,
  ],
  [
    -0.02,
    0.28,
    0.16,
  ],
]

const STORY: Record<
  SplashStage,
  {
    number: string
    kicker: string
    title: string
    body: string
  }
> = {
  0: {
    number: '01',
    kicker:
      'LOCAL DATA BOUNDARY',
    title:
      'Private data stays inside each institution.',
    body:
      'Northstar, Atlas, Meridian and Nova each keep their own transaction records. PrivateMesh never centralizes those raw datasets.',
  },

  1: {
    number: '02',
    kicker:
      'LOCAL MODEL TRAINING',
    title:
      'Each bank trains independently.',
    body:
      'Training happens inside each browser participant. Local data remains locked inside the institution while the model learns from it.',
  },

  2: {
    number: '03',
    kicker:
      'FEDERATED EXCHANGE',
    title:
      'Only model updates cross the network.',
    body:
      'After local training, model parameters travel toward the global model. Raw transaction records never enter the federation.',
  },

  3: {
    number: '04',
    kicker:
      'ATTACK + DEFENSE',
    title:
      'A poisoned update is stopped before aggregation.',
    body:
      'Nova scales its outgoing parameters ×20. The robust defense gate rejects the hostile contribution while honest updates continue.',
  },

  4: {
    number: '05',
    kicker:
      'DEFENSE EVALUATION',
    title:
      'See what survives the attack.',
    body:
      'PrivateMesh lets you run attacks, compare aggregation strategies and measure how effectively each defense protects the global model.',
  },
}

function CameraRig({
  stage,
}: {
  stage: SplashStage
}) {
  const destination =
    useMemo(
      () =>
        new THREE.Vector3(),
      [],
    )

  const lookAt =
    useMemo(
      () =>
        new THREE.Vector3(),
      [],
    )

  useFrame(
    (
      {
        camera,
      },
      delta,
    ) => {
      let x = -2.2
      let y = 0.9
      let z = 11.6

      let lookX = 0.7
      let lookY = 0
      let lookZ = 0

      let fov = 44

      if (stage === 1) {
        x = -0.8
        y = 0.55
        z = 9.3

        lookX = 0.7
        fov = 41
      }

      if (stage === 2) {
        x = 0.1
        y = 0.32
        z = 7.8

        lookX = 0.72
        fov = 39
      }

      if (stage === 3) {
        x = 1.4
        y = -0.15
        z = 6.8

        lookX = 0.95
        lookY = -0.25

        fov = 37
      }

      if (stage === 4) {
        x = 0
        y = 0
        z = 5.7

        lookX = 0
        lookY = 0
        lookZ = 0

        fov = 36
      }

      destination.set(
        x,
        y,
        z,
      )

      const cameraDamping =
        1 -
        Math.exp(
          -delta * 1.7,
        )

      camera.position.lerp(
        destination,
        cameraDamping,
      )

      lookAt.set(
        lookX,
        lookY,
        lookZ,
      )

      camera.lookAt(
        lookAt,
      )

      if (
        camera instanceof
        THREE.PerspectiveCamera
      ) {
        camera.fov =
          THREE.MathUtils.lerp(
            camera.fov,
            fov,
            1 -
              Math.exp(
                -delta * 2,
              ),
          )

        camera.updateProjectionMatrix()
      }
    },
  )

  return null
}

function LocalDataCloud({
  stage,
}: {
  stage: SplashStage
}) {
  const groupRef =
    useRef<THREE.Group>(null)

  useFrame(
    (
      _state,
      delta,
    ) => {
      if (!groupRef.current) {
        return
      }

      groupRef.current.rotation.y +=
        delta * 0.18

      groupRef.current.rotation.x -=
        delta * 0.06
    },
  )

  const opacity =
    stage <= 1
      ? 0.92
      : stage === 2
        ? 0.35
        : 0.18

  return (
    <group ref={groupRef}>
      {LOCAL_DATA_POINTS.map(
        (
          position,
          index,
        ) => (
          <mesh
            key={`${position.join('-')}-${index}`}
            position={position}
            scale={
              index % 2 === 0
                ? 0.045
                : 0.035
            }
          >
            <boxGeometry
              args={[
                1,
                1,
                1,
              ]}
            />

            <meshBasicMaterial
              color={
                GREEN_BRIGHT
              }
              transparent
              opacity={
                opacity
              }
              toneMapped={
                false
              }
            />
          </mesh>
        ),
      )}
    </group>
  )
}

function TrainingSystem({
  stage,
}: {
  stage: SplashStage
}) {
  const ringARef =
    useRef<THREE.Mesh>(null)

  const ringBRef =
    useRef<THREE.Mesh>(null)

  useFrame(
    (
      _state,
      delta,
    ) => {
      if (ringARef.current) {
        ringARef.current.rotation.x +=
          delta * 0.4

        ringARef.current.rotation.y +=
          delta * 0.25
      }

      if (ringBRef.current) {
        ringBRef.current.rotation.y -=
          delta * 0.34

        ringBRef.current.rotation.z +=
          delta * 0.22
      }
    },
  )

  const visible =
    stage >= 1 &&
    stage < 4

  const active =
    stage === 1

  if (!visible) {
    return null
  }

  return (
    <>
      <mesh
        ref={ringARef}
        rotation={[
          Math.PI / 2,
          0.3,
          0,
        ]}
      >
        <torusGeometry
          args={[
            0.75,
            0.008,
            10,
            100,
          ]}
        />

        <meshBasicMaterial
          color={GREEN}
          transparent
          opacity={
            active
              ? 0.66
              : 0.15
          }
          blending={
            THREE.AdditiveBlending
          }
          depthWrite={
            false
          }
          toneMapped={
            false
          }
        />
      </mesh>

      <mesh
        ref={ringBRef}
        rotation={[
          0.7,
          0.4,
          0.6,
        ]}
      >
        <torusGeometry
          args={[
            0.9,
            0.006,
            10,
            100,
          ]}
        />

        <meshBasicMaterial
          color={
            GREEN_BRIGHT
          }
          transparent
          opacity={
            active
              ? 0.43
              : 0.1
          }
          blending={
            THREE.AdditiveBlending
          }
          depthWrite={
            false
          }
          toneMapped={
            false
          }
        />
      </mesh>
    </>
  )
}

function BankNode({
  bank,
  stage,
}: BankNodeProps) {
  const rootRef =
    useRef<THREE.Group>(null)

  const cageRef =
    useRef<THREE.Mesh>(null)

  const bodyRef =
    useRef<THREE.Mesh>(null)

  const targetPosition =
    useMemo(
      () =>
        new THREE.Vector3(
          ...bank.position,
        ),
      [bank.position],
    )

  const malicious =
    Boolean(
      bank.malicious,
    )

  const attacking =
    malicious &&
    stage === 3

  useFrame(
    (
      _state,
      delta,
    ) => {
      const root =
        rootRef.current

      if (!root) {
        return
      }

      const damping =
        1 -
        Math.exp(
          -delta * 2.2,
        )

      root.position.lerp(
        targetPosition,
        damping,
      )

      const targetScale =
        stage === 4
          ? 0.58
          : 1

      const scale =
        THREE.MathUtils.lerp(
          root.scale.x,
          targetScale,
          1 -
            Math.exp(
              -delta * 2,
            ),
        )

      root.scale.setScalar(
        scale,
      )

      root.rotation.y +=
        delta *
        (
          attacking
            ? 0.52
            : 0.13
        )

      if (cageRef.current) {
        cageRef.current.rotation.x +=
          delta * 0.12

        cageRef.current.rotation.z -=
          delta * 0.15
      }

      if (bodyRef.current) {
        bodyRef.current.rotation.x -=
          delta * 0.08

        bodyRef.current.rotation.y +=
          delta * 0.1
      }
    },
  )

  const color =
    attacking
      ? RED
      : GREEN

  const bright =
    attacking
      ? RED_BRIGHT
      : GREEN_BRIGHT

  return (
    <group
      ref={rootRef}
      position={bank.entry}
      scale={0.05}
    >
      <mesh
        ref={bodyRef}
        rotation={[
          0.55,
          0.7,
          0.35,
        ]}
      >
        <boxGeometry
          args={[
            0.72,
            0.72,
            0.72,
          ]}
        />

        <meshPhysicalMaterial
          color={
            attacking
              ? '#26070d'
              : '#06130e'
          }
          emissive={
            color
          }
          emissiveIntensity={
            attacking
              ? 0.58
              : 0.13
          }
          metalness={
            0.88
          }
          roughness={
            0.1
          }
          clearcoat={1}
          clearcoatRoughness={
            0.07
          }
        />
      </mesh>

      <mesh
        ref={cageRef}
        scale={1.45}
      >
        <icosahedronGeometry
          args={[
            0.62,
            1,
          ]}
        />

        <meshBasicMaterial
          color={color}
          wireframe
          transparent
          opacity={
            attacking
              ? 0.56
              : 0.21
          }
          blending={
            THREE.AdditiveBlending
          }
          depthWrite={
            false
          }
          toneMapped={
            false
          }
        />
      </mesh>

      <mesh scale={0.67}>
        <octahedronGeometry
          args={[
            0.58,
            1,
          ]}
        />

        <meshBasicMaterial
          color={bright}
          wireframe
          transparent
          opacity={
            attacking
              ? 0.78
              : 0.36
          }
          blending={
            THREE.AdditiveBlending
          }
          depthWrite={
            false
          }
          toneMapped={
            false
          }
        />
      </mesh>

      <LocalDataCloud
        stage={stage}
      />

      <TrainingSystem
        stage={stage}
      />

      <pointLight
        color={color}
        intensity={
          attacking
            ? 5
            : 1.5
        }
        distance={3.3}
      />

    </group>
  )
}

function ModelPacket({
  curve,
  offset,
  speed,
  visible,
}: {
  curve: THREE.CatmullRomCurve3
  offset: number
  speed: number
  visible: boolean
}) {
  const packetRef =
    useRef<THREE.Mesh>(null)

  useFrame(
    ({
      clock,
    }) => {
      if (
        !packetRef.current ||
        !visible
      ) {
        return
      }

      const progress =
        (
          clock.getElapsedTime() *
            speed +
          offset
        ) % 1

      packetRef.current.position.copy(
        curve.getPointAt(
          progress,
        ),
      )
    },
  )

  if (!visible) {
    return null
  }

  return (
    <mesh ref={packetRef}>
      <sphereGeometry
        args={[
          0.045,
          18,
          18,
        ]}
      />

      <meshBasicMaterial
        color={
          GREEN_BRIGHT
        }
        blending={
          THREE.AdditiveBlending
        }
        depthWrite={
          false
        }
        toneMapped={
          false
        }
      />

      <pointLight
        color={GREEN}
        intensity={0.7}
        distance={0.8}
      />
    </mesh>
  )
}

function DataStream({
  bank,
  stage,
}: DataStreamProps) {
  const malicious =
    Boolean(
      bank.malicious,
    )

  const maliciousAttack =
    malicious &&
    stage === 3

  const visible =
    stage === 2 ||
    stage === 3

  const curve =
    useMemo(() => {
      const start =
        new THREE.Vector3(
          ...bank.position,
        )

      const end =
        maliciousAttack
          ? new THREE.Vector3(
              ...DEFENSE_GATE_POSITION,
            )
          : new THREE.Vector3(
              0,
              0,
              0,
            )

      return new THREE.CatmullRomCurve3(
        [
          start,

          new THREE.Vector3(
            bank.position[0] *
              0.72,
            bank.position[1] *
              0.7,
            bank.position[2] *
                0.52 +
              0.35,
          ),

          new THREE.Vector3(
            bank.position[0] *
              0.36,
            bank.position[1] *
              0.3,
            bank.position[2] *
              0.18,
          ),

          end,
        ],
      )
    }, [
      bank.position,
      maliciousAttack,
    ])

  const points =
    useMemo(
      () =>
        curve.getPoints(
          100,
        ),
      [curve],
    )

  return (
    <>
      <Line
        points={points}
        color={
          maliciousAttack
            ? RED
            : GREEN
        }
        lineWidth={
          maliciousAttack
            ? 1.65
            : 0.62
        }
        transparent
        opacity={
          visible
            ? maliciousAttack
              ? 0.65
              : 0.26
            : 0.015
        }
      />

      {!maliciousAttack && (
        <>
          <ModelPacket
            curve={curve}
            offset={0}
            speed={0.22}
            visible={visible}
          />

          <ModelPacket
            curve={curve}
            offset={0.33}
            speed={0.22}
            visible={visible}
          />

          <ModelPacket
            curve={curve}
            offset={0.66}
            speed={0.22}
            visible={visible}
          />
        </>
      )}
    </>
  )
}

function AttackPacket({
  stage,
}: {
  stage: SplashStage
}) {
  const packetRef =
    useRef<THREE.Mesh>(null)

  const progressRef =
    useRef(0)

  const previousStageRef =
    useRef<SplashStage>(
      stage,
    )

  const curve =
    useMemo(
      () =>
        new THREE.CatmullRomCurve3(
          [
            new THREE.Vector3(
              3.32,
              -1.5,
              -0.18,
            ),

            new THREE.Vector3(
              2.75,
              -1.25,
              0.5,
            ),

            new THREE.Vector3(
              2.05,
              -0.85,
              -0.25,
            ),

            new THREE.Vector3(
              ...DEFENSE_GATE_POSITION,
            ),
          ],
        ),
      [],
    )

  useFrame(
    (
      _state,
      delta,
    ) => {
      if (
        previousStageRef.current !==
        stage
      ) {
        previousStageRef.current =
          stage

        if (stage === 3) {
          progressRef.current = 0
        }
      }

      if (
        stage !== 3 ||
        !packetRef.current
      ) {
        return
      }

      progressRef.current =
        Math.min(
          progressRef.current +
            delta * 0.68,
          1,
        )

      packetRef.current.position.copy(
        curve.getPointAt(
          progressRef.current,
        ),
      )
    },
  )

  if (stage !== 3) {
    return null
  }

  return (
    <mesh ref={packetRef}>
      <sphereGeometry
        args={[
          0.12,
          24,
          24,
        ]}
      />

      <meshBasicMaterial
        color="#ffffff"
        blending={
          THREE.AdditiveBlending
        }
        depthWrite={
          false
        }
        toneMapped={
          false
        }
      />

      <pointLight
        color={RED}
        intensity={7}
        distance={2.5}
      />
    </mesh>
  )
}

function DefenseImpact({
  stage,
}: {
  stage: SplashStage
}) {
  const ringRef =
    useRef<THREE.Mesh>(null)

  const elapsedRef =
    useRef(0)

  const previousStageRef =
    useRef<SplashStage>(
      stage,
    )

  useFrame(
    (
      _state,
      delta,
    ) => {
      const ring =
        ringRef.current

      if (!ring) {
        return
      }

      const material =
        ring.material as
          THREE.MeshBasicMaterial

      if (
        previousStageRef.current !==
        stage
      ) {
        previousStageRef.current =
          stage

        if (stage === 3) {
          elapsedRef.current = 0
        }
      }

      if (stage !== 3) {
        material.opacity = 0
        return
      }

      elapsedRef.current +=
        delta

      const impactDelay =
        1.35

      if (
        elapsedRef.current <
        impactDelay
      ) {
        material.opacity = 0
        return
      }

      const progress =
        Math.min(
          (
            elapsedRef.current -
            impactDelay
          ) / 1.2,
          1,
        )

      const eased =
        1 -
        Math.pow(
          1 -
            progress,
          3,
        )

      ring.scale.setScalar(
        0.2 +
          eased * 3.4,
      )

      material.opacity =
        (1 - progress) *
        0.76
    },
  )

  return (
    <mesh
      ref={ringRef}
      position={
        DEFENSE_GATE_POSITION
      }
      rotation={[
        0.55,
        0.85,
        0,
      ]}
      scale={0.01}
    >
      <torusGeometry
        args={[
          0.48,
          0.018,
          14,
          120,
        ]}
      />

      <meshBasicMaterial
        color={
          RED_BRIGHT
        }
        transparent
        opacity={0}
        blending={
          THREE.AdditiveBlending
        }
        depthWrite={
          false
        }
        toneMapped={
          false
        }
      />
    </mesh>
  )
}

function DefenseGate({
  stage,
}: {
  stage: SplashStage
}) {
  const rootRef =
    useRef<THREE.Group>(null)

  const ringARef =
    useRef<THREE.Mesh>(null)

  const ringBRef =
    useRef<THREE.Mesh>(null)

  const shieldRef =
    useRef<THREE.Mesh>(null)

  useFrame(
    (
      _state,
      delta,
    ) => {
      const root =
        rootRef.current

      if (!root) {
        return
      }

      const active =
        stage >= 3

      const targetScale =
        active
          ? 1
          : 0.001

      const scale =
        THREE.MathUtils.lerp(
          root.scale.x,
          targetScale,
          1 -
            Math.exp(
              -delta * 3.2,
            ),
        )

      root.scale.setScalar(
        scale,
      )

      if (ringARef.current) {
        ringARef.current.rotation.z +=
          delta * 0.32
      }

      if (ringBRef.current) {
        ringBRef.current.rotation.z -=
          delta * 0.22
      }

      if (shieldRef.current) {
        shieldRef.current.rotation.x +=
          delta * 0.06

        shieldRef.current.rotation.y +=
          delta * 0.08
      }
    },
  )

  return (
    <group
      ref={rootRef}
      position={
        DEFENSE_GATE_POSITION
      }
      rotation={[
        0.1,
        -0.7,
        0.2,
      ]}
      scale={0.001}
    >
      <mesh
        ref={shieldRef}
      >
        <octahedronGeometry
          args={[
            0.72,
            1,
          ]}
        />

        <meshBasicMaterial
          color={GREEN}
          wireframe
          transparent
          opacity={0.36}
          blending={
            THREE.AdditiveBlending
          }
          depthWrite={
            false
          }
          toneMapped={
            false
          }
        />
      </mesh>

      <mesh
        ref={ringARef}
        rotation={[
          Math.PI / 2,
          0,
          0,
        ]}
      >
        <torusGeometry
          args={[
            0.75,
            0.025,
            12,
            6,
          ]}
        />

        <meshBasicMaterial
          color={
            GREEN_BRIGHT
          }
          transparent
          opacity={0.9}
          blending={
            THREE.AdditiveBlending
          }
          depthWrite={
            false
          }
          toneMapped={
            false
          }
        />
      </mesh>

      <mesh
        ref={ringBRef}
        rotation={[
          Math.PI / 2,
          0,
          Math.PI / 6,
        ]}
      >
        <torusGeometry
          args={[
            0.94,
            0.008,
            10,
            6,
          ]}
        />

        <meshBasicMaterial
          color={GREEN}
          transparent
          opacity={0.44}
          blending={
            THREE.AdditiveBlending
          }
          depthWrite={
            false
          }
          toneMapped={
            false
          }
        />
      </mesh>

      <pointLight
        color={GREEN}
        intensity={5}
        distance={5}
      />

      {stage === 3 && (
        <Html
          center
          position={[
            0,
            1.25,
            0,
          ]}
          distanceFactor={8}
        >
          <div className="pm-defense-label">
            <strong>
              ROBUST FILTER
            </strong>

            <span>
              POISONED UPDATE REJECTED
            </span>
          </div>
        </Html>
      )}
    </group>
  )
}

function GlobalCore({
  stage,
}: {
  stage: SplashStage
}) {
  const rootRef =
    useRef<THREE.Group>(null)

  const coreRef =
    useRef<THREE.Mesh>(null)

  const latticeRef =
    useRef<THREE.Mesh>(null)

  const ringARef =
    useRef<THREE.Mesh>(null)

  const ringBRef =
    useRef<THREE.Mesh>(null)

  useFrame(
    (
      _state,
      delta,
    ) => {
      if (rootRef.current) {
        const targetScale =
          stage === 4
            ? 1.12
            : 1

        const scale =
          THREE.MathUtils.lerp(
            rootRef.current
              .scale.x,
            targetScale,
            1 -
              Math.exp(
                -delta * 1.8,
              ),
          )

        rootRef.current.scale.setScalar(
          scale,
        )
      }

      if (coreRef.current) {
        coreRef.current.rotation.x +=
          delta * 0.08

        coreRef.current.rotation.y +=
          delta * 0.13
      }

      if (latticeRef.current) {
        latticeRef.current.rotation.x -=
          delta * 0.06

        latticeRef.current.rotation.z +=
          delta * 0.09
      }

      if (ringARef.current) {
        ringARef.current.rotation.x +=
          delta * 0.08

        ringARef.current.rotation.y +=
          delta * 0.14
      }

      if (ringBRef.current) {
        ringBRef.current.rotation.y -=
          delta * 0.09

        ringBRef.current.rotation.z +=
          delta * 0.11
      }
    },
  )

  let coreLabel =
    'GLOBAL MODEL'

  if (stage === 2) {
    coreLabel =
      'AGGREGATING UPDATES'
  }

  if (stage === 3) {
    coreLabel =
      'PROTECTED GLOBAL MODEL'
  }

  if (stage === 4) {
    coreLabel =
      'DEFENSE VALIDATED'
  }

  return (
    <group ref={rootRef}>
      <mesh
        ref={coreRef}
      >
        <icosahedronGeometry
          args={[
            0.86,
            4,
          ]}
        />

        <meshPhysicalMaterial
          color="#06140e"
          emissive={GREEN}
          emissiveIntensity={
            stage >= 3
              ? 0.42
              : 0.24
          }
          metalness={0.8}
          roughness={0.09}
          clearcoat={1}
          clearcoatRoughness={
            0.06
          }
        />
      </mesh>

      <mesh
        ref={latticeRef}
        scale={1.38}
      >
        <dodecahedronGeometry
          args={[
            0.88,
            1,
          ]}
        />

        <meshBasicMaterial
          color={GREEN}
          wireframe
          transparent
          opacity={
            stage >= 3
              ? 0.31
              : 0.19
          }
          blending={
            THREE.AdditiveBlending
          }
          depthWrite={
            false
          }
          toneMapped={
            false
          }
        />
      </mesh>

      <mesh
        ref={ringARef}
        rotation={[
          Math.PI / 2,
          0.15,
          0.3,
        ]}
      >
        <torusGeometry
          args={[
            1.35,
            0.018,
            14,
            160,
          ]}
        />

        <meshBasicMaterial
          color={GREEN}
          transparent
          opacity={
            stage >= 3
              ? 0.78
              : 0.37
          }
          blending={
            THREE.AdditiveBlending
          }
          depthWrite={
            false
          }
          toneMapped={
            false
          }
        />
      </mesh>

      <mesh
        ref={ringBRef}
        rotation={[
          0.9,
          0.48,
          0.72,
        ]}
      >
        <torusGeometry
          args={[
            1.62,
            0.01,
            14,
            160,
          ]}
        />

        <meshBasicMaterial
          color={
            GREEN_BRIGHT
          }
          transparent
          opacity={
            stage >= 3
              ? 0.5
              : 0.2
          }
          blending={
            THREE.AdditiveBlending
          }
          depthWrite={
            false
          }
          toneMapped={
            false
          }
        />
      </mesh>

      <mesh scale={0.14}>
        <sphereGeometry
          args={[
            1,
            30,
            30,
          ]}
        />

        <meshBasicMaterial
          color="#ffffff"
          blending={
            THREE.AdditiveBlending
          }
          toneMapped={
            false
          }
        />
      </mesh>

      <pointLight
        color={GREEN}
        intensity={
          stage >= 3
            ? 6
            : 3
        }
        distance={7}
      />

      {stage < 4 && (
        <Html
          center
          position={[
            0,
            2,
            0,
          ]}
          distanceFactor={8}
        >
          <div className="pm-core-label">
            <span>
              AGGREGATOR
            </span>

            <strong>
              {coreLabel}
            </strong>
          </div>
        </Html>
      )}
    </group>
  )
}

function Network({
  stage,
}: {
  stage: SplashStage
}) {
  const rootRef =
    useRef<THREE.Group>(null)

  useFrame(
    (
      _state,
      delta,
    ) => {
      if (!rootRef.current) {
        return
      }

      const targetX =
        stage === 4
          ? 0
          : 1.18

      rootRef.current.position.x =
        THREE.MathUtils.lerp(
          rootRef.current
            .position.x,
          targetX,
          1 -
            Math.exp(
              -delta * 1.5,
            ),
        )

      rootRef.current.rotation.y =
        THREE.MathUtils.lerp(
          rootRef.current
            .rotation.y,
          stage === 4
            ? 0
            : -0.025,
          1 -
            Math.exp(
              -delta * 1.3,
            ),
        )
    },
  )

  return (
    <group
      ref={rootRef}
      position={[
        1.18,
        0,
        0,
      ]}
    >
      {BANKS.map(
        (bank) => (
          <BankNode
            key={bank.id}
            bank={bank}
            stage={stage}
          />
        ),
      )}

      {BANKS.map(
        (bank) => (
          <DataStream
            key={`stream-${bank.id}`}
            bank={bank}
            stage={stage}
          />
        ),
      )}

      <AttackPacket
        stage={stage}
      />

      <DefenseGate
        stage={stage}
      />

      <DefenseImpact
        stage={stage}
      />

      <GlobalCore
        stage={stage}
      />
    </group>
  )
}

function Scene({
  stage,
}: {
  stage: SplashStage
}) {
  return (
    <>
      <color
        attach="background"
        args={[
          BLACK,
        ]}
      />

      <fog
        attach="fog"
        args={[
          BLACK,
          8,
          22,
        ]}
      />

      <ambientLight
        intensity={0.1}
      />

      <directionalLight
        position={[
          -5,
          7,
          8,
        ]}
        color="#e4fff3"
        intensity={1.5}
      />

      <directionalLight
        position={[
          5,
          -3,
          4,
        ]}
        color="#123d2e"
        intensity={0.6}
      />

      <spotLight
        position={[
          1,
          7,
          5,
        ]}
        color={GREEN}
        intensity={2.4}
        angle={0.48}
        penumbra={1}
        distance={18}
      />

      {stage === 3 && (
        <spotLight
          position={[
            6,
            -3,
            4,
          ]}
          color={RED}
          intensity={4}
          angle={0.4}
          penumbra={1}
          distance={12}
        />
      )}

      <Sparkles
        count={220}
        scale={[
          16,
          9,
          10,
        ]}
        size={1}
        speed={0.04}
        opacity={0.18}
        color="#6fa88f"
      />

      <Grid
        position={[
          0,
          -3.25,
          0,
        ]}
        args={[
          24,
          20,
        ]}
        cellSize={0.56}
        cellThickness={0.2}
        cellColor="#0b1d17"
        sectionSize={2.8}
        sectionThickness={0.48}
        sectionColor="#173b2e"
        fadeDistance={13}
        fadeStrength={2.6}
        infiniteGrid
      />

      <Network
        stage={stage}
      />

      <CameraRig
        stage={stage}
      />
    </>
  )
}

export default function PrivateMeshSplash({
  onComplete,
}: PrivateMeshSplashProps) {
  const reducedMotion =
    typeof window !==
      'undefined' &&
    window.matchMedia(
      '(prefers-reduced-motion: reduce)',
    ).matches

  const [
    stage,
    setStage,
  ] = useState<SplashStage>(
    reducedMotion
      ? 4
      : 0,
  )

  const [
    leaving,
    setLeaving,
  ] = useState(false)

  const leavingRef =
    useRef(false)

  const completionTimerRef =
    useRef<number | null>(
      null,
    )

  const finish =
    useCallback(() => {
      if (
        leavingRef.current
      ) {
        return
      }

      leavingRef.current =
        true

      setLeaving(true)

      completionTimerRef.current =
        window.setTimeout(
          onComplete,
          950,
        )
    }, [onComplete])

  useEffect(() => {
    if (reducedMotion) {
      const timer =
        window.setTimeout(
          finish,
          1900,
        )

      return () => {
        window.clearTimeout(
          timer,
        )
      }
    }

    const timers = [
      window.setTimeout(
        () => {
          setStage(1)
        },
        3200,
      ),

      window.setTimeout(
        () => {
          setStage(2)
        },
        6500,
      ),

      window.setTimeout(
        () => {
          setStage(3)
        },
        9800,
      ),

      window.setTimeout(
        () => {
          setStage(4)
        },
        13200,
      ),

      window.setTimeout(
        finish,
        17600,
      ),
    ]

    return () => {
      timers.forEach(
        (timer) => {
          window.clearTimeout(
            timer,
          )
        },
      )
    }
  }, [
    finish,
    reducedMotion,
  ])

  useEffect(() => {
    return () => {
      if (
        completionTimerRef.current !==
        null
      ) {
        window.clearTimeout(
          completionTimerRef.current,
        )
      }
    }
  }, [])

  const story =
    STORY[stage]

  const steps = [
    'DATA LOCAL',
    'TRAIN LOCAL',
    'SEND UPDATE',
    'FILTER ATTACK',
    'COMPARE RESULT',
  ]

  return (
    <section
      className={[
        'pm-story',
        `pm-story-stage-${stage}`,
        leaving
          ? 'pm-story-leaving'
          : '',
      ].join(' ')}
      aria-label="PrivateMesh introduction"
    >
      <div className="pm-story-canvas">
        <Canvas
          camera={{
            position: [
              -2.2,
              0.9,
              11.6,
            ],
            fov: 44,
            near: 0.1,
            far: 80,
          }}
          dpr={[
            1,
            1.7,
          ]}
          gl={{
            antialias:
              true,
            alpha: false,
            powerPreference:
              'high-performance',
          }}
          onCreated={({
            gl,
          }) => {
            gl.toneMapping =
              THREE.ACESFilmicToneMapping

            gl.toneMappingExposure =
              1.16

            gl.outputColorSpace =
              THREE.SRGBColorSpace
          }}
        >
          <Suspense
            fallback={null}
          >
            <Scene
              stage={stage}
            />
          </Suspense>
        </Canvas>
      </div>

      <div className="pm-story-vignette" />

      <div className="pm-story-scanlines" />

      <div
        key={`flash-${stage}`}
        className="pm-story-flash"
      />

      <header className="pm-story-header">
        <div className="pm-story-brand">
          <span className="pm-story-logo">
            <span />
          </span>

          <div>
            <strong>
              PrivateMesh
            </strong>

            <small>
              FEDERATED SECURITY LAB
            </small>
          </div>
        </div>

        <div className="pm-story-header-actions">
          <button
            type="button"
            className={[
              'pm-story-enter',
              stage === 4
                ? 'pm-story-enter-ready'
                : '',
            ].join(' ')}
            onClick={finish}
          >
            <span>
              Enter PrivateMesh
            </span>

            <b>
              ↗
            </b>
          </button>
        </div>
      </header>

      {stage < 4 && (
        <div
          key={stage}
          className="pm-story-copy"
        >
          <span className="pm-story-number">
            <span
              aria-hidden="true"
              style={{ visibility: 'hidden' }}
            >
              {story.number}
            </span>

            <i />

            HOW PRIVATEMESH WORKS
          </span>

          <div
            className={[
              'pm-story-kicker',
              stage === 3
                ? 'pm-story-kicker-danger'
                : '',
            ].join(' ')}
          >
            <i />

            {story.kicker}
          </div>

          <h1>
            {story.title}
          </h1>

          <p>
            {story.body}
          </p>

          {stage === 0 && (
            <div className="pm-story-callout">
              <span>
                RAW DATA
              </span>

              <strong>
                STAYS LOCAL
              </strong>

              <small>
                NEVER CENTRALIZED
              </small>
            </div>
          )}

          {stage === 1 && (
            <div className="pm-story-callout">
              <span>
                TRAINING
              </span>

              <strong>
                IN BROWSER
              </strong>

              <small>
                LOCAL COMPUTE
              </small>
            </div>
          )}

          {stage === 2 && (
            <div className="pm-story-callout">
              <span>
                NETWORK PAYLOAD
              </span>

              <strong>
                MODEL UPDATE
              </strong>

              <small>
                NO RAW RECORDS
              </small>
            </div>
          )}

          {stage === 3 && (
            <div className="pm-story-threat">
              <div className="pm-story-threat-dot" />

              <div>
                <small>
                  MALICIOUS CLIENT
                </small>

                <strong>
                  NOVA BANK
                </strong>
              </div>

              <span>
                ×20
              </span>

              <b>
                REJECTED
              </b>
            </div>
          )}
        </div>
      )}

      {stage === 4 && (
        <div className="pm-result">
          <span className="pm-result-kicker">
            DEFENSE EVALUATION COMPLETE
          </span>

          <h1>
            See what survives
            <br />
            the attack.
          </h1>

          <p>
            PrivateMesh turns federated-learning security
            into something you can run, attack, compare and
            understand.
          </p>

          <div className="pm-result-grid">
            <div>
              <span>
                RAW DATA SENT
              </span>

              <strong>
                0 B
              </strong>

              <small>
                privacy preserved
              </small>
            </div>

            <div>
              <span>
                MALICIOUS UPDATE
              </span>

              <strong>
                1
              </strong>

              <small>
                rejected
              </small>
            </div>

            <div>
              <span>
                DRIFT REDUCTION
              </span>

              <strong>
                99.97%
              </strong>

              <small>
                current benchmark
              </small>
            </div>
          </div>
        </div>
      )}

      <nav
        className="pm-process"
        aria-label="PrivateMesh process"
      >
        {steps.map(
          (
            step,
            index,
          ) => (
            <div
              key={step}
              className={[
                'pm-process-step',
                index === stage
                  ? 'active'
                  : '',
                index < stage
                  ? 'complete'
                  : '',
                index === 3 &&
                stage === 3
                  ? 'danger'
                  : '',
              ].join(' ')}
            >
              <span>
                0{index + 1}
              </span>

              <strong>
                {step}
              </strong>

              <i />
            </div>
          ),
        )}
      </nav>

      <footer className="pm-story-footer">
        <span className="pm-story-meta">
          FEDERATED LEARNING
          <i />
          MODEL POISONING
          <i />
          ROBUST AGGREGATION
        </span>
      </footer>
    </section>
  )
}