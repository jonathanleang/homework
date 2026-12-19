import {
  GRID_SIZE,
  DT,
  MAX_BATTLE_TICKS,
  BUILDING_DEFS,
  TROOP_DEFS,
  SPELL_DEFS,
  DEFENSE_TYPES,
  DEFAULT_ARMY,
  TROOP_IDS,
  SPELL_IDS,
} from './constants.js'
import { makeRng, sanitizeArmy } from './bases.js'

const GRID_CELLS = GRID_SIZE * GRID_SIZE
const WALL_COST = 95
const OPEN_COST = 10
const INF = 1e9

export function buildingAABB(type, gx, gz) {
  const def = BUILDING_DEFS[type]
  const w = def?.w || 1
  const h = def?.h || 1
  return {
    minX: gx - GRID_SIZE / 2,
    maxX: gx + w - GRID_SIZE / 2,
    minZ: gz - GRID_SIZE / 2,
    maxZ: gz + h - GRID_SIZE / 2,
  }
}

export function buildingCenter(type, gx, gz) {
  const def = BUILDING_DEFS[type]
  const w = def?.w || 1
  const h = def?.h || 1
  return {
    x: gx + w / 2 - GRID_SIZE / 2,
    z: gz + h / 2 - GRID_SIZE / 2,
  }
}

export function distToAABB(x, z, box) {
  const dx = Math.max(box.minX - x, 0, x - box.maxX)
  const dz = Math.max(box.minZ - z, 0, z - box.maxZ)
  return Math.hypot(dx, dz)
}

export function isDeploymentPoint(x, z) {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return false
  const half = GRID_SIZE / 2
  if (x < -half || x > half || z < -half || z > half) return false
  const inner = half - 1
  return x <= -inner || x >= inner || z <= -inner || z >= inner
}

function round3(v) {
  return Math.round(v * 1000) / 1000
}

function cellIndex(cx, cz) {
  return cz * GRID_SIZE + cx
}

function cellCenter(idx) {
  const cx = idx % GRID_SIZE
  const cz = Math.floor(idx / GRID_SIZE)
  return { x: cx - (GRID_SIZE - 1) / 2, z: cz - (GRID_SIZE - 1) / 2, cx, cz }
}

class MinHeap {
  constructor() {
    this.costs = []
    this.idxs = []
  }
  get size() {
    return this.idxs.length
  }
  push(cost, idx) {
    const c = this.costs
    const d = this.idxs
    let i = d.length
    c.push(cost)
    d.push(idx)
    while (i > 0) {
      const p = (i - 1) >> 1
      if (c[p] < cost || (c[p] === cost && d[p] <= idx)) break
      c[i] = c[p]
      d[i] = d[p]
      i = p
    }
    c[i] = cost
    d[i] = idx
  }
  pop() {
    const c = this.costs
    const d = this.idxs
    const topIdx = d[0]
    const topCost = c[0]
    const lastCost = c.pop()
    const lastIdx = d.pop()
    const n = d.length
    if (n > 0) {
      let i = 0
      while (true) {
        let l = i * 2 + 1
        if (l >= n) break
        let r = l + 1
        let m = r < n && (c[r] < c[l] || (c[r] === c[l] && d[r] < d[l])) ? r : l
        if (c[m] > lastCost || (c[m] === lastCost && d[m] >= lastIdx)) break
        c[i] = c[m]
        d[i] = d[m]
        i = m
      }
      c[i] = lastCost
      d[i] = lastIdx
    }
    return [topCost, topIdx]
  }
}

export class ClashSim {
  constructor({ base, army = DEFAULT_ARMY, seed = 1, isTest = false } = {}) {
    if (!base || !Array.isArray(base.buildings)) {
      throw new Error('ClashSim requires a valid base with buildings')
    }
    this.seed = (Number(seed) >>> 0) || 1
    this.rng = makeRng(this.seed)
    this.baseId = base.id || 'base'
    this.baseName = base.name || 'Enemy Village'
    this.theme = base.theme || 'sunny'
    this.isTest = Boolean(isTest)
    this.tick = 0
    this.status = 'fighting'
    this.endReason = null
    this.nextEntityId = 1
    this.events = []
    this.actions = []
    this.projectiles = []
    this.healZones = []
    this.armyLeft = sanitizeArmy(army)
    this.initialArmy = { ...this.armyLeft }

    this.buildings = []
    this.occupancy = Array.from({ length: GRID_SIZE }, () => Array(GRID_SIZE).fill(null))
    this.flowCache = new Map()
    this.flowVersion = 0

    let totalDestructible = 0
    for (const raw of base.buildings) {
      const def = BUILDING_DEFS[raw.type]
      if (!def) continue
      const b = {
        id: raw.id || `b${this.nextEntityId++}`,
        type: raw.type,
        gx: raw.gx,
        gz: raw.gz,
        hp: def.hp,
        maxHp: def.hp,
        destroyed: false,
        cooldown: def.attackTicks ? Math.floor(def.attackTicks * 0.5) + this.rng.int(0, 10) : 0,
        targetId: null,
        revealed: def.category !== 'trap',
        rearmTicks: 0,
        aimAngle: 0,
        hitFlash: 0,
      }
      if (def.category !== 'decor' && def.category !== 'trap' && def.category !== 'wall') totalDestructible += 1
      this.buildings.push(b)
      for (let dz = 0; dz < def.h; dz++) {
        for (let dx = 0; dx < def.w; dx++) {
          const cx = b.gx + dx
          const cz = b.gz + dz
          if (cx >= 0 && cz >= 0 && cx < GRID_SIZE && cz < GRID_SIZE) {
            this.occupancy[cz][cx] = b.id
          }
        }
      }
    }

    this.troops = []
    this.stats = {
      totalDestructible,
      destroyedCount: 0,
      destructionPct: 0,
      townHallDown: false,
      stars: 0,
      troopsDeployed: 0,
      troopsLost: 0,
      damageDealt: 0,
      spellsCast: 0,
    }
    this._recalcStars()
  }

  get aliveBuildings() {
    return this.buildings.filter((b) => !b.destroyed)
  }

  get aliveTroops() {
    return this.troops.filter((t) => !t.dead)
  }

  get troopsRemaining() {
    let n = 0
    for (const id of TROOP_IDS) n += this.armyLeft[id] || 0
    return n
  }

  get spellsRemaining() {
    let n = 0
    for (const id of SPELL_IDS) n += this.armyLeft[id] || 0
    return n
  }

