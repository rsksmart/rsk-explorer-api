import { expect } from 'chai'
import { rawBlockToEntity, blockEntityToRaw } from '../../src/converters/blocks.converters'
import { asStoredRow } from './utils/asStoredRow'

const nodeBlock = { number: 3, hash: `0x${'bb'.repeat(32)}`, transactions: [], uncles: [] }

describe('blocks.converters', () => {
  describe('rawBlockToEntity', () => {
    it('keeps the node\'s baseFeePerGas as given', () => {
      const entity = rawBlockToEntity({ ...nodeBlock, baseFeePerGas: '0x3e8' })

      expect(entity.baseFeePerGas).to.equal('0x3e8')
    })
  })

  describe('blockEntityToRaw', () => {
    for (const block of [{ ...nodeBlock, baseFeePerGas: '0x3e8' }, nodeBlock]) {
      it(`gives back a saved block's baseFeePerGas as the node returned it (${block.baseFeePerGas || 'none'})`, () => {
        const read = blockEntityToRaw(asStoredRow(rawBlockToEntity(block)))

        expect(read.baseFeePerGas).to.equal('baseFeePerGas' in block ? block.baseFeePerGas : null)
      })
    }
  })
})
