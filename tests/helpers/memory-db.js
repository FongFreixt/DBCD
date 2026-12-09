export function createMemoryDb() {
  let tables = new Map()
  let nextId = 1
  let failingCollection = null

  const clone = value => structuredClone(value)
  const rows = name => {
    if (!tables.has(name)) tables.set(name, new Map())
    return tables.get(name)
  }
  const maybeFail = name => {
    if (failingCollection !== name) return
    failingCollection = null
    throw new Error(`Injected ${name} write failure`)
  }

  return {
    async get(name, id) { return clone(rows(name).get(id) ?? null) },
    async find(name, query = {}) {
      return [...rows(name).values()]
        .filter(row => Object.entries(query).every(([key, value]) => row[key] === value))
        .map(clone)
    },
    async insert(name, record) {
      maybeFail(name)
      const row = clone({ ...record, _id: record._id ?? `id_${nextId++}` })
      if (rows(name).has(row._id)) throw new Error(`Duplicate ${name} id ${row._id}`)
      rows(name).set(row._id, row)
      return clone(row)
    },
    async update(name, id, changes) {
      maybeFail(name)
      const previous = rows(name).get(id)
      if (!previous) throw new Error(`Missing ${name} id ${id}`)
      const row = clone({ ...previous, ...changes, _id: id })
      rows(name).set(id, row)
      return clone(row)
    },
    async delete(name, id) {
      maybeFail(name)
      rows(name).delete(id)
    },
    failNext(name) { failingCollection = name },
    async transaction(callback) {
      const savedTables = clone(tables)
      const savedNextId = nextId
      try { return await callback(this) }
      catch (error) {
        tables = savedTables
        nextId = savedNextId
        throw error
      }
    }
  }
}
