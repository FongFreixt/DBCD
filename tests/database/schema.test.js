import { describe, expect, it } from 'vitest'
import fs from 'node:fs'

const directory = 'uniCloud-aliyun/database'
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
      expect.arrayContaining(['auto_score', 'adjustment', 'final_score'])
    )
  })

  it('represents each required business entity and relationship', () => {
    const fields = {
      mahjong_players: ['nickname', 'avatar_url'],
      mahjong_games: ['game_mode', 'status', 'base_score', 'max_fan', 'participant_ids'],
      mahjong_game_players: ['game_id', 'player_id', 'seat', 'initial_score', 'final_score'],
      mahjong_rounds: ['game_id', 'dealer_player_id', 'missing_suits', 'status', 'started_at', 'ended_at'],
      mahjong_actions: ['game_id', 'round_id', 'sequence', 'action_type', 'player_id', 'tile', 'is_undone'],
      mahjong_hands: ['game_id', 'round_id', 'player_id', 'tiles', 'version'],
      mahjong_settlements: ['game_id', 'round_id', 'player_id', 'win_type', 'fan_types', 'auto_score', 'adjustment', 'final_score'],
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

  it('uses game membership for participant reads', () => {
    expect(schema('mahjong_games').permission.read).toContain('auth.uid in doc.participant_ids')
    for (const name of ['mahjong_game_players', 'mahjong_rounds', 'mahjong_actions', 'mahjong_hands', 'mahjong_settlements', 'mahjong_recommendations']) {
      const read = schema(name).permission.read
      expect(read).toContain('doc.owner_id == auth.uid')
      expect(read).toContain('get(`database.mahjong_games.${doc.game_id}`)')
      expect(read).toContain('participant_ids')
    }
    for (const name of ['mahjong_players', 'mahjong_settings', 'mahjong_player_stats']) {
      expect(schema(name).permission.read).toBe('doc.owner_id == auth.uid')
    }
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
