// @ts-check
const Autobase = require('autobase')
const b4a = require('b4a')
const BlindPairing = require('blind-pairing')
const HyperDB = require('hyperdb')
const ReadyResource = require('ready-resource')
const z32 = require('z32')

const ChatDispatch = require('../spec/dispatch')
const ChatDb = require('../spec/db')

class ChatRoom extends ReadyResource {
  constructor(store, swarm, invite) {
    super()

    this.store = store
    this.swarm = swarm
    this.invite = invite

    this.pairing = new BlindPairing(swarm)

    /** @type {{ add(name: string, handler: (data: any, context: { view: any, base: any, node: any }) => Promise<void>): void, dispatch(value: any, context: { view: any, base: any, node: any }): Promise<void> }} */
    this.router = new ChatDispatch.Router()
    this._setupRouter()

    this.localBase = Autobase.getLocalCore(this.store)
    this.base = null
    this.pairMember = null
    this._abortPairing = null // set while waiting for an invite to be accepted
  }

  // True once this store has created or joined a room. Autobase records the room
  // in the local core's user data at boot ('autobase/local' for the creator,
  // 'referrer' for a joiner; autobase lib/boot.js), even before the first message.
  // An empty local core is not enough: a joiner who never wrote has one too.
  static async hasRoom(store) {
    const local = Autobase.getLocalCore(store)
    await local.ready()
    try {
      const referrer = await local.getUserData('referrer')
      const own = await local.getUserData('autobase/local')
      return !!(referrer || own)
    } finally {
      await local.close()
    }
  }

  async _open() {
    await this.localBase.ready()
    const localKey = this.localBase.key
    const isEmpty = this.localBase.length === 0

    let key
    let encryptionKey
    if (isEmpty && this.invite) {
      /** @type {any} */
      let candidate = null
      try {
        /** @type {{ key: Uint8Array, encryptionKey: Uint8Array }} */
        const res = await new Promise((resolve, reject) => {
          this._abortPairing = reject
          candidate = this.pairing.addCandidate({
            invite: z32.decode(this.invite),
            userData: localKey,
            onadd: resolve
          })
        })
        key = res.key
        encryptionKey = res.encryptionKey
      } catch (err) {
        // Cancelled. ready-resource skips _close() when _open() throws, so clean up here.
        await candidate?.close().catch(() => {})
        await this.localBase.close()
        await this.pairing.close()
        throw err
      } finally {
        this._abortPairing = null
      }
    }

    // if base is not initialized, key and encryptionKey must be provided
    // if base is already initialized in this store namespace, key and encryptionKey can be omitted
    await this.localBase.close()
    this.base = new Autobase(this.store, key, {
      encrypt: true,
      encryptionKey,
      open: this._openBase.bind(this),
      close: this._closeBase.bind(this),
      apply: this._applyBase.bind(this)
    })

    /** @type {Promise<void>} */
    const writablePromise = new Promise((resolve) => {
      this.base.on('update', () => {
        if (this.base.writable) resolve()
        if (!this.base._interrupting) this.emit('update')
      })
    })
    await this.base.ready()
    this.swarm.join(this.base.discoveryKey)
    if (!this.base.writable) await writablePromise

    this.view.core.download({ start: 0, end: -1 })

    this.pairMember = this.pairing.addMember({
      discoveryKey: this.base.discoveryKey,
      onadd: async (/** @type {any} */ request) => {
        const inv = await this.view.findOne('@knothole/invites', { id: request.inviteId })
        if (!inv) return
        request.open(inv.publicKey)
        await this.addWriter(request.userData)
        request.confirm({
          key: this.base.key,
          encryptionKey: this.base.encryptionKey
        })
      }
    })
  }

  // Stop waiting for an invite to be accepted; ready() then rejects with this error.
  cancelPairing() {
    if (!this._abortPairing) return false
    const err = Object.assign(new Error('Joining was cancelled'), { code: 'PAIRING_CANCELLED' })
    this._abortPairing(err)
    return true
  }

  async _close() {
    await this.pairMember?.close()
    await this.base?.close()
    await this.localBase.close()
    await this.pairing.close()
  }

  _openBase(store) {
    return HyperDB.bee(store.get('view'), ChatDb, { extension: false, autoUpdate: true })
  }

