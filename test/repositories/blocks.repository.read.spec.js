import { expect } from 'chai'
import { Prisma } from '@prisma/client'
import { getBlocksRepository } from '../../src/repositories/blocks.repository'
import { rawBlockToEntity } from '../../src/converters/blocks.converters'

const nodeBlock = {
  number: 3,
  hash: `0x${'bb'.repeat(32)}`,
  timestamp: 10,
  transactions: [`0x${'cc'.repeat(32)}`],
  uncles: [],
  _received: 11
}

const asStoredBy = entity => ({
  ...entity,
  baseFeePerGas: entity.baseFeePerGas === undefined ? null : new Prisma.Decimal(entity.baseFeePerGas)
})

const repositoryHolding = stored => {
  const selectColumns = ({ select }) => select
    ? Object.fromEntries(Object.keys(select).map(column => [column, stored[column]]))
    : stored
  return getBlocksRepository({
    block: {
      findFirst: async query => selectColumns(query),
      findMany: async query => [selectColumns(query)]
    }
  })
}

describe('# blocks.repository reads', () => {
  for (const block of [{ ...nodeBlock, baseFeePerGas: '0x3e8' }, nodeBlock]) {
    const repository = repositoryHolding(asStoredBy(rawBlockToEntity(block)))

    for (const fields of [['number', 'baseFeePerGas'], ['timestamp', 'transactions']]) {
      it(`returns only the requested fields (${fields}), each as a whole read gives it (base fee ${block.baseFeePerGas || 'none'})`, async () => {
        const wholeBlock = await repository.findOne({})
        const projection = Object.fromEntries(fields.map(field => [field, 1]))
        const requested = Object.fromEntries(fields.map(field => [field, wholeBlock[field]]))

        expect(await repository.find({}, projection)).to.deep.equal([requested])
        expect(await repository.findOne({}, { projection, sort: { number: -1 } })).to.deep.equal(requested)
      })
    }
  }
})