  get buildingById() {
    if (!this._bmap || this._bmapTick !== this.tick) {
      this._bmap = new Map(this.buildings.map((b) => [b.id, b]))
      this._bmapTick = this.tick
    }
    return this._bmap
  }

  get troopById() {
    if (!this._tmap || this._tmapTick !== this.tick) {
      this._tmap = new Map(this.troops.map((t) => [t.id, t]))
      this._tmapTick = this.tick
    }
    return this._tmap
  }

  emit(type, data = {}) {
    this.events.push({ type, tick: this.tick, ...data })
  }

  drainEvents() {
    const out = this.events
    this.events = []
    return out
  }

  deployTroop(kind, x, z, { record = true } = {}) {
    if (this.status !== 'fighting') return { ok: false, reason: 'Battle already ended' }
    const def = TROOP_DEFS[kind]
    if (!def || !TROOP_IDS.has(kind)) return { ok: false, reason: 'Unknown troop' }
    if ((this.armyLeft[kind] || 0) <= 0) return { ok: false, reason: `No ${def.name}s left` }
    if (!isDeploymentPoint(x, z)) return { ok: false, reason: 'Drop troops on the outer grass border!' }

    const half = GRID_SIZE / 2 - 0.12
    const tx = Math.max(-half, Math.min(half, Number(x) || 0))
    const tz = Math.max(-half, Math.min(half, Number(z) || 0))
    this.armyLeft[kind] -= 1
    const troop = {
      id: `t${this.nextEntityId++}`,
      kind,
      x: round3(tx),
      z: round3(tz),
      hp: def.hp,
      maxHp: def.hp,
      cooldown: 4,
      targetId: null,
      targetKind: null,
      stunTicks: 0,
      launchedTicks: 0,
      launchTotal: 24,
      facing: Math.atan2(-tz, -tx),
      walkPhase: this.rng() * Math.PI * 2,
      retargetIn: 0,
      dead: false,
      deathTick: 0,
      attackAnim: 0,
    }
    this.troops.push(troop)
    this.stats.troopsDeployed += 1
    if (record) this.actions.push({ tick: this.tick, type: 'deploy', kind, x: troop.x, z: troop.z })
    this.emit('deploy', { troopId: troop.id, kind, x: troop.x, z: troop.z })
    return { ok: true, troop }
  }

  castSpell(kind, x, z, { record = true } = {}) {
    if (this.status !== 'fighting') return { ok: false, reason: 'Battle already ended' }
    const def = SPELL_DEFS[kind]
    if (!def || !SPELL_IDS.has(kind)) return { ok: false, reason: 'Unknown spell' }
    if ((this.armyLeft[kind] || 0) <= 0) return { ok: false, reason: `No ${def.name}s left` }
    const half = GRID_SIZE / 2
    if (x < -half - 1 || x > half + 1 || z < -half - 1 || z > half + 1) {
      return { ok: false, reason: 'Cast inside the village!' }
    }
    const sx = round3(Math.max(-half, Math.min(half, Number(x) || 0)))
    const sz = round3(Math.max(-half, Math.min(half, Number(z) || 0)))
    this.armyLeft[kind] -= 1
    this.stats.spellsCast += 1
    if (record) this.actions.push({ tick: this.tick, type: 'spell', kind, x: sx, z: sz })

    if (kind === 'zap') {
      this._damageArea(sx, sz, def.radius, def.damage, 'troop', null)
      this.emit('zap', { x: sx, z: sz, radius: def.radius })
    } else if (kind === 'heal') {
      this.healZones.push({
        id: `h${this.nextEntityId++}`,
        x: sx,
        z: sz,
        radius: def.radius,
        ticksLeft: def.durationTicks,
        maxTicks: def.durationTicks,
      })
      this.emit('heal_spell', { x: sx, z: sz, radius: def.radius })
    }
    return { ok: true }
  }

  retreat() {
    if (this.status !== 'fighting') return
    this.actions.push({ tick: this.tick, type: 'retreat' })
    this._finish('retreat')
  }

  _buildingBox(b) {
    return buildingAABB(b.type, b.gx, b.gz)
  }

  _buildingCenter(b) {
    return buildingCenter(b.type, b.gx, b.gz)
  }

  _invalidateFlow() {
    this.flowVersion += 1
    this.flowCache.clear()
  }

  _removeBuildingFromOccupancy(b) {
    const def = BUILDING_DEFS[b.type]
    for (let dz = 0; dz < def.h; dz++) {
      for (let dx = 0; dx < def.w; dx++) {
        const cx = b.gx + dx
        const cz = b.gz + dz
        if (this.occupancy[cz]?.[cx] === b.id) this.occupancy[cz][cx] = null
      }
    }
  }

  _damageBuilding(b, amount, source = 'troop') {
    if (!b || b.destroyed || amount <= 0) return 0
    const def = BUILDING_DEFS[b.type]
    if (def.category === 'decor') return 0
    if (def.category === 'trap') b.revealed = true
    const before = b.hp
    b.hp = Math.max(0, round3(b.hp - amount))
    b.hitFlash = 5
    const dealt = before - b.hp
    if (source === 'troop' || source === 'spell') this.stats.damageDealt = round3(this.stats.damageDealt + dealt)
    if (b.hp <= 0) {
      b.destroyed = true
      b.targetId = null
      this._removeBuildingFromOccupancy(b)
      this._invalidateFlow()
      const c = this._buildingCenter(b)
      if (def.category !== 'trap' && def.category !== 'wall') {
        this.stats.destroyedCount += 1
      }
      if (b.type === 'town_hall') this.stats.townHallDown = true
      this._recalcStars()
      this.emit('building_destroyed', { buildingId: b.id, kind: b.type, x: c.x, z: c.z, trap: def.category === 'trap' })
      if (this.stats.destroyedCount >= this.stats.totalDestructible) {
        this._finish('cleared')
      }
    }
    return dealt
  }

  _damageTroop(t, amount, source = 'defense') {
    if (!t || t.dead || amount <= 0) return 0
    const before = t.hp
    t.hp = Math.max(0, round3(t.hp - amount))
    if (t.hp <= 0) {
      t.dead = true
      t.deathTick = this.tick
      this.stats.troopsLost += 1
      this.emit('troop_died', { troopId: t.id, kind: t.kind, x: t.x, z: t.z })
    }
    return before - t.hp
  }

