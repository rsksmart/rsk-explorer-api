import { expect } from 'chai'
import { rawBlockToEntity } from '../../src/converters/blocks.converters'

describe('blocks.converters', () => {
  describe('rawBlockToEntity', () => {
    it('keeps the node\'s baseFeePerGas as given', () => {
      const entity = rawBlockToEntity({ number: 3, hash: `0x${'bb'.repeat(32)}`, baseFeePerGas: '0x3e8', transactions: [], uncles: [] })

      expect(entity.baseFeePerGas).to.equal('0x3e8')
    })
  })
})
