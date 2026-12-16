import { expect } from 'chai'
import sinon from 'sinon'
import { Tx } from '../../src/services/classes/Tx'
import { Addresses } from '../../src/services/classes/Addresses'

const initConfig = { net: { id: '33' } }
const pad = (hex, size) => `0x${hex.padStart(size, '0')}`
const delegated = pad('de1e9a7ed', 40)
const sender = pad('5e0d01', 40)
const plainAccount = pad('acc01', 40)
const delegationCode = `0xef0100${pad('c0de01', 40).slice(2)}`
const block = { number: 7, hash: pad('b107', 64), miner: pad('beef01', 40), transactions: [] }
const txHash = pad('7a07', 64)

const pingLog = () => ({
  address: delegated,
  topics: [pad('9119', 64), pad(sender.slice(2), 64)],
  data: pad('2a', 64),
  blockHash: block.hash,
  blockNumber: block.number,
  transactionHash: txHash,
  transactionIndex: 0,
  logIndex: 0
})

const txObject = (logs, to = delegated, contractAddress = null) => ({
  hash: txHash,
  blockHash: block.hash,
  blockNumber: block.number,
  transactionIndex: 0,
  from: sender,
  to,
  timestamp: 1000,
  receipt: { transactionIndex: 0, gasUsed: '0x6000', contractAddress, status: '0x1', logs }
})

const authorizationRow = (index, authority) => ({
  transactionHash: txHash, index, blockNumber: block.number, transactionIndex: 0, chainId: '0x21', delegate: pad('c0de01', 40), nonce: '0x0', yParity: '0x0', r: '0x1', s: '0x1', authority, authorityCode: authority && delegationCode
})

// delegated's code at each block number; every other address and block has none
function setup (codeAt, logs = [], to = delegated, contractAddress = null, authorizations = []) {
  const getCode = sinon.stub().callsFake(async (address, number) => (address === delegated && codeAt[number]) || '0x')
  const nod3 = { eth: { getBalance: sinon.stub().resolves('0x10'), getCode } }
  const log = { info () {}, warn () {}, debug () {}, error: sinon.spy(), trace: sinon.spy() }
  const addresses = new Addresses({ nod3, initConfig })
  const { receipt, timestamp, ...txData } = txObject(logs, to, contractAddress)
  const tx = new Tx(txHash, timestamp, { addresses, txData: { ...txData, input: '0x' }, receipt, blockData: block, authorizations, blockAuthorities: new Set(), nod3, initConfig, log, notTrace: true })
  return { tx, addresses, getCode, log }
}

describe('# Tx touching a delegated account', function () {
  afterEach(() => sinon.restore())

  it('refuses to build a tx without its authorization rows or its block\'s authorities', () => {
    expect(() => new Tx(txHash, 1, { blockData: block, blockAuthorities: new Set(), initConfig })).to.throw('Tx, missing arguments')
    expect(() => new Tx(txHash, 1, { blockData: block, authorizations: [], initConfig })).to.throw('Tx, missing arguments')
  })

  it('labels a tx contract call when its recipient holds delegation code at the block end', async () => {
    const { tx } = setup({ 7: delegationCode })

    const { tx: saved } = await tx.fetch()

    expect(saved.txType).to.equal('contract call')
  })

  it('labels a tx contract call when its recipient emits a log in it with delegation code held at the previous block', async () => {
    const { tx } = setup({ 6: delegationCode }, [pingLog()])

    const { tx: saved } = await tx.fetch()

    expect(saved.txType).to.equal('contract call')
  })

  it('labels a tx to a plain account normal when another account emits a log in it as a delegated account', async () => {
    const { tx } = setup({ 7: delegationCode }, [pingLog()], plainAccount)

    const { tx: saved } = await tx.fetch()

    expect(saved.txType).to.equal('normal')
  })

  it('keeps its authorization rows in the tx it returns', async () => {
    const rows = [authorizationRow(0, delegated), authorizationRow(1, null)]
    const { tx } = setup({ 7: delegationCode }, [], plainAccount, null, rows)

    const { tx: saved } = await tx.fetch()

    expect(saved.authorizations).to.deep.equal(rows)
  })

  it('labels a deployment tx contract deploy', async () => {
    const { tx } = setup({}, [], null, plainAccount)

    const { tx: saved } = await tx.fetch()

    expect(saved.txType).to.equal('contract deploy')
  })

  it('stores the log of an account delegated at the block end undecoded with topics and data, after one code read at the block', async () => {
    const { tx, getCode, log } = setup({ 7: delegationCode })

    const { events, contracts } = await tx.decodeLogsAndAddresses(txObject([pingLog()]))

    expect(events).to.have.lengthOf(1)
    expect(events[0]).to.include({ address: delegated, data: pingLog().data, event: null, isDelegatedEmitter: true })
    expect(events[0].topics).to.deep.equal(pingLog().topics)
    expect(events[0]).to.not.have.any.keys('abi', 'args', 'signature')
    expect(contracts).to.deep.equal({})
    expect(getCode.args).to.deep.equal([[delegated, 7]])
    expect(log.error.called).to.equal(false)
    expect(log.trace.called).to.equal(false)
  })

  it('stores the log of an account whose delegation code is held only at the previous block as a delegated emitter, with no error', async () => {
    const { tx, addresses, getCode, log } = setup({ 6: delegationCode })

    const { events } = await tx.decodeLogsAndAddresses(txObject([pingLog()]))

    expect(events[0]).to.include({ address: delegated, event: null, isDelegatedEmitter: true })
    expect(events[0].topics).to.deep.equal(pingLog().topics)
    expect(getCode.args).to.deep.equal([[delegated, 7], [delegated, 6]])
    expect(log.error.called).to.equal(false)
    expect(log.trace.called).to.equal(false)
    const account = addresses.add(delegated).getData(true)
    expect(account.type).to.equal('account')
    expect(account).to.not.have.any.keys('code', 'codeStoredAtBlock')
  })
})