  _damageArea(x, z, radius, damage, source = 'troop', wallbreakerSplash = null) {
    for (const b of this.buildings) {
      if (b.destroyed) continue
      const def = BUILDING_DEFS[b.type]
      if (def.category === 'decor') continue
      const box = this._buildingBox(b)
      const d = distToAABB(x, z, box)
      if (d <= radius) {
        let amt = damage
        if (wallbreakerSplash && def.category !== 'wall') amt = wallbreakerSplash
        this._damageBuilding(b, amt, source)
      }
    }
    if (source === 'defense' || source === 'spell_enemy') {
      for (const t of this.troops) {
        if (t.dead) continue
        const d = Math.hypot(t.x - x, t.z - z)
        if (d <= radius) this._damageTroop(t, damage, 'defense')
      }
    }
  }

  _recalcStars() {
    const pct = this.stats.totalDestructible > 0
      ? Math.round((this.stats.destroyedCount / this.stats.totalDestructible) * 100)
      : 0
    this.stats.destructionPct = pct
    let stars = 0
    if (pct >= 50) stars += 1
    if (this.stats.townHallDown) stars += 1
    if (this.stats.destroyedCount >= this.stats.totalDestructible && this.stats.totalDestructible > 0) stars += 1
    if (stars > this.stats.stars) {
      this.emit('star_earned', { stars, prev: this.stats.stars })
    }
    this.stats.stars = stars
  }

  _finish(reason) {
    if (this.status !== 'fighting') return
    this._recalcStars()
    this.status = 'ended'
    this.endReason = reason
    this.emit('battle_ended', { reason, stars: this.stats.stars, destructionPct: this.stats.destructionPct })
  }

  // --------------------------------------------------------------------------
  // Deterministic Dijkstra Flow Fields for Ground Pathing
  // --------------------------------------------------------------------------
  _getFlowField(targetId, range) {
    const key = `${targetId}|${range.toFixed(2)}`
    const cached = this.flowCache.get(key)
    if (cached) return cached

    const target = this.buildingById.get(targetId)
    const dist = new Int32Array(GRID_CELLS).fill(INF)
    if (!target || target.destroyed) return dist

    const box = this._buildingBox(target)
    const targetDef = BUILDING_DEFS[target.type]
    const heap = new MinHeap()
    const reach = range + 0.08

    for (let cz = 0; cz < GRID_SIZE; cz++) {
      for (let cx = 0; cx < GRID_SIZE; cx++) {
        const idx = cellIndex(cx, cz)
        const occId = this.occupancy[cz][cx]
        if (occId && occId !== targetId) {
          const occ = this.buildingById.get(occId)
          if (occ && !occ.destroyed && !['decor', 'trap'].includes(BUILDING_DEFS[occ.type].category)) continue
        }
        const p = cellCenter(idx)
        if (distToAABB(p.x, p.z, box) <= reach) {
          dist[idx] = 0
          heap.push(0, idx)
        }
      }
    }

    const dirs = [[0, -1], [1, 0], [0, 1], [-1, 0]]
    while (heap.size > 0) {
      const [cost, idx] = heap.pop()
      if (cost > dist[idx]) continue
      const cx = idx % GRID_SIZE
      const cz = Math.floor(idx / GRID_SIZE)
      for (const [dx, dz] of dirs) {
        const nx = cx + dx
        const nz = cz + dz
        if (nx < 0 || nz < 0 || nx >= GRID_SIZE || nz >= GRID_SIZE) continue
        const nIdx = cellIndex(nx, nz)
        const occId = this.occupancy[nz][nx]
        let stepCost = OPEN_COST
        if (occId && occId !== targetId) {
          const occ = this.buildingById.get(occId)
          if (occ && !occ.destroyed) {
            const occDef = BUILDING_DEFS[occ.type]
            if (occDef.category === 'wall') stepCost = WALL_COST
            else if (occDef.category !== 'decor' && occDef.category !== 'trap') continue
          }
        }
        const nextCost = cost + stepCost
        if (nextCost < dist[nIdx]) {
          dist[nIdx] = nextCost
          heap.push(nextCost, nIdx)
        }
      }
    }
    void targetDef
    this.flowCache.set(key, dist)
    return dist
  }

  _findBlockingWall(t, field) {
    const cx = Math.max(0, Math.min(GRID_SIZE - 1, Math.round(t.x + (GRID_SIZE - 1) / 2)))
    const cz = Math.max(0, Math.min(GRID_SIZE - 1, Math.round(t.z + (GRID_SIZE - 1) / 2)))
    const here = field[cellIndex(cx, cz)]
    const dirs = [[0, -1], [1, 0], [0, 1], [-1, 0]]
    let best = null
    let bestCost = here
    for (const [dx, dz] of dirs) {
      const nx = cx + dx
      const nz = cz + dz
      if (nx < 0 || nz < 0 || nx >= GRID_SIZE || nz >= GRID_SIZE) continue
      const c = field[cellIndex(nx, nz)]
      if (c < bestCost) {
        const occId = this.occupancy[nz][nx]
        const occ = occId ? this.buildingById.get(occId) : null
        if (occ && !occ.destroyed && BUILDING_DEFS[occ.type].category === 'wall') {
          best = occ
          bestCost = c
        } else {
          best = null
          bestCost = c
        }
      }
    }
    return best
  }

  // --------------------------------------------------------------------------
  // Target Selection
  // --------------------------------------------------------------------------
  _chooseBuildingTarget(t) {
    const def = TROOP_DEFS[t.kind]
    const alive = this.aliveBuildings.filter((b) => {
      const cat = BUILDING_DEFS[b.type].category
      return cat !== 'decor' && cat !== 'trap'
    })
    if (alive.length === 0) return null

    let candidates = alive
    if (def.role === 'defense') {
      const defs = alive.filter((b) => DEFENSE_TYPES.has(b.type))
      if (defs.length > 0) candidates = defs
      else {
        const nonWalls = alive.filter((b) => b.type !== 'wall')
        if (nonWalls.length > 0) candidates = nonWalls
      }
    } else if (def.role === 'wall') {
      const walls = alive.filter((b) => b.type === 'wall')
      if (walls.length > 0) candidates = walls
    } else if (def.role === 'nonwall') {
      const nonWalls = alive.filter((b) => b.type !== 'wall' && b.type !== 'cannon')
      if (nonWalls.length > 0) candidates = nonWalls
      else {
        const nonWallOnly = alive.filter((b) => b.type !== 'wall')
        if (nonWallOnly.length > 0) candidates = nonWallOnly
      }
    }

    let best = null
    let bestScore = Infinity
    for (const b of candidates) {
      const box = this._buildingBox(b)
      const d = def.flying
        ? Math.hypot(t.x - (box.minX + box.maxX) / 2, t.z - (box.minZ + box.maxZ) / 2)
        : distToAABB(t.x, t.z, box)
      const score = d + this.rng() * 0.0001
      if (score < bestScore) {
        bestScore = score
        best = b
      }
    }
    return best
  }

