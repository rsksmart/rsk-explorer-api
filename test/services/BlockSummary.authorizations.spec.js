import { expect } from 'chai'
import sinon from 'sinon'
import { BlockSummary } from '../../src/services/classes/BlockSummary'
import { BlockAddresses } from '../../src/services/classes/BlockAddresses'
import { summaryRepository, txRepository } from '../../src/repositories'
import { account, authorization } from './signedAuthorizations'

const initConfig = { net: { id: '33' } }
const pad = (hex, size) => `0x${hex.padStart(size, '0')}`
const hashes = [pad('7a06', 64), pad('7a07', 64)]
const block = { number: 7, hash: pad('b107', 64), timestamp: 1000, gasLimit: 6800000, miner: pad('beef01', 40), transactions: hashes }
const authority = account(0x11)
const tuple = authorization(authority, { to: pad('c0de01', 40) })
const txs = {
  [hashes[0]]: { hash: hashes[0], blockHash: block.hash, input: '0x' },
  [hashes[1]]: { hash: hashes[1], blockHash: block.hash, input: '0x', chainId: '0x21', authorizationList: [tuple] }
}

const nod3 = {
  trace: { block: async () => [] },
  batchRequest: async commands => commands.map(([method, hash]) => method === 'eth.getTransactionByHash' ? txs[hash] : { transactionHash: hash }),
  eth: { getBlock: async () => ({ ...block }), getCode: async () => '0x' }
}

describe('# BlockSummary creating its txs', function () {
  afterEach(() => sinon.restore())

  it('gives each tx its own authorization rows', async () => {
    const summary = new BlockSummary(block.number, { nod3, initConfig })

    const created = await summary.createTxs(block, new BlockAddresses(block, { nod3, initConfig }))

    expect(created.map(tx => tx.authorizations.map(row => row.transactionHash))).to.deep.equal([[], [hashes[1]]])
  })

  it('gives every tx the block\'s recovered authorities whose code at the block end is empty or a delegation, without the unrecoverable ones', async () => {
    const delegated = account(0x22)
    const withContractCode = account(0x33)
    const code = { [delegated.address]: `0xef0100${'c0de01'.padStart(40, '0')}`, [withContractCode.address]: '0x6080604052' }
    const unrecoverable = { ...tuple, s: `0x${'f'.repeat(64)}` }
    const list = [tuple, unrecoverable, authorization(delegated, { to: pad('c0de01', 40) }), authorization(withContractCode, { to: pad('c0de01', 40) })]
    const blockTxs = { ...txs, [hashes[1]]: { ...txs[hashes[1]], authorizationList: list } }
    const batchRequest = async commands => commands.map(([method, hash]) => method === 'eth.getTransactionByHash' ? blockTxs[hash] : { transactionHash: hash })
    const blockNode = { ...nod3, batchRequest, eth: { ...nod3.eth, getCode: async address => code[address] || '0x' } }
    const summary = new BlockSummary(block.number, { nod3: blockNode, initConfig })

    const created = await summary.createTxs(block, new BlockAddresses(block, { nod3: blockNode, initConfig }))

    const kept = [authority.address, delegated.address]
    expect(created.map(tx => [...tx.blockAuthorities])).to.deep.equal([kept, kept])
  })

  it('adds each recovered authority to the block\'s own addresses, the ones it saves', async () => {
    sinon.stub(summaryRepository, 'find').resolves([])
    const summary = new BlockSummary(block.number, { nod3, initConfig })
    const addresses = await summary.getAddresses()

    await summary.createTxs(block, addresses)

    expect(addresses.list().map(({ address }) => address)).to.deep.equal([block.miner, authority.address])
  })

  it('keeps the rows of a list longer than the block gas limit allows, and warns through its own logger', async () => {
    const smallBlock = { ...block, gasLimit: 25000 }
    const longListTxs = { ...txs, [hashes[1]]: { ...txs[hashes[1]], authorizationList: [tuple, tuple] } }
    const smallNode = {
      ...nod3,
      batchRequest: async commands => commands.map(([method, hash]) => method === 'eth.getTransactionByHash' ? longListTxs[hash] : { transactionHash: hash }),
      eth: { ...nod3.eth, getBlock: async () => ({ ...smallBlock }) }
    }
    const log = { warn: sinon.spy(), debug () {}, info () {}, error () {}, trace () {} }
    const summary = new BlockSummary(smallBlock.number, { nod3: smallNode, initConfig, log })

    const created = await summary.createTxs(smallBlock, new BlockAddresses(smallBlock, { nod3: smallNode, initConfig }))

    expect(created[1].authorizations).to.have.length(2)
    expect(log.warn.callCount).to.equal(1)
  })
})

describe('# BlockSummary loading a stored block', function () {
  afterEach(() => sinon.restore())

  it('gives each stored tx its own stored authorization rows, read once by the block\'s tx hashes', async () => {
    const storedRow = index => ({ transactionHash: hashes[1], index, blockNumber: block.number, transactionIndex: 1, authority: null, authorityCode: null, status: null })
    sinon.stub(summaryRepository, 'findOne').resolves({ data: { block, transactions: hashes.map(hash => ({ hash })), events: [] } })
    const findAuthorizations = sinon.stub(txRepository, 'findAuthorizations').resolves([storedRow(0), storedRow(1)])
    const summary = new BlockSummary(block.hash, { nod3: { eth: { getBlock: async () => ({ ...block }) } }, initConfig })

    const { transactions } = await summary.fetch()

    expect(transactions.map(tx => tx.authorizations)).to.deep.equal([[], [storedRow(0), storedRow(1)]])
    expect(findAuthorizations.args).to.deep.equal([[hashes]])
  })
})
