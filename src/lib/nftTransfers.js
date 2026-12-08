import { defaultAbiCoder } from '@ethersproject/abi'
import { BigNumber } from 'bignumber.js'
import {
  ERC721_TRANSFER_TOPIC0,
  ERC1155_TRANSFER_SINGLE_TOPIC0,
  ERC1155_TRANSFER_BATCH_TOPIC0
} from '@rsksmart/rsk-contract-parser'
import { addrTypes, contractsInterfaces } from './types'

export const TRANSFER_TOPIC = ERC721_TRANSFER_TOPIC0
export const TRANSFER_SINGLE_TOPIC = ERC1155_TRANSFER_SINGLE_TOPIC0
export const TRANSFER_BATCH_TOPIC = ERC1155_TRANSFER_BATCH_TOPIC0
export const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000'
export const NFT_STANDARDS = [contractsInterfaces.ERC721, contractsInterfaces.ERC1155]
// A delegated account is an account with no contract row. A self-destructed contract
// turns into an account but keeps its row; a replaced block can delete a contract's row.
export const STORED_NFT_TRANSFERS_OF_CONTRACTS = {
  OR: [
    { topic0: TRANSFER_TOPIC, topic3: { not: null } },
    { topic0: { in: [TRANSFER_SINGLE_TOPIC, TRANSFER_BATCH_TOPIC] } }
  ],
  address_event_addressToaddress: {
    OR: [{ type: addrTypes.CONTRACT }, { contract_contract_addressToaddress: { isNot: null } }]
  }
}

const topicToAddress = topic => `0x${topic.slice(-40)}`.toLowerCase()
const toTokenId = value => `0x${new BigNumber(value.toString()).toString(16).padStart(64, '0')}`
const dateFromSeconds = seconds => new Date(Number(seconds) * 1000)

function decodeErc1155Amounts (topic0, data) {
  try {
    if (topic0 === TRANSFER_SINGLE_TOPIC) return defaultAbiCoder.decode(['uint256', 'uint256'], data).map(value => [value])
    return defaultAbiCoder.decode(['uint256[]', 'uint256[]'], data)
  } catch (error) {
    return [[], []]
  }
}

export function decodeNftTransfers ({
  eventId,
  address,
  blockNumber,
  blockHash,
  transactionHash,
  timestamp,
  topics = [],
  data,
  isDelegatedEmitter
}) {
  const [topic0] = topics
  // a delegated account is not a token contract, whatever its delegate emits
  if (isDelegatedEmitter || topics.length !== 4) return []
  const fact = {
    eventId,
    blockNumber,
    blockHash,
    transactionHash,
    timestamp: dateFromSeconds(timestamp),
    contract: address.toLowerCase()
  }

  if (topic0 === TRANSFER_TOPIC) {
    return [{
      ...fact,
      standard: contractsInterfaces.ERC721,
      from: topicToAddress(topics[1]),
      to: topicToAddress(topics[2]),
      tokenId: topics[3].toLowerCase(),
      value: '1'
    }]
  }
  if (topic0 !== TRANSFER_SINGLE_TOPIC && topic0 !== TRANSFER_BATCH_TOPIC) return []

  const [ids, values] = decodeErc1155Amounts(topic0, data)
  const valueById = new Map()
  ids.slice(0, values.length).forEach((id, i) => {
    const tokenId = toTokenId(id)
    valueById.set(tokenId, (valueById.get(tokenId) || new BigNumber(0)).plus(values[i].toString()))
  })

  const from = topicToAddress(topics[2])
  const to = topicToAddress(topics[3])
  return [...valueById].map(([tokenId, value]) => ({
    ...fact,
    standard: contractsInterfaces.ERC1155,
    from,
    to,
    tokenId,
    value: value.toFixed()
  }))
}

export const decodeBlockNftTransfers = events => events.filter(Boolean).flatMap(decodeNftTransfers)

export const nftContractsOf = facts => [...new Set(facts.map(fact => fact.contract))].sort()