  _chooseDefenseTarget(b) {
    const def = BUILDING_DEFS[b.type]
    const c = this._buildingCenter(b)
    let best = null
    let bestD = Infinity
    for (const t of this.troops) {
      if (t.dead) continue
      const tDef = TROOP_DEFS[t.kind]
      if (def.targets === 'ground' && tDef.flying) continue
      if (def.targets === 'air' && !tDef.flying) continue
      const d = Math.hypot(t.x - c.x, t.z - c.z)
      if (d <= def.range && d < bestD) {
        bestD = d
        best = t
      }
    }
    return best
  }

  _spawnProjectile({ kind, sourceId, sourceTeam, targetId, targetKind, sx, sy, sz, tx, ty, tz, damage, splash = 0, splashRadius = 0, speed = 9, arc = 0.8 }) {
    const dist = Math.hypot(tx - sx, tz - sz, ty - sy)
    const duration = Math.max(4, Math.min(24, Math.round((dist / speed) * 30)))
    const p = {
      id: `p${this.nextEntityId++}`,
      kind,
      sourceId,
      sourceTeam,
      targetId,
      targetKind,
      sx: round3(sx),
      sy: round3(sy),
      sz: round3(sz),
      x: round3(sx),
      y: round3(sy),
      z: round3(sz),
      tx: round3(tx),
      ty: round3(ty),
      tz: round3(tz),
      t: 0,
      duration,
      arc,
      damage,
      splash,
      splashRadius,
      dead: false,
    }
    this.projectiles.push(p)
    this.emit('projectile_spawn', { projectile: { ...p } })
    return p
  }

  _updateProjectiles() {
    for (const p of this.projectiles) {
      if (p.dead) continue
      p.t += 1
      let tx = p.tx
      let ty = p.ty
      let tz = p.tz
      if (p.targetKind === 'troop') {
        const target = this.troopById.get(p.targetId)
        if (target && !target.dead) {
          tx = target.x
          tz = target.z
          const tDef = TROOP_DEFS[target.kind]
          ty = tDef.flying ? tDef.height : 0.45
          p.tx = round3(tx)
          p.ty = round3(ty)
          p.tz = round3(tz)
        }
      } else if (p.targetKind === 'building') {
        const target = this.buildingById.get(p.targetId)
        if (target && !target.destroyed) {
          const c = this._buildingCenter(target)
          tx = c.x
          tz = c.z
          p.tx = round3(tx)
          p.tz = round3(tz)
        }
      }
      const alpha = Math.min(1, p.t / p.duration)
      p.x = round3(p.sx + (tx - p.sx) * alpha)
      p.z = round3(p.sz + (tz - p.sz) * alpha)
      p.y = round3(p.sy + (ty - p.sy) * alpha + Math.sin(alpha * Math.PI) * p.arc)

      if (p.t >= p.duration) {
        p.dead = true
        if (p.sourceTeam === 'defense') {
          this._damageArea(tx, tz, Math.max(0.35, p.splashRadius || 0.35), p.damage, 'defense')
          if (p.splash > 0 && p.splashRadius > 0.5) {
            // Wizard splash hits both troops and buildings
            for (const t of this.troops) {
              if (t.dead) continue
              if (Math.hypot(t.x - tx, t.z - tz) <= p.splashRadius) {
                if (Math.hypot(t.x - tx, t.z - tz) > 0.35) this._damageTroop(t, p.splash, 'defense')
              }
            }
          }
        } else {
          const directTarget = p.targetKind === 'building'
            ? this.buildingById.get(p.targetId)
            : this.troopById.get(p.targetId)
          if (p.targetKind === 'building' && directTarget && !directTarget.destroyed) {
            if (distToAABB(tx, tz, this._buildingBox(directTarget)) <= 0.9) {
              this._damageBuilding(directTarget, p.damage, 'troop')
            }
          } else if (p.targetKind === 'troop' && directTarget && !directTarget.dead) {
            if (Math.hypot(directTarget.x - tx, directTarget.z - tz) <= 0.85) {
              this._damageTroop(directTarget, p.damage, 'troop')
            }
          }
          if (p.splash > 0 && p.splashRadius > 0) {
            for (const b of this.buildings) {
              if (b.destroyed || b.id === p.targetId) continue
              const def = BUILDING_DEFS[b.type]
              if (def.category === 'decor' || def.category === 'wall') continue
              if (distToAABB(tx, tz, this._buildingBox(b)) <= p.splashRadius) {
                this._damageBuilding(b, p.splash, 'troop')
              }
            }
          }
        }
        this.emit('projectile_hit', { id: p.id, kind: p.kind, sourceTeam: p.sourceTeam, x: tx, y: ty, z: tz, splashRadius: p.splashRadius })
      }
    }
    if (this.projectiles.length > 24 || this.tick % 30 === 0) {
      this.projectiles = this.projectiles.filter((p) => !p.dead)
    }
  }

