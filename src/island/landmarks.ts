/**
 * The island's stations: one entry per landmark. Pure data (no three.js), so
 * both the server-rendered HUD (labels, chips, panels) and the 3D scene read
 * the same list.
 *
 * Coordinates are in world units on the ground plane: x to the right, z toward
 * the default camera (south). The island's walkable radius is ~23 units and
 * the player spawns at the origin. `facing` is the model's rotation around the
 * vertical axis; the model's front (door, lens, mailbox slot) faces local +z,
 * so `facing: 0` faces south. Use `faceCentre(x, z)` to face the spawn point.
 *
 * To add a station: add an entry here, a panel for its id in
 * src/components/island/IslandPanels.astro, and (optionally) a model builder
 * in src/island/models.ts keyed by `model`.
 */

export type ModelKind =
  | "desk"
  | "camera"
  | "office"
  | "campus"
  | "campfire"
  | "mailbox"

import type { IconName } from "./icons"

export interface Landmark {
  /** Also the panel id: <template id="island-panel-{id}">. */
  id: string
  /** Floating label and station chip text. */
  label: string
  /** Which part of the site the station opens (shown under the label). */
  section: string
  model: ModelKind
  /** Accent colour (popup strip, icon badge, chip, label, arrival ring). */
  accent: string
  /** Section icon (src/island/icons.ts). */
  icon: IconName
  /** Ground position [x, z]. */
  position: [number, number]
  /** Rotation around the vertical axis, radians. */
  facing: number
  /** Footprint radius: the player is pushed out of this circle. */
  collider: number
  /** Height of the floating label above the ground. */
  labelHeight: number
  /**
   * Walking blockers as [x, z, radius] in the model's own frame (front is +z).
   * Without them the whole `collider` circle blocks.
   */
  blockers?: [number, number, number][]
  /** Distance from the centre to the front of the model, for standPoint. Defaults to `collider`. */
  stand?: number
  /** Uniform scale the model is built at (default 1). */
  scale?: number
  /**
   * Raised areas the player steps up onto without jumping (a platform, a log
   * bench), as rectangles in the model's own frame: centre (x, z), half sizes
   * along the rectangle's own axes, turned by `yaw` (as a three.js rotation.y),
   * with the top `height` above the base.
   */
  steps?: Step[]
}

export interface Step {
  x: number
  z: number
  halfX: number
  halfZ: number
  yaw?: number
  height: number
  surface?: "stone" | "wood"
}

/** Scale of the Roflow desk setup. Its blockers and steps below are in unscaled model units. */
const DESK_SCALE = 1
const ds = (v: number) => Math.round(v * DESK_SCALE * 100) / 100

/** Rotation that makes a model at (x, z) face the island centre. */
export function faceCentre(x: number, z: number): number {
  return Math.atan2(-x, -z)
}

export const landmarks: Landmark[] = [
  {
    id: "roflow",
    label: "Roflow",
    section: "Selected work",
    model: "desk",
    accent: "#c4622d",
    icon: "code",
    position: [-11, -8],
    facing: faceCentre(-11, -8),
    scale: DESK_SCALE,
    collider: ds(3.6),
    // Only the desk, PC tower and chair block walking, so you can walk up to the desk.
    blockers: (
      [
        [-2.2, -0.75, 0.96],
        [-1.1, -0.75, 0.96],
        [0, -0.75, 0.96],
        [1.1, -0.75, 0.96],
        [2.2, -0.75, 0.96],
        [2.95, -0.7, 0.74],
        [-1.1, 0.87, 0.61],
      ] as [number, number, number][]
    ).map(([x, z, r]) => [ds(x), ds(z), ds(r)]),
    stand: ds(0.87),
    // The stone platform the setup sits on (matches desk() in models.ts).
    steps: [{ x: 0, z: ds(-0.1), halfX: ds(3.5), halfZ: ds(2.6), height: ds(0.3) }],
    labelHeight: ds(4.9),
  },
  {
    id: "demopilot",
    label: "DemoPilot",
    section: "Selected work",
    model: "camera",
    accent: "#2f7f86",
    icon: "videoCamera",
    position: [-15.5, 5],
    facing: faceCentre(-15.5, 5),
    collider: 2.4,
    // Matches camera() in models.ts: the camera on its tripod, the playback
    // screen (three circles along its width), the clapperboard and the studio light.
    blockers: [
      [0, 0.15, 1.05],
      [-2.95, -0.4, 0.5],
      [-2.1, -0.4, 0.5],
      [-1.25, -0.4, 0.5],
      [-1.5, 0.3, 0.35],
      [2, -0.45, 0.42],
    ],
    stand: 1.5,
    labelHeight: 5.6,
  },
  {
    id: "mpac",
    label: "MPAC",
    section: "Experience",
    model: "office",
    accent: "#5b6f9a",
    icon: "buildings",
    position: [11.5, -9],
    facing: faceCentre(11.5, -9),
    collider: 3.4,
    labelHeight: 9.4,
  },
  {
    id: "queens",
    label: "Queen's",
    section: "Education",
    model: "campus",
    accent: "#8a4f6e",
    icon: "graduationCap",
    position: [0, -16],
    facing: faceCentre(0, -16),
    collider: 4.2,
    labelHeight: 9.6,
  },
  {
    id: "campfire",
    label: "Campfire",
    section: "Off the clock",
    model: "campfire",
    accent: "#e0873a",
    icon: "campfire",
    position: [14, 6],
    facing: faceCentre(14, 6),
    collider: 2.6,
    // Matches campfire() in models.ts: the fire ring, the tent and the lantern
    // stump block; the log benches and firewood are low enough to step onto.
    blockers: [
      [0, 0, 1.05],
      [0.6, -2.35, 1.15],
      [0.6, -3.65, 1.15],
      [2.4, -1.2, 0.3],
    ],
    steps: [
      ...[0.75, 1.25].map((t) => ({
        x: Math.sin(Math.PI * t) * 2.3,
        z: Math.cos(Math.PI * t) * 2.3,
        halfX: 1,
        halfZ: 0.26,
        yaw: Math.PI * t + Math.PI / 2,
        height: 0.52,
        surface: "wood" as const,
      })),
      { x: -2.36, z: -1.6, halfX: 0.75, halfZ: 0.2, yaw: 0.3, height: 0.43, surface: "wood" as const },
    ],
    stand: 1.3,
    labelHeight: 3.8,
  },
  {
    id: "contact",
    label: "Mailbox",
    section: "Contact",
    model: "mailbox",
    accent: "#6f8f4e",
    icon: "envelopeSimple",
    position: [4.5, 19.5],
    facing: faceCentre(4.5, 19.5),
    collider: 1.2,
    labelHeight: 3.6,
  },
]

/** A point in a landmark's own frame (front is +z), in world x/z. */
export function toWorld(landmark: Landmark, x: number, z: number): [number, number] {
  const c = Math.cos(landmark.facing)
  const s = Math.sin(landmark.facing)
  return [landmark.position[0] + x * c + z * s, landmark.position[1] - x * s + z * c]
}

/** Where the player stands when using a station: just in front of it. */
export function standPoint(landmark: Landmark, gap = 1.8): [number, number] {
  const d = (landmark.stand ?? landmark.collider) + gap
  return [
    landmark.position[0] + Math.sin(landmark.facing) * d,
    landmark.position[1] + Math.cos(landmark.facing) * d,
  ]
}
