import { expect } from 'chai'
import sinon from 'sinon'
import { Tx } from '../../src/services/classes/Tx'
import { Addresses } from '../../src/services/classes/Addresses'

const initConfig = { net: { id: '33' } }
const pad = (hex, size) => `0x${hex.padStart(size, '0')}`
const txHash = pad('7a07', 64)
const blockNumber = 7
const block = { number: blockNumber, hash: pad('b107', 64), miner: pad('beef01', 40), transactions: [txHash] }
const caller = pad('ca11e2', 40)
const selfdestructed = pad('5e1fd', 40)
const router = pad('a0b7e5', 40)
const delegationCode = `0xef0100${pad('c0de01', 40).slice(2)}`
const contractCode = '0x6080604052'

// a block's trace entries for the tx, as nod3 returns them: each numbered from 1 within its tx
const traceOf = entries => entries.map((entry, i) => ({
  blockHash: block.hash, blockNumber, transactionHash: txHash, transactionPosition: 0, subtraces: 0, _index: i + 1, ...entry
}))
const call = (from, to, traceAddress) => ({ type: 'call', traceAddress, action: { callType: 'call', from, to, gas: '0xf4240', input: '0x', value: '0x0' }, result: { gasUsed: '0x0', output: '0x' } })
const suicide = traceAddress => ({ type: 'suicide', traceAddress, action: { address: selfdestructed, refundAddress: caller, balance: '0x10' }, result: null })

// the tx calls the self-destructing address, which runs SELFDESTRUCT
const directTrace = traceOf([call(caller, selfdestructed, []), suicide([0])])
// the same through a router: a contract that is the tx's recipient needs its deployment looked up
const routedTrace = traceOf([call(caller, router, []), call(router, selfdestructed, [0]), suicide([0, 0])])

// codeAtBlockEnd: the self-destructed address's code at the end of the block, and at no other block; every other address has none
function setup (codeAtBlockEnd, blockAuthorities = [], blockTrace = directTrace) {
  const getCode = sinon.stub().callsFake(async (address, number) => (address === selfdestructed && number === blockNumber && codeAtBlockEnd) || '0x')
  const nod3 = { eth: { getBalance: sinon.stub().resolves('0x0'), getCode } }
  const log = { info () {}, warn () {}, debug () {}, error () {}, trace () {} }
  const addresses = new Addresses({ nod3, initConfig })
  const txData = { hash: txHash, blockHash: block.hash, blockNumber, transactionIndex: 0, from: caller, to: blockTrace[0].action.to, input: '0x' }
  const receipt = { transactionHash: txHash, transactionIndex: 0, gasUsed: '0x5208', contractAddress: null, status: '0x1', logs: [] }
  const tx = new Tx(txHash, 1000, { addresses, txData, receipt, blockData: block, blockTrace, authorizations: [], blockAuthorities: new Set(blockAuthorities), nod3, initConfig, log })
  return { tx, addresses }
}

describe('# Tx whose trace holds a SELFDESTRUCT', function () {
  afterEach(() => sinon.restore())

  it('keeps an account that holds delegation code at the block end, and keeps its suicide trace', async () => {
    const { tx, addresses } = setup(delegationCode)

    const { suicides } = await tx.fetch()

    const account = addresses.add(selfdestructed).getData(true)
    expect(account).to.not.have.any.keys('destroyedByTx')
    expect(account.type).to.equal('account')
    expect(suicides.map(({ action }) => action.address)).to.deep.equal([selfdestructed])
  })

  it('keeps an account with no code at the block end that is an authority of a tuple in the block', async () => {
    const { tx, addresses } = setup('0x', [selfdestructed])

    const { suicides } = await tx.fetch()

    const account = addresses.add(selfdestructed).getData(true)
    expect(account).to.not.have.any.keys('destroyedByTx')
    expect(account.type).to.equal('account')
    expect(suicides).to.have.lengthOf(1)
  })

  it('marks a contract with no code at the block end destroyed by the suicide', async () => {
    const { tx, addresses } = setup('0x', [caller])

    const { suicides } = await tx.fetch()

    const destroyed = addresses.add(selfdestructed).getData(true)
    expect(destroyed.destroyedByTx.internalTxId).to.equal(suicides[0].internalTxId)
    expect(destroyed.type).to.equal('account')
  })

  it('marks a contract that still holds its code at the block end destroyed by the suicide', async () => {
    const { tx, addresses } = setup(contractCode, [], routedTrace)

    const { suicides } = await tx.fetch()

    expect(addresses.add(selfdestructed).getData(true).destroyedByTx.internalTxId).to.equal(suicides[0].internalTxId)
  })
})