  // --------------------------------------------------------------------------
  // Main Fixed-Step Update (30 Hz)
  // --------------------------------------------------------------------------
  step() {
    if (this.status !== 'fighting') return []
    this.tick += 1

    // 1. Heal zones
    for (const hz of this.healZones) {
      hz.ticksLeft -= 1
      const healAmt = SPELL_DEFS.heal.healPerSec * DT
      for (const t of this.troops) {
        if (t.dead) continue
        if (Math.hypot(t.x - hz.x, t.z - hz.z) <= hz.radius) {
          if (t.hp < t.maxHp) {
            t.hp = Math.min(t.maxHp, round3(t.hp + healAmt))
          }
        }
      }
    }
    this.healZones = this.healZones.filter((hz) => hz.ticksLeft > 0)

    // 2. Buildings / Defenses / Traps
    for (const b of this.buildings) {
      if (b.destroyed) continue
      if (b.hitFlash > 0) b.hitFlash -= 1
      const def = BUILDING_DEFS[b.type]
      const c = this._buildingCenter(b)

      if (b.type === 'spring_pad') {
        if (b.rearmTicks > 0) {
          b.rearmTicks -= 1
        } else {
          const victims = this.troops.filter((t) => !t.dead && !TROOP_DEFS[t.kind].flying && Math.hypot(t.x - c.x, t.z - c.z) <= 0.85)
          if (victims.length > 0) {
            b.revealed = true
            b.rearmTicks = def.rearmTicks
            let capacity = 2
            const flung = []
            victims.sort((a, z) => (TROOP_DEFS[a.kind].radius - TROOP_DEFS[z.kind].radius) || a.id.localeCompare(z.id))
            for (const v of victims) {
              const weight = v.kind === 'giant' ? 2 : 1
              if (weight > capacity) continue
              capacity -= weight
              v.launchedTicks = 24
              v.launchTotal = 24
              v.stunTicks = 36
              this._damageTroop(v, def.damage, 'trap')
              flung.push(v.id)
            }
            this.emit('spring_pad', { buildingId: b.id, x: c.x, z: c.z, troopIds: flung })
          }
        }
        continue
      }

      if (b.type === 'confetti_bomb') {
        const trigger = this.troops.some((t) => !t.dead && Math.hypot(t.x - c.x, t.z - c.z) <= 1.05)
        if (trigger) {
          b.revealed = true
          this._damageArea(c.x, c.z, def.radius, def.damage, 'defense')
          this._damageBuilding(b, 9999, 'trap_self')
          this.emit('confetti_bomb', { buildingId: b.id, x: c.x, z: c.z, radius: def.radius })
        }
        continue
      }

      if (!DEFENSE_TYPES.has(b.type)) continue
      if (b.cooldown > 0) b.cooldown -= 1
      let target = b.targetId ? this.troopById.get(b.targetId) : null
      if (target && (target.dead || Math.hypot(target.x - c.x, target.z - c.z) > def.range + 0.25)) {
        target = null
        b.targetId = null
      }
      if (!target) {
        target = this._chooseDefenseTarget(b)
        if (target) b.targetId = target.id
      }
      if (target) {
        const desired = Math.atan2(target.z - c.z, target.x - c.x)
        b.aimAngle = desired
        if (b.cooldown <= 0) {
          b.cooldown = def.attackTicks
          const ty = TROOP_DEFS[target.kind].flying ? TROOP_DEFS[target.kind].height : 0.45
          if (b.type === 'cannon') {
            this._spawnProjectile({
              kind: 'shell', sourceId: b.id, sourceTeam: 'defense', targetId: target.id, targetKind: 'troop',
              sx: c.x + Math.cos(b.aimAngle) * 0.35, sy: 0.72, sz: c.z + Math.sin(b.aimAngle) * 0.35,
              tx: target.x, ty: 0.35, tz: target.z,
              damage: def.damage, splash: 0, splashRadius: def.splash, speed: 7.5, arc: 1.4,
            })
          } else if (b.type === 'archer_tower') {
            this._spawnProjectile({
              kind: 'arrow', sourceId: b.id, sourceTeam: 'defense', targetId: target.id, targetKind: 'troop',
              sx: c.x, sy: 1.85, sz: c.z,
              tx: target.x, ty, tz: target.z,
              damage: def.damage, speed: 12, arc: 0.35,
            })
          } else if (b.type === 'wizard_tower') {
            this._spawnProjectile({
              kind: 'bolt', sourceId: b.id, sourceTeam: 'defense', targetId: target.id, targetKind: 'troop',
              sx: c.x, sy: 2.05, sz: c.z,
              tx: target.x, ty, tz: target.z,
              damage: def.damage, splash: def.damage * 0.5, splashRadius: def.splash, speed: 8.5, arc: 0.25,
            })
          } else if (b.type === 'air_rocket') {
            this._spawnProjectile({
              kind: 'rocket', sourceId: b.id, sourceTeam: 'defense', targetId: target.id, targetKind: 'troop',
              sx: c.x - 0.16, sy: 1.05, sz: c.z,
              tx: target.x, ty, tz: target.z,
              damage: def.damage, speed: 13, arc: 0.15,
            })
            this._spawnProjectile({
              kind: 'rocket', sourceId: b.id, sourceTeam: 'defense', targetId: target.id, targetKind: 'troop',
              sx: c.x + 0.16, sy: 1.05, sz: c.z,
              tx: target.x, ty: ty + 0.1, tz: target.z,
              damage: def.damage, speed: 13, arc: 0.25,
            })
          }
          this.emit('defense_fire', { buildingId: b.id, kind: b.type, x: c.x, z: c.z, targetId: target.id })
        }
      }
    }

    // 3. Troops
    for (const t of this.troops) {
      if (t.dead) continue
      if (t.attackAnim > 0) t.attackAnim -= 1
      if (t.launchedTicks > 0) {
        t.launchedTicks -= 1
        continue
      }
      if (t.stunTicks > 0) {
        t.stunTicks -= 1
        continue
      }
      const def = TROOP_DEFS[t.kind]

      if (t.kind === 'healer') {
        this._updateHealer(t, def)
        continue
      }

      if (t.retargetIn > 0) t.retargetIn -= 1
      let target = t.targetId ? this.buildingById.get(t.targetId) : null
      if (!target || target.destroyed || t.retargetIn <= 0) {
        const next = this._chooseBuildingTarget(t)
        if (next && next.id !== t.targetId) {
          t.targetId = next.id
          t.targetKind = 'building'
        }
        t.retargetIn = 15
        target = next
      }
      if (!target) continue

      const tBox = this._buildingBox(target)
      const dist = def.flying
        ? Math.hypot(t.x - (tBox.minX + tBox.maxX) / 2, t.z - (tBox.minZ + tBox.maxZ) / 2)
        : distToAABB(t.x, t.z, tBox)

      if (dist <= def.range + 0.05) {
        t.facing = Math.atan2((tBox.minZ + tBox.maxZ) / 2 - t.z, (tBox.minX + tBox.maxX) / 2 - t.x)
        if (t.cooldown > 0) t.cooldown -= 1
        if (t.cooldown <= 0) {
          t.cooldown = def.attackTicks
          t.attackAnim = 8
          this._performTroopAttack(t, target, def)
        }
        continue
      }

      // Move toward target
      if (def.flying) {
        const cx = (tBox.minX + tBox.maxX) / 2
        const cz = (tBox.minZ + tBox.maxZ) / 2
        const dx = cx - t.x
        const dz = cz - t.z
        const len = Math.hypot(dx, dz) || 1
        const stepLen = Math.min(len, def.speed * DT)
        t.x = round3(t.x + (dx / len) * stepLen)
        t.z = round3(t.z + (dz / len) * stepLen)
        t.facing = Math.atan2(dz, dx)
        t.walkPhase += DT * 9
      } else {
        this._moveGroundTroop(t, target, def)
      }
    }

    // 4. Gentle troop separation so squads spread out naturally
    const alive = this.aliveTroops
    for (let i = 0; i < alive.length; i++) {
      const a = alive[i]
      if (a.launchedTicks > 0 || a.stunTicks > 0) continue
      const aDef = TROOP_DEFS[a.kind]
      for (let j = i + 1; j < alive.length; j++) {
        const b = alive[j]
        if (b.launchedTicks > 0 || b.stunTicks > 0) continue
        const bDef = TROOP_DEFS[b.kind]
        if (aDef.flying !== bDef.flying) continue
        const dx = b.x - a.x
        const dz = b.z - a.z
        const minD = (aDef.radius + bDef.radius) * 0.82
        const d2 = dx * dx + dz * dz
        if (d2 > 0.0001 && d2 < minD * minD) {
          const d = Math.sqrt(d2)
          const push = (minD - d) * 0.22
          const nx = dx / d
          const nz = dz / d
          a.x = round3(a.x - nx * push)
          a.z = round3(a.z - nz * push)
          b.x = round3(b.x + nx * push)
          b.z = round3(b.z + nz * push)
        }
      }
    }

    // 5. Projectiles
    this._updateProjectiles()
    this.troops = this.troops.filter((t) => !t.dead || this.tick - t.deathTick < 20)

    // 6. End conditions
    if (this.tick >= MAX_BATTLE_TICKS) {
      this._finish('timeout')
    } else if (this.troopsDeployedAllOut() && this.aliveTroops.length === 0 && this.projectiles.every((p) => p.dead || p.sourceTeam === 'defense')) {
      this._finish('wiped')
    }
    return this.drainEvents()
  }

