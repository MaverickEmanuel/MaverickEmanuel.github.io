/**
 * Island layout maths shared by the scene, the player and the controls: the
 * ground height function, path and scenery placement, and the circle
 * colliders. No three.js here, so it stays cheap to reason about and test.
 */
import { landmarks, standPoint, toWorld } from "./landmarks"

/** Radius of the grass top. The sand beach runs out to SAND_RADIUS. */
export const GRASS_RADIUS = 24.5
export const SAND_RADIUS = 27.5
/** The player is kept inside this radius (on the beach), or on the dock. */
export const WALK_RADIUS = 26.6
/** Height of flat grass (and of every landmark's base). */
export const BASE_Y = 0.6
/** Height of the sand top. The grass bank slopes down to it. */
export const SAND_Y = 0.3

/**
 * The wooden dock: a straight jetty from the south-east beach out to sea.
 * `angle` is measured like a landmark's facing (0 points south, +z). Distances
 * are from the island centre along that direction.
 */
export const DOCK = {
  angle: 0.7,
  start: 25.2,
  end: 36,
  halfWidth: 1.1,
  /** Height of the deck top. The first `ramp` units slope up from the sand. */
  deckY: 0.62,
  ramp: 1.2,
}
const dockDir = { x: Math.sin(DOCK.angle), z: Math.cos(DOCK.angle) }

/** (x, z) in dock coordinates: `along` from the island centre, `across` to the side. */
export function dockLocal(x: number, z: number): { along: number; across: number } {
  return { along: x * dockDir.x + z * dockDir.z, across: x * dockDir.z - z * dockDir.x }
}
/** World (x, z) of a point in dock coordinates. */
export function dockPoint(along: number, across: number): [number, number] {
  return [dockDir.x * along + dockDir.z * across, dockDir.z * along - dockDir.x * across]
}
function onDock(x: number, z: number, inset = 0): boolean {
  const d = dockLocal(x, z)
  return d.along >= DOCK.start && d.along <= DOCK.end - inset && Math.abs(d.across) <= DOCK.halfWidth - inset
}
/** Player footprint for collisions. */
export const PLAYER_RADIUS = 0.45

export interface Circle {
  x: number
  z: number
  r: number
  /** World height of its top, if the player can jump onto it (rocks). Otherwise it blocks at any height. */
  top?: number
}

