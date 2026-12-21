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
HyperdbBuilder.toDisk(hyperdb)

const hyperdispatch = Hyperdispatch.from(SCHEMA_DIR, DISPATCH_DIR, { offset: 0 })
const dispatch = hyperdispatch.namespace('knothole')
dispatch.register({ name: 'add-writer', requestType: '@knothole/writer' })
dispatch.register({ name: 'add-invite', requestType: '@knothole/invite' })
dispatch.register({ name: 'add-message', requestType: '@knothole/message' })
Hyperdispatch.toDisk(hyperdispatch)