  troopsDeployedAllOut() {
    return this.troopsRemaining === 0 && this.spellsRemaining === 0
  }

  _moveGroundTroop(t, target, def) {
    const field = this._getFlowField(target.id, def.range)
    const cx = Math.max(0, Math.min(GRID_SIZE - 1, Math.round(t.x + (GRID_SIZE - 1) / 2)))
    const cz = Math.max(0, Math.min(GRID_SIZE - 1, Math.round(t.z + (GRID_SIZE - 1) / 2)))
    const hereIdx = cellIndex(cx, cz)
    const hereCost = field[hereIdx]

    let bestIdx = hereIdx
    let bestCost = hereCost
    let bestDot = -Infinity
    const tCenter = this._buildingCenter(target)
    const dirs = [[0, -1], [1, 0], [0, 1], [-1, 0]]
    for (const [dx, dz] of dirs) {
      const nx = cx + dx
      const nz = cz + dz
      if (nx < 0 || nz < 0 || nx >= GRID_SIZE || nz >= GRID_SIZE) continue
      const nIdx = cellIndex(nx, nz)
      const c = field[nIdx]
      if (c >= bestCost) continue
      const p = cellCenter(nIdx)
      const toTargetX = tCenter.x - t.x
      const toTargetZ = tCenter.z - t.z
      const tl = Math.hypot(toTargetX, toTargetZ) || 1
      const dot = (dx * toTargetX + dz * toTargetZ) / tl
      if (c < bestCost || dot > bestDot) {
        bestCost = c
        bestIdx = nIdx
        bestDot = dot
      }
    }

    // Check if stepping onto bestIdx means attacking a wall first
    const bx = bestIdx % GRID_SIZE
    const bz = Math.floor(bestIdx / GRID_SIZE)
    const occId = this.occupancy[bz]?.[bx]
    const occ = occId ? this.buildingById.get(occId) : null
    if (occ && !occ.destroyed && BUILDING_DEFS[occ.type].category === 'wall' && bestIdx !== hereIdx) {
      const wallBox = this._buildingBox(occ)
      const wallDist = distToAABB(t.x, t.z, wallBox)
      if (wallDist <= def.range + 0.05) {
        t.facing = Math.atan2((wallBox.minZ + wallBox.maxZ) / 2 - t.z, (wallBox.minX + wallBox.maxX) / 2 - t.x)
        if (t.cooldown > 0) t.cooldown -= 1
        if (t.cooldown <= 0) {
          t.cooldown = def.attackTicks
          t.attackAnim = 8
          this._performTroopAttack(t, occ, def)
        }
        return
      }
    }

    let goalX
    let goalZ
    if (bestIdx === hereIdx && hereCost === 0) {
      const box = this._buildingBox(target)
      goalX = Math.max(box.minX, Math.min(box.maxX, t.x))
      goalZ = Math.max(box.minZ, Math.min(box.maxZ, t.z))
      if (Math.hypot(goalX - t.x, goalZ - t.z) < 0.01) {
        goalX = (box.minX + box.maxX) / 2
        goalZ = (box.minZ + box.maxZ) / 2
      }
    } else if (bestIdx === hereIdx) {
      // Local minimum (e.g. boxed in by buildings): find adjacent blocking wall or attack target
      const blocker = this._findBlockingWall(t, field)
      if (blocker) {
        const wb = this._buildingBox(blocker)
        const wd = distToAABB(t.x, t.z, wb)
        if (wd <= def.range + 0.1) {
          t.facing = Math.atan2((wb.minZ + wb.maxZ) / 2 - t.z, (wb.minX + wb.maxX) / 2 - t.x)
          if (t.cooldown > 0) t.cooldown -= 1
          if (t.cooldown <= 0) {
            t.cooldown = def.attackTicks
            t.attackAnim = 8
            this._performTroopAttack(t, blocker, def)
          }
          return
        }
        goalX = (wb.minX + wb.maxX) / 2
        goalZ = (wb.minZ + wb.maxZ) / 2
      } else {
        goalX = tCenter.x
        goalZ = tCenter.z
      }
    } else {
      const p = cellCenter(bestIdx)
      goalX = p.x
      goalZ = p.z
    }

    const dx = goalX - t.x
    const dz = goalZ - t.z
    const len = Math.hypot(dx, dz)
    if (len > 0.01) {
      const stepLen = Math.min(len, def.speed * DT)
      t.x = round3(t.x + (dx / len) * stepLen)
      t.z = round3(t.z + (dz / len) * stepLen)
      t.facing = Math.atan2(dz, dx)
      t.walkPhase += DT * (6 + def.speed * 3)
    }
  }

