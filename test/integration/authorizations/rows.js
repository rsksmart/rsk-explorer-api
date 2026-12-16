export const AUTHORITY = `0x${'a'.repeat(40)}`
const DELEGATE = `0x${'d'.repeat(40)}`

// a transaction_authorization row of a fixture tx; a null authority stands for a tuple whose signature recovers no key
export const authorizationRow = ({ hash, blockNumber, transactionIndex }, index, authority) => ({
  transactionHash: hash,
  index,
  blockNumber,
  transactionIndex,
  chainId: '0x21',
  delegate: DELEGATE,
  nonce: `0x${index}`,
  yParity: '0x0',
  r: '0x1',
  s: '0x1',
  authority,
  authorityCode: authority && `0xef0100${DELEGATE.slice(2)}`,
  status: null
})
