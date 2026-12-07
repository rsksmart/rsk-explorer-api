import { expect } from 'chai'
import { rawTxToEntity, transactionEntityToRaw, rawReceiptToEntity } from '../../src/converters/tx.converters'
import { asStoredRow } from './utils/asStoredRow'

const txHash = `0x${'aa'.repeat(32)}`
const account = `0x${'11'.repeat(20)}`
const typedFields = ['chainId', 'maxFeePerGas', 'maxPriorityFeePerGas', 'yParity', 'accessList']

const legacyTx = {
  hash: txHash,
  type: '0x0',
  nonce: 2,
  from: account,
  to: `0x${'22'.repeat(20)}`,
  gasPrice: '0x3b9aca00',
  v: '0x65',
  r: '0x01',
  s: '0x02',
  receipt: {}
}

const typedTx = {
  ...legacyTx,
  type: '0x2',
  v: '0x1',
  chainId: '0x21',
  maxFeePerGas: '0x3b9aca00',
  maxPriorityFeePerGas: '0x3b9ac9ff',
  yParity: '0x1',
  accessList: [{ address: account, storageKeys: [`0x${'00'.repeat(31)}01`] }]
}

const accessListTx = {
  ...legacyTx,
  type: '0x1',
  v: '0x0',
  chainId: '0x21',
  yParity: '0x0',
  accessList: typedTx.accessList
}

const setCodeTx = {
  ...typedTx,
  type: '0x4',
  accessList: [],
  authorizationList: [{ chainId: '0x21', address: account, nonce: '0x0', yParity: '0x0', r: '0x01', s: '0x02' }]
}

const nodeReceipt = {
  transactionHash: txHash,
  transactionIndex: 0,
  blockHash: `0x${'bb'.repeat(32)}`,
  blockNumber: 3,
  cumulativeGasUsed: 21000,
  gasUsed: 21000,
  contractAddress: null,
  logs: [],
  from: account,
  to: `0x${'22'.repeat(20)}`,
  status: '0x1',
  logsBloom: '0x00',
  type: '0x2',
  effectiveGasPrice: '0x3b9aca00'
}

describe('tx.converters', () => {
  describe('rawTxToEntity', () => {
    it('keeps a typed transaction\'s chainId, fee caps and yParity as the node\'s hex and its accessList as JSON text, and leaves them unset on a legacy one', () => {
      const typed = rawTxToEntity(typedTx)
      const legacy = rawTxToEntity(legacyTx)

      expect(typed).to.include({
        chainId: '0x21',
        maxFeePerGas: '0x3b9aca00',
        maxPriorityFeePerGas: '0x3b9ac9ff',
        yParity: '0x1',
        accessList: JSON.stringify(typedTx.accessList)
      })
      for (const field of typedFields) expect(legacy[field], field).to.equal(undefined)
    })
  })

  describe('transactionEntityToRaw', () => {
    for (const nodeTx of [legacyTx, accessListTx, typedTx, setCodeTx]) {
      it(`gives back a saved type ${nodeTx.type} transaction's typed fields as the node returned them, null where the node has none`, () => {
        const read = transactionEntityToRaw(asStoredRow(rawTxToEntity(nodeTx)))

        for (const field of typedFields) expect(read[field], field).to.deep.equal(field in nodeTx ? nodeTx[field] : null)
      })
    }

    it('saves a legacy transaction read back from the database with no access list, not the text null', () => {
      const reread = transactionEntityToRaw(asStoredRow(rawTxToEntity(legacyTx)))
      expect(asStoredRow(rawTxToEntity(reread)).accessList).to.equal(null)
    })

    it('leaves accessList out of a row read without it, as a legacy API fields projection does', () => {
      expect(transactionEntityToRaw({ hash: txHash }).accessList).to.equal(undefined)
    })
  })

  describe('rawReceiptToEntity', () => {
    it('keeps only the receipt columns, so a key the node adds never reaches receipt.create', () => {
      const entity = rawReceiptToEntity({ ...nodeReceipt, futureKeyA: '0x1' })

      expect(entity).to.deep.equal({ ...nodeReceipt, logs: '[]' })
    })
  })
})