  _performTroopAttack(t, target, def) {
    const c = this._buildingCenter(target)
    if (t.kind === 'wallbreaker') {
      const isWall = target.type === 'wall'
      this._damageBuilding(target, def.damage, 'troop')
      if (def.splash > 0) {
        for (const b of this.buildings) {
          if (b.destroyed || b.id === target.id) continue
          const bDef = BUILDING_DEFS[b.type]
          if (bDef.category === 'decor' || bDef.category === 'trap') continue
          if (distToAABB(c.x, c.z, this._buildingBox(b)) <= def.splashRadius) {
            this._damageBuilding(b, isWall ? def.splash : def.damage * 0.4, 'troop')
          }
        }
      }
      t.dead = true
      t.deathTick = this.tick
      t.suicide = true
      this.stats.troopsLost += 1
      this.emit('wallbreaker_boom', { troopId: t.id, x: t.x, z: t.z, targetId: target.id })
      return
    }

    if (t.kind === 'archer') {
      const box = this._buildingBox(target)
      const tx = Math.max(box.minX, Math.min(box.maxX, t.x))
      const tz = Math.max(box.minZ, Math.min(box.maxZ, t.z))
      this._spawnProjectile({
        kind: 'arrow', sourceId: t.id, sourceTeam: 'troop', targetId: target.id, targetKind: 'building',
        sx: t.x, sy: 0.75, sz: t.z, tx, ty: 0.65, tz,
        damage: def.damage, speed: 11, arc: 0.55,
      })
    } else if (t.kind === 'dragon') {
      this._spawnProjectile({
        kind: 'fire', sourceId: t.id, sourceTeam: 'troop', targetId: target.id, targetKind: 'building',
        sx: t.x + Math.cos(t.facing) * 0.35, sy: 1.55, sz: t.z + Math.sin(t.facing) * 0.35,
        tx: c.x, ty: 0.85, tz: c.z,
        damage: def.damage, splash: def.splash, splashRadius: def.splashRadius, speed: 8.5, arc: 0.2,
      })
    } else {
      this._damageBuilding(target, def.damage, 'troop')
      this.emit('melee_hit', { troopId: t.id, kind: t.kind, x: c.x, z: t.z })
    }
  }

  _updateHealer(t, def) {
    const groundAllies = this.troops.filter((a) => !a.dead && !TROOP_DEFS[a.kind].flying && a.hp < a.maxHp)
    let patient = null
    let worstRatio = 1
    let bestD = Infinity
    for (const a of groundAllies) {
      const ratio = a.hp / a.maxHp
      const d = Math.hypot(a.x - t.x, a.z - t.z)
      if (ratio < worstRatio - 0.02 || (Math.abs(ratio - worstRatio) <= 0.02 && d < bestD)) {
        worstRatio = ratio
        bestD = d
        patient = a
      }
    }
    if (!patient) {
      const anyGround = this.troops.filter((a) => !a.dead && !TROOP_DEFS[a.kind].flying)
      let bd = Infinity
      for (const a of anyGround) {
        const d = Math.hypot(a.x - t.x, a.z - t.z)
        if (d < bd) {
          bd = d
          patient = a
        }
      }
    }
    if (!patient) return

    const dx = patient.x - t.x
    const dz = patient.z - t.z
    const d = Math.hypot(dx, dz)
    if (d > def.range * 0.85) {
      const step = Math.min(d, def.speed * DT)
      t.x = round3(t.x + (dx / (d || 1)) * step)
      t.z = round3(t.z + (dz / (d || 1)) * step)
    }
    t.facing = Math.atan2(dz, dx)
    t.walkPhase += DT * 8
    if (d <= def.range) {
      if (t.cooldown > 0) t.cooldown -= 1
      if (t.cooldown <= 0 && patient.hp < patient.maxHp) {
        t.cooldown = def.attackTicks
        patient.hp = Math.min(patient.maxHp, round3(patient.hp + def.heal))
        t.attackAnim = 8
        this.emit('heal_pulse', { healerId: t.id, targetId: patient.id, x: patient.x, z: patient.z, amount: def.heal })
      }
    }
  }

  runUntilEnd(maxTicks = MAX_BATTLE_TICKS) {
    while (this.status === 'fighting' && this.tick < maxTicks) {
      this.step()
    }
    if (this.status === 'fighting') this._finish('timeout')
    return this.getSummary()
  }

  getSummary() {
    return {
      baseId: this.baseId,
      baseName: this.baseName,
      seed: this.seed,
      ticks: this.tick,
      seconds: Math.round((this.tick * DT) * 10) / 10,
      status: this.status,
      endReason: this.endReason,
      stars: this.stats.stars,
      destructionPct: this.stats.destructionPct,
      townHallDown: this.stats.townHallDown,
      destroyedCount: this.stats.destroyedCount,
      totalDestructible: this.stats.totalDestructible,
      troopsDeployed: this.stats.troopsDeployed,
      troopsLost: this.stats.troopsLost,
      damageDealt: this.stats.damageDealt,
      spellsCast: this.stats.spellsCast,
    }
  }

  getReplay() {
    return {
      v: 1,
      baseId: this.baseId,
      baseName: this.baseName,
      theme: this.theme,
      seed: this.seed,
      army: { ...this.initialArmy },
      actions: this.actions.map((a) => ({ ...a })),
    }
  }

  hashState() {
    const parts = [
      this.tick,
      this.status,
      this.endReason,
      this.stats.stars,
      this.stats.destructionPct,
      this.stats.destroyedCount,
    ]
    for (const b of this.buildings) parts.push(`${b.id}:${b.hp}:${b.destroyed ? 1 : 0}`)
    for (const t of this.troops) parts.push(`${t.id}:${t.kind}:${t.x.toFixed(3)}:${t.z.toFixed(3)}:${t.hp}`)
    for (const p of this.projectiles) parts.push(`${p.id}:${p.x}:${p.y}:${p.z}:${p.dead ? 1 : 0}`)
    return parts.join('|')
  }
}

export function runReplay(replay, baseResolver = null) {
  const base = typeof baseResolver === 'function'
    ? baseResolver(replay.baseId)
    : replay.base && Array.isArray(replay.base.buildings)
      ? replay.base
      : null
  if (!base) throw new Error(`Replay base not found: ${replay.baseId}`)
  const sim = new ClashSim({ base, army: replay.army, seed: replay.seed })
  const actions = [...(replay.actions || [])].sort((a, b) => a.tick - b.tick)
  let cursor = 0
  const maxTick = actions.length > 0 ? Math.max(MAX_BATTLE_TICKS, actions[actions.length - 1].tick + 600) : MAX_BATTLE_TICKS
  while (sim.status === 'fighting' && sim.tick <= maxTick) {
    while (cursor < actions.length && actions[cursor].tick === sim.tick) {
      const act = actions[cursor]
      if (act.type === 'deploy') sim.deployTroop(act.kind, act.x, act.z, { record: false })
      else if (act.type === 'spell') sim.castSpell(act.kind, act.x, act.z, { record: false })
      else if (act.type === 'retreat') sim.retreat()
      cursor += 1
    }
    if (sim.status !== 'fighting') break
    sim.step()
  }
  if (sim.status === 'fighting') sim.runUntilEnd()
  return sim
}

