import type { AccessoryType, TrackedFaceAssignment } from '../types/ar'

const ALL_ACCESSORIES: AccessoryType[] = ['santa', 'reno', 'duende', 'grinch']
const NON_GRINCH_ACCESSORIES: AccessoryType[] = ['santa', 'reno', 'duende']

export interface DetectedFaceCentroid {
  index: number
  cx: number
  cy: number
}

function shuffleArray<T>(items: readonly T[]): T[] {
  const arr = [...items]
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    const tmp = arr[i]
    arr[i] = arr[j]
    arr[j] = tmp
  }
  return arr
}

function randomItem<T>(items: readonly T[]): T {
  return items[Math.floor(Math.random() * items.length)]
}

/**
 * Maintains stable accessory assignments across video frames per tracked face:
 * - 1 face: randomly selects from all 4 accessories (including 'grinch').
 * - 2+ faces: guarantees 'grinch' is assigned to exactly 1 face, and distributes
 *   the other 3 accessories ('santa', 'reno', 'duende') among the rest.
 * - Keeps assignments steady while faces remain visible, with a reshuffle method.
 */
export class StableFaceAccessoryAssigner {
  private tracked: TrackedFaceAssignment[] = []
  private nextId = 1
  private readonly matchThreshold = 0.28
  private readonly graceTtlMs = 3000

  public update(
    detections: DetectedFaceCentroid[],
    nowMs: number = performance.now()
  ): Map<number, TrackedFaceAssignment> {
    // Prune stale tracks beyond grace period
    this.tracked = this.tracked.filter((t) => nowMs - t.lastSeen <= this.graceTtlMs)

    const resultByDetectionIndex = new Map<number, TrackedFaceAssignment>()
    if (detections.length === 0) {
      return resultByDetectionIndex
    }

    // Build greedy nearest-neighbor pairs between current detections and existing tracks
    const pairs: Array<{ detIdx: number; trackId: number; dist: number }> = []
    for (let d = 0; d < detections.length; d++) {
      const det = detections[d]
      for (const track of this.tracked) {
        const dist = Math.hypot(det.cx - track.cx, det.cy - track.cy)
        if (dist <= this.matchThreshold) {
          pairs.push({ detIdx: d, trackId: track.id, dist })
        }
      }
    }
    pairs.sort((a, b) => a.dist - b.dist)

    const matchedDetections = new Set<number>()
    const matchedTrackIds = new Set<number>()
    const activeTracks: TrackedFaceAssignment[] = []

    for (const pair of pairs) {
      if (matchedDetections.has(pair.detIdx) || matchedTrackIds.has(pair.trackId)) continue
      const track = this.tracked.find((t) => t.id === pair.trackId)
      if (!track) continue

      const det = detections[pair.detIdx]
      track.cx = det.cx
      track.cy = det.cy
      track.lastSeen = nowMs

      matchedDetections.add(pair.detIdx)
      matchedTrackIds.add(pair.trackId)
      activeTracks.push(track)
      resultByDetectionIndex.set(det.index, track)
    }

    // Create new tracks for unmatched detections
    const newTracks: TrackedFaceAssignment[] = []
    for (let d = 0; d < detections.length; d++) {
      if (matchedDetections.has(d)) continue
      const det = detections[d]
      const created: TrackedFaceAssignment = {
        id: this.nextId++,
        cx: det.cx,
        cy: det.cy,
        accessory: 'santa', // Placeholder; assigned right below
        lastSeen: nowMs,
      }
      this.tracked.push(created)
      newTracks.push(created)
      activeTracks.push(created)
      resultByDetectionIndex.set(det.index, created)
    }

    this.reconcileActiveAssignments(activeTracks, newTracks)
    return resultByDetectionIndex
  }

  /**
   * Shifts all tracked face timestamps forward by a pause duration so tracks
   * never expire while capturing a photo or viewing the preview modal.
   */
  public shiftTimestamps(deltaMs: number): void {
    if (deltaMs <= 0) return
    for (const track of this.tracked) {
      track.lastSeen += deltaMs
    }
  }