  async _closeBase(view) {
    await view.close()
  }

  async _applyBase(nodes, view, base) {
    for (const node of nodes) {
      await this.router.dispatch(node.value, { view, base, node })
    }
    await view.flush()
  }

  _setupRouter() {
    this.router.add('@knothole/add-writer', async (data, context) => {
      await context.base.addWriter(data.key)
    })
    this.router.add('@knothole/add-invite', async (data, context) => {
      await context.view.insert('@knothole/invites', data)
    })
    this.router.add('@knothole/add-message', async (data, context) => {
      await context.view.insert('@knothole/messages', data)
    })
    this.router.add('@knothole/set-room-info', async (data, context) => {
      await context.view.insert('@knothole/room-info', data)
    })
    this.router.add('@knothole/set-member', async (data, context) => {
      // Only a writer may describe itself: drop records naming another writer.
      if (!b4a.equals(data.writerKey, context.node.from.key)) return
      await context.view.insert('@knothole/members', data)
    })
  }

  /** @type {HyperDB} */
  get view() {
    return this.base.view
  }

  async getInvite() {
    const existing = await this.view.findOne('@knothole/invites', {})
    if (existing) {
      return z32.encode(existing.invite)
    }
    const { id, invite, publicKey, expires } = BlindPairing.createInvite(this.base.key)
    await this.base.append(
      ChatDispatch.encode('@knothole/add-invite', { id, invite, publicKey, expires })
    )
    return z32.encode(invite)
  }

  // Hex key of this device's writer core; the UI uses it to tell its own messages apart.
  get writerKey() {
    return b4a.toString(this.base.local.key, 'hex')
  }

  // Pull what connected peers have into the view (e.g. the room name, right after joining).
  async update() {
    await this.base.update()
  }

  /** This device's Autobase writer core; peers holding its blocks is what "sent" means. */
  get localCore() {
    return this.base.local
  }

  async getMembers() {
    return await this.view.find('@knothole/members', {}).toArray()
  }

  /** @param {{ swarmKey: Uint8Array, name: string, sticker: string | null, color: string | null }} member */
  async setMember({ swarmKey, name, sticker, color }) {
    const writerKey = this.base.local.key
    const existing = await this.view.get('@knothole/members', { writerKey })
    if (
      existing &&
      b4a.equals(existing.swarmKey, swarmKey) &&
      existing.name === name &&
      (existing.sticker ?? null) === sticker &&
      (existing.color ?? null) === color
    ) {
      return
    }
    await this.base.append(
      ChatDispatch.encode('@knothole/set-member', {
        writerKey,
        swarmKey,
        name,
        sticker: sticker ?? undefined,
        color: color ?? undefined
      })
    )
  }

  async getRoomName() {
    // get() is an exact-key lookup; find()/findOne() take a range and ignore { id }.
    const info = await this.view.get('@knothole/room-info', { id: 0 })
    return info ? info.name : null
  }

  async setRoomName(name) {
    await this.base.append(ChatDispatch.encode('@knothole/set-room-info', { id: 0, name }))
  }

  async addWriter(key) {
    await this.base.append(
      ChatDispatch.encode('@knothole/add-writer', { key: b4a.isBuffer(key) ? key : b4a.from(key) })
    )
  }

  /**
   * The whole history, oldest first by the sender's clock (`info.at`). The collection is
   * keyed by a random id, so a `limit` here would pick an arbitrary subset, not the newest.
   */
  async getMessages() {
    const messages = await this.view.find('@knothole/messages').toArray()
    return messages.sort(
      (a, b) => (a.info?.at ?? 0) - (b.info?.at ?? 0) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
    )
  }

  /**
   * Appends to this device's local core, which works with no peers at all: that is the queue.
   * @returns {Promise<{ id: string, seq: number }>} seq = local core length after the append,
   *   so the message is held by a peer once its contiguous length reaches seq.
   */
  async addMessage(text, info) {
    const id = Math.random().toString(16).slice(2)
    const seq = await this.base.append(
      ChatDispatch.encode('@knothole/add-message', { id, text, info })
    )
    return { id, seq }
  }
}

module.exports = ChatRoom
