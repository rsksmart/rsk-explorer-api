import { expect } from 'chai'
import sinon from 'sinon'
import { defaultAbiCoder } from '@ethersproject/abi'
import { insertBlock } from '../../src/lib/servicesUtils'
import nod3, { nod3Connect } from '../../src/lib/nod3Connect'
import * as activeAccounts from '../../src/api/lib/getActiveAccounts'
import { addressRepository, blocksRepository, statsRepository, summaryRepository } from '../../src/repositories'

const regtest = { net: { id: '33' } }
const rawBlock = {
  number: '0x7',
  hash: `0x${'b7'.repeat(32)}`,
  parentHash: `0x${'b6'.repeat(32)}`,
  timestamp: '0x3e8',
  miner: `0x${'e1'.repeat(20)}`,
  transactions: [],
  uncles: [],
  gasUsed: '0x0'
}

function stubNode () {
  const node = nod3Connect('http://127.0.0.1:9')
  const answer = method => {
    switch (method) {
      case 'eth_getBlockByNumber': return rawBlock
      case 'trace_block': return []
      case 'eth_getBalance': return '0x10'
      case 'eth_getCode': return '0x'
      default: throw new Error(`Unexpected node method ${method}`)
    }
  }
  sinon.stub(node.rpc, 'sendMethod').callsFake(async method => answer(method))
  sinon.stub(node.rpc, 'send').callsFake(async payload => payload.map(({ method }) => answer(method)))
  return node
}

describe('# a regtest block', function () {
  afterEach(() => sinon.restore())

  it('saves, then saves its blockchain stats, with no error logged', async () => {
    const node = stubNode()
    // getBlockchainStats reads the Bridge and the hashrate through the indexer's default node
    sinon.stub(nod3.rpc, 'sendMethod').callsFake(async method => method === 'eth_call'
      ? defaultAbiCoder.encode(['int256'], [1])
      : '0x10')
    sinon.stub(addressRepository, 'findOne').resolves(null)
    sinon.stub(activeAccounts, 'default').resolves(1)
    const errors = []
    const log = { info () {}, error: m => errors.push(m), warn () {}, debug () {}, trace () {} }
    const stored = new Map()
    sinon.stub(blocksRepository, 'findOne').callsFake(async ({ number }) => stored.get(number) || null)
    const saveBlockData = sinon.stub(blocksRepository, 'saveBlockData').callsFake(async data => stored.set(data.block.number, data.block))
    sinon.stub(summaryRepository, 'findOne').resolves(null)
    sinon.stub(summaryRepository, 'find').resolves([])
    const insertStats = sinon.stub(statsRepository, 'insertOne').resolves()

    const result = await insertBlock(Number(rawBlock.number), { nod3: node, log, initConfig: regtest }, { log, tipBlock: true })

    expect(result).to.equal(true)
    expect(saveBlockData.callCount).to.equal(1)
    expect(insertStats.callCount).to.equal(1)
    expect(insertStats.firstCall.args[0]).to.include({ blockNumber: Number(rawBlock.number), blockHash: rawBlock.hash })
    expect(errors).to.deep.equal([])
  })
})