  private reconcileActiveAssignments(
    activeTracks: TrackedFaceAssignment[],
    newTracks: TrackedFaceAssignment[]
  ): void {
    const newTrackIds = new Set(newTracks.map((t) => t.id))

    if (activeTracks.length === 1) {
      const only = activeTracks[0]
      if (newTrackIds.has(only.id)) {
        only.accessory = randomItem(ALL_ACCESSORIES)
      }
      return
    }

    // 2+ active faces: must have EXACTLY 1 Grinch
    const existingGrinches = activeTracks.filter(
      (t) => !newTrackIds.has(t.id) && t.accessory === 'grinch'
    )

    let grinchTrack: TrackedFaceAssignment | null = null

    if (existingGrinches.length === 1) {
      // Keep the current Grinch stable
      grinchTrack = existingGrinches[0]
    } else if (existingGrinches.length > 1) {
      // Rare edge case if two tracked grinches re-entered simultaneously: keep one
      grinchTrack = randomItem(existingGrinches)
    } else {
      // Check if an existing Grinch is temporarily hidden within the 3s grace period
      const activeIdSet = new Set(activeTracks.map((t) => t.id))
      const hiddenLivingGrinch = this.tracked.find(
        (t) => !activeIdSet.has(t.id) && t.accessory === 'grinch'
      )

      if (!hiddenLivingGrinch) {
        // Nobody alive is Grinch -> prefer assigning Grinch to a newly entered face to keep existing faces stable,
        // otherwise pick one randomly among all active faces
        grinchTrack = newTracks.length > 0 ? randomItem(newTracks) : randomItem(activeTracks)
      }
    }

    if (grinchTrack) {
      grinchTrack.accessory = 'grinch'
    }

    // Ensure all other active faces have non-grinch accessories, preferring unused ones
    const others = grinchTrack
      ? activeTracks.filter((t) => t.id !== grinchTrack.id)
      : activeTracks
    const usedNonGrinch = new Set<AccessoryType>()

    // Keep stable non-grinch assignments on existing faces first
    for (const face of others) {
      if (!newTrackIds.has(face.id) && face.accessory !== 'grinch') {
        if (!usedNonGrinch.has(face.accessory)) {
          usedNonGrinch.add(face.accessory)
        } else {
          // Resolve accidental duplicate if one happened after re-entry
          const available = NON_GRINCH_ACCESSORIES.filter((a) => !usedNonGrinch.has(a))
          face.accessory =
            available.length > 0 ? randomItem(available) : randomItem(NON_GRINCH_ACCESSORIES)
          usedNonGrinch.add(face.accessory)
        }
      }
    }

    // Assign remaining faces (new faces or demoted duplicate Grinches)
    const remainingPool = shuffleArray(
      NON_GRINCH_ACCESSORIES.filter((a) => !usedNonGrinch.has(a))
    )
    for (const face of others) {
      if (newTrackIds.has(face.id) || face.accessory === 'grinch') {
        const picked =
          remainingPool.shift() ?? randomItem(NON_GRINCH_ACCESSORIES)
        face.accessory = picked
        usedNonGrinch.add(picked)
      }
    }
  }

  /**
   * Reshuffles all active faces immediately, preferring a different Grinch or
   * different hat when possible so the user sees an instant visual change.
   */
  public reshuffle(nowMs: number = performance.now()): void {
    const active = this.tracked.filter((t) => nowMs - t.lastSeen <= this.graceTtlMs)
    if (active.length === 0) return

    if (active.length === 1) {
      const current = active[0].accessory
      const candidates = ALL_ACCESSORIES.filter((a) => a !== current)
      active[0].accessory = randomItem(candidates)
      return
    }

    const previousGrinch = active.find((t) => t.accessory === 'grinch')
    const grinchCandidates =
      previousGrinch && active.length > 1
        ? active.filter((t) => t.id !== previousGrinch.id)
        : active

    const newGrinch = randomItem(grinchCandidates)
    newGrinch.accessory = 'grinch'

    const others = active.filter((t) => t.id !== newGrinch.id)
    const shuffledOthers = shuffleArray(NON_GRINCH_ACCESSORIES)

    others.forEach((face, idx) => {
      face.accessory = shuffledOthers[idx % shuffledOthers.length]
    })
  }

  public reset(): void {
    this.tracked = []
  }
}