/**
 * Headless scripted raid helper used by campaign verification & AI difficulty tuning.
 * Strategy: Wall Breakers on the weakest wall side -> Giants at nearest defense ->
 * Brawlers & Archers behind -> Dragons on the flank -> Healers over ground push ->
 * Zaps on clustered Wizard Towers / Town Hall -> Heal Ring on the main push.
 */
export function runScriptedRaid({ base, army = DEFAULT_ARMY, seed = 42, style = 'balanced' } = {}) {
  const sim = new ClashSim({ base, army, seed })
  const live = base.buildings.filter((b) => BUILDING_DEFS[b.type].category !== 'decor' && BUILDING_DEFS[b.type].category !== 'trap')
  if (live.length === 0) {
    sim.runUntilEnd()
    return sim
  }

  let minX = 99, maxX = -99, minZ = 99, maxZ = -99
  for (const b of live) {
    minX = Math.min(minX, b.gx)
    maxX = Math.max(maxX, b.gx + (BUILDING_DEFS[b.type].w || 1) - 1)
    minZ = Math.min(minZ, b.gz)
    maxZ = Math.max(maxZ, b.gz + (BUILDING_DEFS[b.type].h || 1) - 1)
  }
  const cx = (minX + maxX) / 2 - 7.5
  const cz = (minZ + maxZ) / 2 - 7.5
  const wallCount = base.buildings.filter((b) => b.type === 'wall').length

  // Choose attack side with fewest walls near edge
  const sides = [
    { name: 'north', x: cx, z: -7.55, dx: 0, dz: 1, edge: minZ },
    { name: 'south', x: cx, z: 7.55, dx: 0, dz: -1, edge: 15 - maxZ },
    { name: 'west', x: -7.55, z: cz, dx: 1, dz: 0, edge: minX },
    { name: 'east', x: 7.55, z: cz, dx: -1, dz: 0, edge: 15 - maxX },
  ]
  sides.sort((a, b) => a.edge - b.edge)
  const main = sides[0]
  const flank = sides[1]

  const deploy = (kind, side, offset = 0, delay = 0) => {
    if (sim.armyLeft[kind] <= 0) return false
    const px = side.x + (side.dz !== 0 ? offset : 0)
    const pz = side.z + (side.dx !== 0 ? offset : 0)
    const res = sim.deployTroop(kind, Math.max(-7.85, Math.min(7.85, px)), Math.max(-7.85, Math.min(7.85, pz)))
    if (res.ok && delay > 0) {
      for (let i = 0; i < delay && sim.status === 'fighting'; i++) sim.step()
    }
    return res.ok
  }

  const tickAt = (targetTick) => {
    while (sim.tick < targetTick && sim.status === 'fighting') sim.step()
  }

  // Phase 1: Wall breakers toward nearest wall cluster
  if (wallCount > 0) {
    const wbCount = Math.min(sim.armyLeft.wallbreaker, style === 'air' ? 1 : 3)
    for (let i = 0; i < wbCount; i++) {
      deploy('wallbreaker', main, (i - 1) * 0.7, 12)
    }
  }

  tickAt(40)

  // Phase 2: Giants tank, then Brawlers + Archers
  const giantCount = sim.armyLeft.giant
  for (let i = 0; i < giantCount; i++) deploy('giant', main, (i - (giantCount - 1) / 2) * 1.1, 10)
  tickAt(sim.tick + 20)
  const brawlerCount = sim.armyLeft.brawler
  for (let i = 0; i < brawlerCount; i++) deploy('brawler', main, ((i % 4) - 1.5) * 0.8, 6)
  const archerCount = sim.armyLeft.archer
  for (let i = 0; i < archerCount; i++) deploy('archer', main, ((i % 3) - 1) * 1.1, 8)

  // Phase 3: Healers + Dragons
  tickAt(sim.tick + 15)
  const healerCount = sim.armyLeft.healer
  for (let i = 0; i < healerCount; i++) deploy('healer', main, i === 0 ? -1.5 : 1.5, 10)
  const dragonCount = sim.armyLeft.dragon
  for (let i = 0; i < dragonCount; i++) deploy('dragon', style === 'air' ? main : flank, (i - (dragonCount - 1) / 2) * 1.4, 18)

  // Phase 4: Spells on high-value clusters
  const th = base.buildings.find((b) => b.type === 'town_hall')
  const wiz = base.buildings.filter((b) => b.type === 'wizard_tower')
  const zapTargets = [...wiz]
  if (th) {
    const tc = buildingCenter('town_hall', th.gx, th.gz)
    zapTargets.push({ x: tc.x, z: tc.z })
  }
  const zapCount = sim.armyLeft.zap
  for (let i = 0; i < zapCount; i++) {
    const zt = zapTargets[i % Math.max(1, zapTargets.length)]
    if (!zt) break
    const pos = zt.gx != null ? buildingCenter(zt.type, zt.gx, zt.gz) : zt
    sim.castSpell('zap', pos.x, pos.z)
    tickAt(sim.tick + 12)
  }
  const healCount = sim.armyLeft.heal
  for (let i = 0; i < healCount; i++) {
    const gx = main.x + main.dx * (3.5 + i)
    const gz = main.z + main.dz * (3.5 + i)
    sim.castSpell('heal', Math.max(-6, Math.min(6, gx)), Math.max(-6, Math.min(6, gz)))
  }

  // Cleanup wave if anything remains in hand
  for (const kind of ['wallbreaker', 'giant', 'brawler', 'archer', 'dragon', 'healer']) {
    const rem = sim.armyLeft[kind]
    for (let i = 0; i < rem && sim.status === 'fighting'; i++) deploy(kind, main, (i - 1) * 0.9, 8)
  }
  const zapRem = sim.armyLeft.zap
  for (let i = 0; i < zapRem && sim.status === 'fighting'; i++) {
    const alive = sim.buildings.find((b) => !b.destroyed && BUILDING_DEFS[b.type].category !== 'decor' && BUILDING_DEFS[b.type].category !== 'trap')
    if (!alive) break
    const pos = buildingCenter(alive.type, alive.gx, alive.gz)
    sim.castSpell('zap', pos.x, pos.z)
    tickAt(sim.tick + 10)
  }

  sim.runUntilEnd()
  return sim
}

export { DEFAULT_ARMY }
