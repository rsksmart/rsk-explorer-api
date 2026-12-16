import { expect } from 'chai'
import sinon from 'sinon'
import { BlockSummary } from '../../src/services/classes/BlockSummary'
import { summaryRepository, txRepository } from '../../src/repositories'

const initConfig = { net: { id: '33' } }
const pad = (hex, size) => `0x${hex.padStart(size, '0')}`
const txHash = pad('7a07', 64)
const block = { number: 7, hash: pad('b107', 64), timestamp: 1000, gasLimit: 6800000, miner: pad('beef01', 40), transactions: [txHash] }
const sender = pad('5e0d01', 40)
const delegatedAtBlockEnd = pad('de1e9a7ed', 40)
const delegationCleared = pad('c1ea2ed', 40)
const plainAccount = pad('acc01', 40)
const tokenContract = pad('c0417ac7', 40)
const delegationCode = `0xef0100${pad('c0de01', 40).slice(2)}`

// each address's code by block number; every other address and block has none
const codeAt = { [delegatedAtBlockEnd]: { 7: delegationCode }, [delegationCleared]: { 6: delegationCode } }

const logOf = (address, logIndex) => ({
  address,
  topics: [pad('9119', 64), pad(sender.slice(2), 64)],
  data: pad('2a', 64),
  blockHash: block.hash,
  blockNumber: block.number,
  transactionHash: txHash,
  transactionIndex: 0,
  logIndex
})
const logs = [logOf(delegatedAtBlockEnd, 0), logOf(delegationCleared, 1), logOf(plainAccount, 2)]
const txData = { hash: txHash, blockHash: block.hash, blockNumber: block.number, transactionIndex: 0, from: sender, to: plainAccount, input: '0x' }
const receipt = () => ({ transactionHash: txHash, transactionIndex: 0, gasUsed: '0x5208', contractAddress: null, status: '0x1', logs: logs.map(log => ({ ...log })) })

function setup (getCode = sinon.stub().callsFake(async (address, number) => (codeAt[address] || {})[number] || '0x')) {
  const nod3 = {
    trace: { block: async () => [] },
    batchRequest: async commands => commands.map(([method]) => method === 'eth.getTransactionByHash' ? { ...txData } : receipt()),
    eth: { getBlock: async () => ({ ...block }), getBalance: async () => '0x0', getCode }
  }
  return { summary: new BlockSummary(block.hash, { nod3, initConfig }), getCode }
}

function loadStored (events) {
  sinon.stub(summaryRepository, 'findOne').resolves({ data: { block, transactions: [], events } })
  sinon.stub(txRepository, 'findAuthorizations').resolves([])
}

const delegatedEmitters = events => events.filter(event => event.isDelegatedEmitter).map(event => event.address)

describe('# BlockSummary marking the events a delegated account emitted', function () {
  beforeEach(() => {
    sinon.stub(console, 'error')
    sinon.stub(console, 'trace')
  })
  afterEach(() => sinon.restore())

  it('marks on a stored block the same delegated emitters a fresh fetch marks', async () => {
    sinon.stub(summaryRepository, 'find').resolves([])
    const fresh = await setup().summary.fetch(false, true)
    loadStored(fresh.events.map(({ isDelegatedEmitter, ...stored }) => stored))

    const stored = await setup().summary.fetch()

    expect(delegatedEmitters(fresh.events)).to.deep.equal([delegatedAtBlockEnd, delegationCleared])
    expect(delegatedEmitters(stored.events)).to.deep.equal(delegatedEmitters(fresh.events))
  })

  it('reads on a stored block the code of the undecoded events\' emitters only, once per address and block', async () => {
    const undecoded = log => ({ ...log, event: null })
    const decoded = { ...logOf(tokenContract, 3), event: 'Transfer' }
    loadStored([undecoded(logs[0]), undecoded(logs[1]), undecoded({ ...logs[0], logIndex: 2 }), decoded])
    const { summary, getCode } = setup()

    await summary.fetch()

    expect(getCode.args).to.deep.equal([[delegatedAtBlockEnd, 7], [delegationCleared, 7], [delegationCleared, 6]])
  })

  it('fails loading a stored block when an emitter\'s code cannot be read', async () => {
    loadStored([{ ...logs[0], event: null }])
    const { summary } = setup(sinon.stub().rejects(new Error('node down')))

    const error = await summary.fetch().catch(err => err)

    expect(error).to.be.an('error').with.property('message', 'node down')
  })
})
