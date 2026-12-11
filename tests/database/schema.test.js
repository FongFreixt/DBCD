import { describe, expect, it } from 'vitest'
import fs from 'node:fs'

const directory = 'uniCloud-alipay/database'
const collections = [
  'mahjong_players', 'mahjong_games', 'mahjong_game_players',
  'mahjong_rounds', 'mahjong_actions', 'mahjong_hands',
  'mahjong_settlements', 'mahjong_player_stats',
  'mahjong_recommendations', 'mahjong_settings'
]
const schema = name => JSON.parse(fs.readFileSync(`${directory}/${name}.schema.json`, 'utf8'))
const indexes = name => JSON.parse(fs.readFileSync(`${directory}/${name}.index.json`, 'utf8'))
const keyNames = index => index.MgoKeySchema.MgoIndexKeys.map(key => key.Name)

describe('uniCloud database contract', () => {
  it('declares every top-level field written by the online room service', () => {
    const fields = {
      mahjong_rooms: ['_id', 'hostUid', 'baseScore', 'seats', 'state', 'actionIds', 'lastActiveAt', 'botDueAt'],
      mahjong_room_members: ['_id', 'roomCode', 'uid', 'seat'],
      mahjong_room_events: ['_id', 'events'],
      mahjong_room_limits: ['_id', 'uid', 'command', 'count', 'resetAt']
    }
    for (const [name, expected] of Object.entries(fields)) {
      const definition = schema(name)
      expect(Object.keys(definition.properties)).toEqual(expect.arrayContaining(expected))
      expect(definition.permission).toEqual({ read: false, create: false, update: false, delete: false })
    }
    expect(schema('mahjong_rooms').properties.baseScore.bsonType).toBe('int')
    expect(schema('mahjong_rooms').properties.state.bsonType).toBe('object')
  })
  it('keeps device session secrets inaccessible to ClientDB and indexes uid', () => {
    const definition = schema('mahjong_device_sessions')
    expect(definition.required).toEqual(expect.arrayContaining(['uid', 'secret_hash', 'created_at', 'last_used_at']))
    expect(definition.permission).toEqual({ read: false, create: false, update: false, delete: false })
    expect(definition.properties.secret_hash.bsonType).toBe('string')
    expect(definition.properties.revoked_at.bsonType).toBe('timestamp')
    expect(indexes('mahjong_device_sessions').some(index =>
      keyNames(index).includes('uid') && index.MgoKeySchema.MgoIsUnique === false
    )).toBe(true)
  })

  it('keeps friends and room invites server-only with required indexes', () => {
    const friendsSchema = schema('mahjong_friends')
    expect(friendsSchema.permission).toEqual({ read: false, create: false, update: false, delete: false })
    expect(friendsSchema.required).toEqual(expect.arrayContaining(['pair_key', 'users', 'requester_uid', 'recipient_uid', 'status']))
    expect(indexes('mahjong_friends').some(index => index.MgoKeySchema.MgoIsUnique && keyNames(index).includes('pair_key'))).toBe(true)
    expect(indexes('mahjong_friends').some(index => keyNames(index)[0] === 'users')).toBe(true)

    const invitesSchema = schema('mahjong_room_invites')
    expect(invitesSchema.permission).toEqual({ read: false, create: false, update: false, delete: false })
    expect(invitesSchema.required).toEqual(expect.arrayContaining(['room_code', 'from_uid', 'to_uid', 'status', 'expires_at']))
    expect(indexes('mahjong_room_invites').some(index => keyNames(index)[0] === 'to_uid')).toBe(true)
  })

  it.each(collections)('%s avoids cross-collection lookups in client permissions', name => {
    const permissions = schema(name).permission
    for (const value of Object.values(permissions)) {
      if (value !== false) expect(value).not.toContain('get(')
    }
  })

  it('restricts direct Uni-ID profile reads to the owner', () => {
    expect(schema('uni-id-users').permission.read).toBe('doc._id == auth.uid')
  })

  it.each(collections)('%s has ownership, timestamps, and explicit permissions', name => {
    const definition = schema(name)
    expect(definition.bsonType).toBe('object')
    expect(definition.properties.owner_id.forceDefaultValue).toEqual({ $env: 'uid' })
    expect(definition.properties.created_at.bsonType).toBe('timestamp')
    expect(definition.properties.updated_at.bsonType).toBe('timestamp')
    expect(definition.permission).toEqual(expect.objectContaining({
      read: expect.any(String), create: expect.anything(),
      update: expect.anything(), delete: expect.anything()
    }))
  })

  it('restricts games to bloody battle in the first release', () => {
    expect(schema('mahjong_games').properties.game_mode.enum).toEqual(['bloody_battle'])
  })

  it('records wall exhaustion as a scoring event', () => {
    expect(schema('mahjong_actions').properties.action_type.enum).toContain('wall_draw')
  })

  it.each(collections)('%s uses supported uniCloud field types and arrayType', name => {
    const allowed = ['bool', 'string', 'int', 'double', 'object', 'array', 'timestamp', 'date', 'file']
    for (const field of Object.values(schema(name).properties)) {
      expect(allowed).toContain(field.bsonType)
      expect(field).not.toHaveProperty('items')
      if (field.bsonType === 'array') expect(allowed).toContain(field.arrayType)
    }
  })

  it('requires settlement score components', () => {
    expect(schema('mahjong_settlements').required).toEqual(
      expect.arrayContaining(['auto_score', 'final_score', 'total_fan', 'multiplier'])
    )
  })

  it('stores unbounded score values as decimal strings and does not define a fan cap', () => {
    const game = schema('mahjong_games')
    const settlement = schema('mahjong_settlements')
    expect(game.properties).not.toHaveProperty('max_fan')
    expect(game.properties.heavenly_excludes_add_ons.bsonType).toBe('bool')
    for (const field of ['auto_score', 'final_score', 'multiplier', 'total_fan']) {
      expect(settlement.properties[field].bsonType).toBe('string')
    }
    expect(schema('mahjong_game_players').properties.final_score.bsonType).toBe('string')
    expect(schema('mahjong_player_stats').properties.total_score.bsonType).toBe('string')
  })

  it('represents each required business entity and relationship', () => {
    const fields = {
      mahjong_players: ['nickname', 'avatar_url'],
      mahjong_games: ['game_mode', 'status', 'base_score', 'heavenly_excludes_add_ons', 'participant_ids', 'active_round_id'],
      mahjong_game_players: ['game_id', 'player_id', 'seat', 'initial_score', 'final_score'],
      mahjong_rounds: ['game_id', 'dealer_player_id', 'missing_suits', 'status', 'started_at', 'ended_at', 'version', 'action_sequence'],
      mahjong_actions: ['game_id', 'round_id', 'sequence', 'action_type', 'player_id', 'tile', 'tiles', 'melds', 'is_undone', 'previous_tiles', 'score_event'],
      mahjong_hands: ['game_id', 'round_id', 'player_id', 'tiles', 'version'],
      mahjong_settlements: ['game_id', 'round_id', 'player_id', 'win_type', 'base_pattern', 'root_count', 'add_on_fan', 'total_fan', 'multiplier', 'auto_score', 'final_score'],
      mahjong_player_stats: ['player_id', 'total_rounds', 'wins', 'first_places', 'self_draws', 'discards', 'total_score', 'best_streak'],
      mahjong_recommendations: ['game_id', 'round_id', 'player_id', 'situation', 'candidates', 'source'],
      mahjong_settings: ['default_rules', 'recommendation_weights', 'ai_config']
    }
    for (const [name, requiredFields] of Object.entries(fields)) {
      expect(Object.keys(schema(name).properties)).toEqual(expect.arrayContaining(requiredFields))
    }
  })

  it.each(['mahjong_games', 'mahjong_game_players', 'mahjong_rounds', 'mahjong_actions', 'mahjong_hands', 'mahjong_settlements', 'mahjong_player_stats'])(
    '%s denies direct client writes', name => {
      expect(schema(name).permission).toEqual(expect.objectContaining({
        create: false, update: false, delete: false
      }))
    }
  )

  it('limits direct client reads to the owner', () => {
    for (const name of collections) expect(schema(name).permission.read).toBe('doc.owner_id == auth.uid')
  })

  it('makes action sequence, hand player, and game player unique within their parents', () => {
    for (const [name, fields] of [
      ['mahjong_actions', ['round_id', 'sequence']],
      ['mahjong_hands', ['round_id', 'player_id']],
      ['mahjong_game_players', ['game_id', 'player_id']]
    ]) {
      expect(indexes(name).some(index => index.MgoKeySchema.MgoIsUnique &&
        JSON.stringify(keyNames(index)) === JSON.stringify(fields))).toBe(true)
    }
  })

  it('keeps invite digests and login attempt counters inaccessible to clients', () => {
    for (const name of ['mahjong_invites', 'mahjong_invite_attempts', 'mahjong_registration_invites', 'mahjong_username_claims']) {
      const definition = schema(name)
      expect(definition.permission).toEqual({ read: false, create: false, update: false, delete: false })
    }
    expect(schema('mahjong_invites').required).toEqual(
      expect.arrayContaining(['uid', 'code_hash', 'display_name', 'enabled', 'created_at'])
    )
    expect(schema('mahjong_invite_attempts').required).toEqual(
      expect.arrayContaining(['window_started_at', 'attempt_count', 'updated_at'])
    )
    expect(schema('uni-id-users').properties.mahjong_account.permission.write).toBe(false)
    expect(schema('uni-id-users').properties.profile_initialized.permission.write).toBe(false)
  })

  it('uniquely indexes invite digests and UIDs', () => {
    const inviteIndexes = indexes('mahjong_invites')
    for (const field of ['code_hash', 'uid']) {
      expect(inviteIndexes.some(index => index.MgoKeySchema.MgoIsUnique && keyNames(index).includes(field))).toBe(true)
    }
  })

  it.each(collections)('%s indexes its owner', name => {
    expect(indexes(name).some(index => keyNames(index)[0] === 'owner_id')).toBe(true)
  })

  it('indexes game, round, status, and time queries', () => {
    for (const name of ['mahjong_game_players', 'mahjong_rounds', 'mahjong_actions', 'mahjong_hands', 'mahjong_settlements', 'mahjong_recommendations']) {
      expect(indexes(name).some(index => keyNames(index)[0] === 'game_id')).toBe(true)
    }
    for (const name of ['mahjong_actions', 'mahjong_hands', 'mahjong_settlements', 'mahjong_recommendations']) {
      expect(indexes(name).some(index => keyNames(index)[0] === 'round_id')).toBe(true)
    }
    for (const name of ['mahjong_games', 'mahjong_rounds']) {
      expect(indexes(name).some(index => keyNames(index).includes('status'))).toBe(true)
    }
    for (const name of collections) {
      expect(indexes(name).some(index => keyNames(index).includes('created_at'))).toBe(true)
    }
  })
})
