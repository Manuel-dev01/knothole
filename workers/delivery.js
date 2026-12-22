// @ts-check
// Queued → sent for messages this device wrote.
//
// A message is appended to this device's Autobase writer core at local length `seq`
// (the length after the append). It is "sent" once any peer holds the first `seq` blocks:
// some peer's remoteContiguousLength >= seq. Hypercore keeps the highest such value any
// peer reported as a header hint that survives restarts (core.remoteContiguousLength).
//
// Delivery time = when we learn a peer holds it − when it was written. Both are this
// device's clock, so no clock sync is involved; for a message written offline the time
// includes the wait. Records live in a small local file (not replicated), so messages
// sent before a restart don't show as queued again.

/** @typedef {import('../shared/protocol').Delivery} DeliveryStatus */

/**
 * @typedef {object} Tracked
 * @property {number} seq local core length after the append
 * @property {number} sentAt ms since epoch, this device's clock
 * @property {boolean} sent
 * @property {number | null} deliveredAt null if sent but the moment is unknown
 */

class Delivery {
  /**
   * @param {{ records?: Record<string, Tracked>, onsave?: (records: Record<string, Tracked>) => void }} [opts]
   */
  constructor({ records = {}, onsave = () => {} } = {}) {
    /** @type {Map<string, Tracked>} */
    this.records = new Map(Object.entries(records))
    this.onsave = onsave
  }

  /**
   * @param {string} id
   * @param {number} seq
   * @param {number} sentAt
   */
  track(id, seq, sentAt) {
    this.records.set(id, { seq, sentAt, sent: false, deliveredAt: null })
    this._save()
  }

  get queued() {
    let n = 0
    for (const r of this.records.values()) if (!r.sent) n++
    return n
  }

  /**
   * Mark everything a peer holds as sent.
   * @param {number} held highest contiguous length any peer holds of our core
   * @param {{ now?: number, timeKnown?: boolean }} [opts] timeKnown=false at boot, when the
   *   hint may predate this run and the real moment is unknown
   * @returns {number} how many changed
   */
  update(held, { now = Date.now(), timeKnown = true } = {}) {
    let changed = 0
    for (const r of this.records.values()) {
      if (r.sent || r.seq > held) continue
      r.sent = true
      r.deliveredAt = timeKnown ? now : null
      changed++
    }
    if (changed) this._save()
    return changed
  }

  /**
   * @param {string} id
   * @returns {DeliveryStatus | null} null for messages this device didn't track
   */
  status(id) {
    const r = this.records.get(id)
    if (!r) return null
    if (!r.sent) return { state: 'queued', ms: null }
    return {
      state: 'sent',
      ms: r.deliveredAt === null ? null : Math.max(0, r.deliveredAt - r.sentAt)
    }
  }

  toJSON() {
    return Object.fromEntries(this.records)
  }

  _save() {
    this.onsave(this.toJSON())
  }
}

/**
 * Highest contiguous length of `core` that any peer holds, now or as last reported.
 * @param {any} core hypercore session
 */
function heldByPeers(core) {
  let held = core.remoteContiguousLength || 0
  for (const peer of core.peers) held = Math.max(held, peer.remoteContiguousLength || 0)
  return held
}

module.exports = { Delivery, heldByPeers }
