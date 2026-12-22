const Hyperschema = require('hyperschema')
const HyperdbBuilder = require('hyperdb/builder')
const Hyperdispatch = require('hyperdispatch')

const SCHEMA_DIR = './spec/schema'
const DB_DIR = './spec/db'
const DISPATCH_DIR = './spec/dispatch'

const hyperSchema = Hyperschema.from(SCHEMA_DIR)
const schema = hyperSchema.namespace('knothole')
schema.register({
  name: 'writer',
  fields: [{ name: 'key', type: 'buffer', required: true }]
})
schema.register({
  name: 'invite',
  fields: [
    { name: 'id', type: 'buffer', required: true },
    { name: 'invite', type: 'buffer', required: true },
    { name: 'publicKey', type: 'buffer', required: true },
    { name: 'expires', type: 'int', required: true }
  ]
})
schema.register({
  name: 'message',
  fields: [
    { name: 'id', type: 'string', required: true },
    { name: 'text', type: 'string', required: true },
    { name: 'info', type: 'json' }
  ]
})
// The room's display name: a single record (id 0). Any member may rename it.
schema.register({
  name: 'room-info',
  fields: [
    { name: 'id', type: 'uint', required: true },
    { name: 'name', type: 'string', required: true }
  ]
})
// A member's profile and swarm key. writerKey must equal the Autobase writer that
// appended it (checked in apply), so nobody can write another member's record.
schema.register({
  name: 'member',
  fields: [
    { name: 'writerKey', type: 'buffer', required: true },
    { name: 'swarmKey', type: 'buffer', required: true },
    { name: 'name', type: 'string', required: true },
    { name: 'sticker', type: 'string' },
    { name: 'color', type: 'string' }
  ]
})
Hyperschema.toDisk(hyperSchema)

const hyperdb = HyperdbBuilder.from(SCHEMA_DIR, DB_DIR)
const db = hyperdb.namespace('knothole')
db.collections.register({
  name: 'invites',
  schema: '@knothole/invite',
  key: ['id']
})
db.collections.register({
  name: 'messages',
  schema: '@knothole/message',
  key: ['id']
})
db.collections.register({
  name: 'room-info',
  schema: '@knothole/room-info',
  key: ['id']
})
db.collections.register({
  name: 'members',
  schema: '@knothole/member',
  key: ['writerKey']
})
HyperdbBuilder.toDisk(hyperdb)

const hyperdispatch = Hyperdispatch.from(SCHEMA_DIR, DISPATCH_DIR, { offset: 0 })
const dispatch = hyperdispatch.namespace('knothole')
dispatch.register({ name: 'add-writer', requestType: '@knothole/writer' })
dispatch.register({ name: 'add-invite', requestType: '@knothole/invite' })
dispatch.register({ name: 'add-message', requestType: '@knothole/message' })
dispatch.register({ name: 'set-room-info', requestType: '@knothole/room-info' })
dispatch.register({ name: 'set-member', requestType: '@knothole/member' })
Hyperdispatch.toDisk(hyperdispatch)
