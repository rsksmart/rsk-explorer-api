import { expect } from 'chai'
import { rawBlockToEntity, blockEntityToRaw } from '../../src/converters/blocks.converters'
import { Prisma } from '@prisma/client'

const nodeBlock = { number: 3, hash: `0x${'bb'.repeat(32)}`, transactions: [], uncles: [] }

describe('blocks.converters', () => {
  describe('rawBlockToEntity', () => {
    it('stores the node\'s baseFeePerGas as a decimal string', () => {
      const entity = rawBlockToEntity({ ...nodeBlock, baseFeePerGas: '0x3e8' })

      expect(entity.baseFeePerGas).to.equal('1000')
    })
  })

  describe('blockEntityToRaw', () => {
    for (const block of [{ ...nodeBlock, baseFeePerGas: '0x3e8' }, nodeBlock]) {
      it(`gives back a stored block's baseFeePerGas as the node's text (${block.baseFeePerGas || 'none'})`, () => {
        const entity = rawBlockToEntity(block)
        const read = blockEntityToRaw({ ...entity, baseFeePerGas: entity.baseFeePerGas === undefined ? null : new Prisma.Decimal(entity.baseFeePerGas) })

        expect(read.baseFeePerGas).to.equal('baseFeePerGas' in block ? block.baseFeePerGas : null)
      })
    }
  })
})