function smoothstep(a: number, b: number, v: number): number {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

const hills = [
  { x: -7, z: 12.5, r: 5.5, h: 1.3 },
  { x: 17, z: -2, r: 4, h: 0.8 },
]

/**
 * Ground height at (x, z). Gentle bumps and two hills, flattened at the spawn
 * plaza, around every landmark and toward the beach. The rendered terrain
 * samples this same function at its vertices.
 */
export function groundHeight(x: number, z: number): number {
  const r = Math.hypot(x, z)
  if (r > GRASS_RADIUS) {
    const beach = BASE_Y + (SAND_Y - BASE_Y) * smoothstep(GRASS_RADIUS, GRASS_RADIUS + 0.9, r)
    if (!onDock(x, z)) return beach
    const along = dockLocal(x, z).along
    return Math.max(beach, SAND_Y + (DOCK.deckY - SAND_Y) * smoothstep(DOCK.start, DOCK.start + DOCK.ramp, along))
  }
  let bumps =
    0.18 * Math.sin(x * 0.33 + 1.3) * Math.cos(z * 0.29 - 0.7) +
    0.1 * Math.sin(x * 0.71 + z * 0.53) +
    0.12
  for (const hill of hills) {
    const d = Math.hypot(x - hill.x, z - hill.z)
    bumps += hill.h * (1 - smoothstep(0, hill.r, d))
  }
  let flat = smoothstep(2.5, 6, r)
  for (const lm of landmarks) {
    const d = Math.hypot(x - lm.position[0], z - lm.position[1])
    flat *= smoothstep(lm.collider + 0.6, lm.collider + 4, d)
  }
  flat *= 1 - smoothstep(GRASS_RADIUS - 4, GRASS_RADIUS, r)
  return BASE_Y + Math.max(0, bumps) * flat
}

/** The highest landmark step (raised area) under (x, z), as a world height and surface, or null. */
function stepAt(x: number, z: number): { y: number; surface: "stone" | "wood" } | null {
  let best: { y: number; surface: "stone" | "wood" } | null = null
  // Counts once the player is a little way onto the edge.
  const m = PLAYER_RADIUS * 0.3
  for (const lm of landmarks) {
    if (!lm.steps) continue
    const c = Math.cos(lm.facing)
    const s = Math.sin(lm.facing)
    const dx = x - lm.position[0]
    const dz = z - lm.position[1]
    // Inverse of toWorld: back into the model's frame.
    const mx = dx * c - dz * s
    const mz = dx * s + dz * c
    for (const st of lm.steps) {
      // Then into the step's own frame (inverse of a rotation.y by yaw).
      const yc = Math.cos(st.yaw ?? 0)
      const ys = Math.sin(st.yaw ?? 0)
      const ox = mx - st.x
      const oz = mz - st.z
      const lx = ox * yc - oz * ys
      const lz = ox * ys + oz * yc
      if (Math.abs(lx) > st.halfX + m || Math.abs(lz) > st.halfZ + m) continue
      const y = BASE_Y + st.height
      if (!best || y > best.y) best = { y, surface: st.surface ?? "stone" }
    }
  }
  return best
}

/**
 * Height the player's feet rest at: the ground, or the top of a landmark's
 * step (a platform, a log) when standing on it. The edge is a hard step; the player's height
 * eases toward this, so it reads as stepping up rather than jumping.
 */
export function walkHeight(x: number, z: number): number {
  const g = groundHeight(x, z)
  const step = stepAt(x, z)
  return step ? Math.max(g, step.y) : g
}

/**
 * Water surface height at (x, z) at `time` seconds: a few crossing sines plus
 * a gentle swell that rolls in toward the island. Calmer near the shore, so
 * the foam line sits on it. Used by the water mesh and the whitecaps.
 */
/** The swell: wavenumber (radians per unit of radius) and angular speed. Crests move inward at speed / k. */
export const SWELL = { k: 0.34, speed: 1.05 }

export function waterHeight(x: number, z: number, time: number): number {
  const r = Math.hypot(x, z)
  const t = Math.min(1, Math.max(0, (r - 30) / 14))
  const calm = 0.15 + 0.85 * t * t * (3 - 2 * t)
  return (
    (Math.sin(x * 0.16 + time * 0.9) * 0.1 +
      Math.cos(z * 0.19 + time * 0.7) * 0.08 +
      Math.sin((x + z) * 0.33 + time * 1.4) * 0.04 +
      // Swell: phase falls with time at a fixed radius, so crests travel inward.
      Math.sin(r * SWELL.k + time * SWELL.speed) * 0.09) *
    calm
  )
}

/** Small deterministic PRNG (mulberry32), so the island is the same every visit. */
export function random(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Straight paths from the spawn plaza to each landmark's stand point. */
export const paths: Array<{ from: [number, number]; to: [number, number] }> =
  landmarks.map((lm) => ({ from: [0, 0], to: standPoint(lm, 0.6) }))

/** Lamp posts: one beside each path, a little past halfway along it. */
export const lampPosts: { x: number; z: number }[] = paths.map((p) => {
  const [x1, z1] = p.to
  const len = Math.hypot(x1, z1)
  const t = 0.55
  return { x: x1 * t + (z1 / len) * 1.4, z: z1 * t - (x1 / len) * 1.4 }
})

function distanceToSegment(
  px: number,
  pz: number,
  a: [number, number],
  b: [number, number]
): number {
  const dx = b[0] - a[0]
  const dz = b[1] - a[1]
  const len2 = dx * dx + dz * dz
  const t = Math.max(0, Math.min(1, ((px - a[0]) * dx + (pz - a[1]) * dz) / len2))
  return Math.hypot(px - (a[0] + dx * t), pz - (a[1] + dz * t))
}

function clearOfLayout(x: number, z: number, margin: number): boolean {
  if (Math.hypot(x, z) < 4 + margin) return false
  const d = dockLocal(x, z)
  if (d.along > DOCK.start - 3 && Math.abs(d.across) < DOCK.halfWidth + 2.5 + margin) return false
  for (const lm of landmarks) {
    const d = Math.hypot(x - lm.position[0], z - lm.position[1])
    if (d < lm.collider + 2.5 + margin) return false
  }
  for (const p of paths) {
    if (distanceToSegment(x, z, p.from, p.to) < 1.6 + margin) return false
  }
  return true
}

export interface Prop {
  x: number
  z: number
  scale: number
  rotation: number
  kind: number
}

function scatter(
  seed: number,
  count: number,
  minR: number,
  maxR: number,
  spacing: number,
  kinds: number,
  avoid: Prop[] = []
): Prop[] {
  const rand = random(seed)
  const out: Prop[] = []
  for (let tries = 0; out.length < count && tries < count * 60; tries++) {
    const angle = rand() * Math.PI * 2
    const radius = Math.sqrt(minR * minR + rand() * (maxR * maxR - minR * minR))
    const x = Math.sin(angle) * radius
    const z = Math.cos(angle) * radius
    if (!clearOfLayout(x, z, 0)) continue
    if ([...out, ...avoid].some((p) => Math.hypot(p.x - x, p.z - z) < spacing)) continue
    out.push({
      x,
      z,
      scale: 0.75 + rand() * 0.55,
      rotation: rand() * Math.PI * 2,
      kind: Math.floor(rand() * kinds),
    })
  }
  return out
}

/** Trees: kind 0 is a pine, kind 1 a round broadleaf. */
export const trees = scatter(7, 24, 6, GRASS_RADIUS - 1.5, 2.8, 2)
/** Rocks along the beach and in the grass. */
export const rocks = scatter(19, 14, 10, GRASS_RADIUS + 1.5, 2.2, 3, trees)

/** Flower patches (butterflies visit them by day, fireflies drift over them at night). */
export const flowers = scatter(31, 18, 6, GRASS_RADIUS - 2, 1.6, 3, [...trees, ...rocks])

export type Surface = "grass" | "stone" | "sand" | "wood"

/** What the player is standing on, for footstep sounds. */
export function surfaceAt(x: number, z: number): Surface {
  const r = Math.hypot(x, z)
  if (r > GRASS_RADIUS) return onDock(x, z) && dockLocal(x, z).along > DOCK.start + DOCK.ramp * 0.5 ? "wood" : r > GRASS_RADIUS + 0.4 ? "sand" : "grass"
  const step = stepAt(x, z)
  if (step) return step.surface
  if (r < 3.4) return "stone"
  for (const p of paths) {
    if (r > 3.6 && distanceToSegment(x, z, p.from, p.to) < 0.6) return "stone"
  }
  return "grass"
}

/** Everything the player cannot walk through (rocks only while below their top). */
export const colliders: Circle[] = [
  ...landmarks.flatMap((lm) =>
    lm.blockers
      ? lm.blockers.map(([x, z, r]) => {
          const [wx, wz] = toWorld(lm, x, z)
          return { x: wx, z: wz, r }
        })
      : [{ x: lm.position[0], z: lm.position[1], r: lm.collider }]
  ),
  ...trees.map((t) => ({ x: t.x, z: t.z, r: 0.55 * t.scale })),
  // Just the post (radius 0.08 in lampPost), with a little give.
  ...lampPosts.map((l) => ({ x: l.x, z: l.z, r: 0.15 })),
  ...rocks.map((r) => ({
    x: r.x,
    z: r.z,
    r: 0.6 * r.scale,
    // Matches buildRocks in scene.ts: a 0.8 dodecahedron squashed to 0.7 of
    // its height, sitting 0.1 up (its top face is ~0.5 x scale above that).
    top: (Math.hypot(r.x, r.z) > GRASS_RADIUS ? 0.25 : groundHeight(r.x, r.z)) + 0.1 + 0.5 * r.scale,
  })),
]

/**
 * World height of the highest jump-on collider (a rock top) under (x, z)
 * that is at or below `feet`, or -Infinity if there's none.
 */
export function supportAt(x: number, z: number, feet: number): number {
  let best = -Infinity
  for (const c of colliders) {
    if (c.top === undefined || c.top > feet + 0.05) continue
    if (Math.hypot(x - c.x, z - c.z) < c.r + PLAYER_RADIUS * 0.6) best = Math.max(best, c.top)
  }
  return best
}

/**
 * Moves a point out of every collider and back inside the walkable radius.
 * `feet` is the player's feet height (world y); rocks below it don't block.
 * Mutates and returns `p`.
 */
export function resolvePosition(p: { x: number; z: number }, feet = -Infinity): { x: number; z: number } {
  for (let pass = 0; pass < 2; pass++) {
    for (const c of colliders) {
      // Clear of a rock's top (jumping over it or standing on it).
      if (c.top !== undefined && feet >= c.top - 0.02) continue
      const dx = p.x - c.x
      const dz = p.z - c.z
      const min = c.r + PLAYER_RADIUS
      const d = Math.hypot(dx, dz)
      if (d < min) {
        const nx = d > 1e-4 ? dx / d : 1
        const nz = d > 1e-4 ? dz / d : 0
        p.x = c.x + nx * min
        p.z = c.z + nz * min
      }
    }
    const r = Math.hypot(p.x, p.z)
    if (r > WALK_RADIUS && !onDock(p.x, p.z, PLAYER_RADIUS)) {
      // Outside both walkable areas: move to the nearer of the beach edge and the dock.
      const cx = p.x * (WALK_RADIUS / r)
      const cz = p.z * (WALK_RADIUS / r)
      const d = dockLocal(p.x, p.z)
      const edge = DOCK.halfWidth - PLAYER_RADIUS
      const [dx, dz] = dockPoint(
        Math.min(DOCK.end - PLAYER_RADIUS, Math.max(DOCK.start, d.along)),
        Math.max(-edge, Math.min(edge, d.across))
      )
      const toCircle = Math.hypot(p.x - cx, p.z - cz)
      const toDock = Math.hypot(p.x - dx, p.z - dz)
      p.x = toDock < toCircle ? dx : cx
      p.z = toDock < toCircle ? dz : cz
    }
  }
  return p
}
