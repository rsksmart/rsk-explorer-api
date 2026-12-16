import getCirculatingSupply from '../api/lib/getCirculatingSupply'
import getActiveAccounts from '../api/lib/getActiveAccounts'
import { Contract, getRskReleaseByBlockNumber } from '@rsksmart/rsk-contract-parser'
import { serialize } from './utils'
import { nativeContracts } from './NativeContracts'
import { bitcoinNetworks } from './types'
import nod3 from './nod3Connect'
const bridgeAddress = nativeContracts.bridge

export async function getLockingCap (blockNumber, network) {
  const { abi: bridgeAbi } = getRskReleaseByBlockNumber(blockNumber, network)
  // The Bridge has getLockingCap from the papyrus release on; earlier ABIs lack it
  const isSupportedMethod = bridgeAbi.some(({ type, name }) => type === 'function' && name === 'getLockingCap')
  if (!isSupportedMethod) return null

  const bridge = new Contract(bridgeAbi, { address: bridgeAddress, nod3 })

  return bridge.call('getLockingCap', [], { blockNumber })
}

export async function getBlockchainStats ({ bitcoinNetwork, blockHash, blockNumber }) {
  if (!blockHash) throw new Error(`Missing blockhash. blockHash: ${blockHash}`)
  if (!Object.values(bitcoinNetworks).includes(bitcoinNetwork)) throw new Error(`bitcoinNetwork: ${bitcoinNetwork} is not supported`)

  const circulating = await getCirculatingSupply({ bridge: bridgeAddress })
  const activeAccounts = await getActiveAccounts()
  const hashrate = await nod3.eth.netHashrate()
  const lockingCap = await getLockingCap(blockNumber, bitcoinNetwork)
  const timestamp = Date.now()

  return {
    circulating,
    activeAccounts,
    hashrate,
    blockHash,
    blockNumber,
    bridge: {
      lockingCap: serialize(lockingCap)
    },
    timestamp
  }
}
