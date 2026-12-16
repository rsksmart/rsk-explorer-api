import { expect } from 'chai'
import { rawTxToEntity, transactionEntityToRaw, rawReceiptToEntity } from '../../src/converters/tx.converters'
import { Prisma } from '@prisma/client'

const typedFields = ['chainId', 'maxFeePerGas', 'maxPriorityFeePerGas', 'yParity', 'accessList']
const orNull = value => value === undefined ? null : value
const decimal = value => value === undefined ? null : new Prisma.Decimal(value)
const readBack = entity => transactionEntityToRaw({
  ...entity,
  chainId: decimal(entity.chainId),
  maxFeePerGas: decimal(entity.maxFeePerGas),
  maxPriorityFeePerGas: decimal(entity.maxPriorityFeePerGas),
  yParity: orNull(entity.yParity),
  accessList: orNull(entity.accessList)
})

const pad = (hex, size) => `0x${hex.padStart(size, '0')}`

// each tx type with the fields the node returns for it
const legacyTx = {
  type: '0x0',
  hash: pad('7a00', 64),
  nonce: '0x0',
  blockHash: pad('b1', 64),
  blockNumber: '0x1',
  transactionIndex: '0x0',
  from: pad('f00', 40),
  to: pad('70', 40),
  gas: '0x7530',
  gasPrice: '0x3b9aca00',
  value: '0x1',
  input: '0x',
  v: '0x65',
  r: '0x1',
  s: '0x2'
}
const accessListTx = {
  ...legacyTx,
  type: '0x1',
  hash: pad('7a01', 64),
  v: '0x1',
  chainId: '0x21',
  accessList: [{ address: legacyTx.to, storageKeys: [pad('1', 64)] }],
  yParity: '0x1'
}
const dynamicFeeTx = {
  ...accessListTx,
  type: '0x2',
  hash: pad('7a02', 64),
  accessList: [],
  maxPriorityFeePerGas: '0x3e8',
  maxFeePerGas: '0x3b9aca00'
}
const nodeTxs = [legacyTx, accessListTx, dynamicFeeTx]

const nodeReceipt = {
  transactionHash: dynamicFeeTx.hash,
  transactionIndex: 0,
  blockHash: dynamicFeeTx.blockHash,
  blockNumber: 3,
  cumulativeGasUsed: 21000,
  gasUsed: 21000,
  contractAddress: null,
  logs: [],
  from: dynamicFeeTx.from,
  to: dynamicFeeTx.to,
  status: '0x1',
  logsBloom: '0x00',
  type: '0x2',
  effectiveGasPrice: '0x3b9aca00'
}

describe('tx.converters', () => {
  describe('rawTxToEntity', () => {
    it('stores chainId and fee caps as decimal strings, yParity as a number and accessList as the node\'s array', () => {
      expect(rawTxToEntity(dynamicFeeTx)).to.deep.include({
        chainId: '33',
        maxFeePerGas: '1000000000',
        maxPriorityFeePerGas: '1000',
        yParity: 1,
        accessList: []
      })
      expect(rawTxToEntity(accessListTx).accessList).to.deep.equal(accessListTx.accessList)
    })

    it('leaves a legacy transaction\'s typed fields out, so their columns stay SQL NULL', () => {
      const legacy = rawTxToEntity(legacyTx)

      for (const field of typedFields) expect(legacy[field], field).to.equal(undefined)
    })

    it('saves a legacy transaction read back from the database with no access list, never the JSON null', () => {
      expect(rawTxToEntity(readBack(rawTxToEntity(legacyTx))).accessList).to.equal(undefined)
    })
  })

  describe('transactionEntityToRaw', () => {
    for (const nodeTx of nodeTxs) {
      it(`gives back a stored type ${nodeTx.type} transaction's typed fields as the node's text, null where the node has none`, () => {
        const read = readBack(rawTxToEntity(nodeTx))

        for (const field of typedFields) expect(read[field], field).to.deep.equal(field in nodeTx ? nodeTx[field] : null)
      })
    }

    it('leaves accessList out of a row read without it, as a legacy API fields projection does', () => {
      expect(transactionEntityToRaw({ hash: legacyTx.hash }).accessList).to.equal(undefined)
    })
  })

  describe('rawReceiptToEntity', () => {
    it('keeps only the receipt columns, so a key the node adds never reaches receipt.create', () => {
      const entity = rawReceiptToEntity({ ...nodeReceipt, futureKeyA: '0x1' })

      expect(entity).to.deep.equal({ ...nodeReceipt, logs: '[]' })
    })
  })
})
