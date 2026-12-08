/**
 * VORNIX wallet-chain verification.
 *
 * Monitors incoming transfers to the configured owner receiving address.
 * - ERC-20 tokens (USDC, USDT): monitored via Transfer event logs.
 * - Native tokens (ETH, POL, BNB): monitored via native transactions to the address.
 * - Network-specific confirmation/finality policies (no blanket 64-block rule).
 * - No sender-address matching required: verifies receiving address, network,
 *   token/native asset, exact amount, transaction success and finality.
 * - Dual-RPC verification with independent validation and safe fallback.
 * - Integer base-unit arithmetic with exact token decimals.
 */

import type { TokenConfig } from './network-config';
import { networkConfig, isNativeToken } from './network-config';

const TRANSFER_TOPIC = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';
const ADDRESS_PATTERN = /^0x[0-9a-fA-F]{40}$/;
const HASH_PATTERN = /^0x[0-9a-fA-F]{64}$/;
const ZERO_ADDRESS = `0x${'0'.repeat(40)}`;

type RpcResult = { result?: unknown; error?: { message?: string } };
const RPC_RETRY_DELAY_MS = 250;
type TransferLog = {
  transactionHash: string;
  logIndex: string;
  blockNumber: bigint;
  blockHash: string;
  data: string;
  topics: string[];
  address: string;
  removed?: boolean;
};

export function getDirectWalletAddress(): string | null {
  const address = process.env.DIRECT_WALLET_ADDRESS?.trim();
  return address && ADDRESS_PATTERN.test(address) && address.toLowerCase() !== ZERO_ADDRESS ? address : null;
}

function rpcUrl(networkId: string, secondary: boolean): string {
  const network = networkConfig(networkId);
  if (!network) throw new Error(`Unknown network: ${networkId}`);
  const envVar = `DIRECT_WALLET_RPC_${networkId.toUpperCase()}_${secondary ? 'SECONDARY' : 'PRIMARY'}`;
  return process.env[envVar]?.trim() || (secondary ? network.rpcSecondary : network.rpcPrimary);
}

function requireIndependentRpcEndpoints(networkId: string): void {
  const network = networkConfig(networkId);
  if (!network) throw new Error(`Unknown network: ${networkId}`);
  const primary = new URL(rpcUrl(networkId, false));
  const secondary = new URL(rpcUrl(networkId, true));
  if (primary.protocol !== 'https:' || secondary.protocol !== 'https:' || primary.hostname === secondary.hostname) {
    throw new Error('Wallet checks require independent HTTPS RPC endpoints');
  }
}

async function rpc(networkId: string, method: string, params: unknown[], secondary = false): Promise<unknown> {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const response = await fetch(rpcUrl(networkId, secondary), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
        cache: 'no-store',
        signal: AbortSignal.timeout(10_000),
      });
      if (!response.ok) {
        if (attempt === 0 && (response.status === 429 || response.status >= 500)) {
          await new Promise((resolve) => setTimeout(resolve, RPC_RETRY_DELAY_MS));
          continue;
        }
        throw new Error('Wallet network is temporarily unavailable');
      }
      const payload = await response.json() as RpcResult;
      if (payload.error || payload.result === undefined) throw new Error('Wallet network returned an invalid response');
      return payload.result;
    } catch (error) {
      const transient = error instanceof TypeError ||
        (error instanceof Error && ['AbortError', 'TimeoutError'].includes(error.name));
      if (attempt === 0 && transient) {
        await new Promise((resolve) => setTimeout(resolve, RPC_RETRY_DELAY_MS));
        continue;
      }
      throw error;
    }
  }
  throw new Error('Wallet network is temporarily unavailable');
}

function hexNumber(value: unknown): bigint {
  if (typeof value !== 'string' || !/^0x[0-9a-f]+$/i.test(value)) throw new Error('Wallet network returned an invalid block number');
  return BigInt(value);
}

async function checkedHead(networkId: string, secondary: boolean): Promise<bigint> {
  const network = networkConfig(networkId);
  if (!network) throw new Error(`Unknown network: ${networkId}`);
  const [chainId, block] = await Promise.all([
    rpc(networkId, 'eth_chainId', [], secondary),
    rpc(networkId, 'eth_blockNumber', [], secondary),
  ]);
  if (hexNumber(chainId) !== BigInt(network.chainId)) throw new Error('Wallet RPC is connected to the wrong network');
  return hexNumber(block);
}

/** Resolve confirmation blocks required for a network before treating a transfer as final. */
export function requiredConfirmations(networkId: string): number {
  const network = networkConfig(networkId);
  if (!network) throw new Error(`Unknown network: ${networkId}`);
  return network.confirmationBlocks;
}

export async function getWalletQuoteStartBlock(networkId: string): Promise<bigint> {
  requireIndependentRpcEndpoints(networkId);
  const address = getDirectWalletAddress();
  if (!address) throw new Error('A valid public receiving wallet address is required');
  const [primaryHead, secondaryHead] = await Promise.all([
    checkedHead(networkId, false),
    checkedHead(networkId, true),
  ]);
  // Start at the next block after both independent readers agree on a valid chain.
  // Transfer scans happen in bounded batches after the order is committed.
  return (primaryHead < secondaryHead ? primaryHead : secondaryHead) + 1n;
}

function transferLog(value: unknown): TransferLog | null {
  if (!value || typeof value !== 'object') return null;
  const log = value as Record<string, unknown>;
  if (typeof log.transactionHash !== 'string' || !HASH_PATTERN.test(log.transactionHash) ||
      typeof log.blockHash !== 'string' || !HASH_PATTERN.test(log.blockHash) ||
      typeof log.address !== 'string' || !ADDRESS_PATTERN.test(log.address) ||
      typeof log.data !== 'string' || !/^0x[0-9a-f]{64}$/i.test(log.data) ||
      typeof log.logIndex !== 'string' || !/^0x[0-9a-f]+$/i.test(log.logIndex) ||
      typeof log.blockNumber !== 'string' || !/^0x[0-9a-f]+$/i.test(log.blockNumber) ||
      !Array.isArray(log.topics) || log.topics.length !== 3 ||
      log.topics.some((topic) => typeof topic !== 'string' || !HASH_PATTERN.test(topic))) return null;
  return {
    transactionHash: log.transactionHash,
    blockHash: log.blockHash,
    address: log.address,
    blockNumber: hexNumber(log.blockNumber),
    logIndex: log.logIndex,
    data: log.data,
    topics: log.topics as string[],
    removed: log.removed === true,
  };
}

function receiptHasTransfer(value: unknown, transfer: TransferLog): boolean {
  if (!value || typeof value !== 'object') return false;
  const receipt = value as Record<string, unknown>;
  if (receipt.status !== '0x1' || typeof receipt.blockHash !== 'string' || receipt.blockHash.toLowerCase() !== transfer.blockHash.toLowerCase() ||
      typeof receipt.transactionHash !== 'string' || receipt.transactionHash.toLowerCase() !== transfer.transactionHash.toLowerCase() ||
      typeof receipt.blockNumber !== 'string' || !/^0x[0-9a-f]+$/i.test(receipt.blockNumber) ||
      BigInt(receipt.blockNumber) !== transfer.blockNumber ||
      !Array.isArray(receipt.logs)) return false;
  return receipt.logs.some((item) => {
    const log = transferLog(item);
    return log && log.transactionHash.toLowerCase() === transfer.transactionHash.toLowerCase() &&
      log.logIndex.toLowerCase() === transfer.logIndex.toLowerCase() &&
      log.address.toLowerCase() === transfer.address.toLowerCase() &&
      log.data.toLowerCase() === transfer.data.toLowerCase() &&
      log.topics.map((topic) => topic.toLowerCase()).join(':') === transfer.topics.map((topic) => topic.toLowerCase()).join(':');
  });
}

async function verifiedBlockTime(networkId: string, log: TransferLog): Promise<Date> {
  const [primaryReceipt, secondaryReceipt, primaryBlock, secondaryBlock] = await Promise.all([
    rpc(networkId, 'eth_getTransactionReceipt', [log.transactionHash]),
    rpc(networkId, 'eth_getTransactionReceipt', [log.transactionHash], true),
    rpc(networkId, 'eth_getBlockByNumber', [`0x${log.blockNumber.toString(16)}`, false]),
    rpc(networkId, 'eth_getBlockByNumber', [`0x${log.blockNumber.toString(16)}`, false], true),
  ]);
  if (!receiptHasTransfer(primaryReceipt, log) || !receiptHasTransfer(secondaryReceipt, log) ||
      !primaryBlock || typeof primaryBlock !== 'object' || !secondaryBlock || typeof secondaryBlock !== 'object' ||
      typeof (primaryBlock as Record<string, unknown>).hash !== 'string' ||
      typeof (secondaryBlock as Record<string, unknown>).hash !== 'string' ||
      (primaryBlock as Record<string, string>).hash.toLowerCase() !== log.blockHash.toLowerCase() ||
      (secondaryBlock as Record<string, string>).hash.toLowerCase() !== log.blockHash.toLowerCase()) {
    throw new Error('Wallet transfer could not be independently verified');
  }
  const timestamp = hexNumber((primaryBlock as Record<string, unknown>).timestamp);
  if (timestamp !== hexNumber((secondaryBlock as Record<string, unknown>).timestamp)) {
    throw new Error('Wallet transfer could not be independently verified');
  }
  const blockTime = new Date(Number(timestamp) * 1_000);
  if (!Number.isFinite(blockTime.getTime())) throw new Error('Wallet network returned an invalid transfer time');
  return blockTime;
}

/**
 * Scan for incoming transfers to the configured owner receiving address.
 * For ERC-20 tokens: scans Transfer event logs.
 * For native tokens: scans blocks for native transactions to the address.
 */
export type WalletScanResult = {
  nextBlock: bigint;
  scannedThrough: bigint | null;
  scannedThroughTime: Date | null;
  safeHead: bigint | null;
  transfer: null | {
    id: string;
    hash: string;
    blockHash: string;
    blockNumber: bigint;
    blockTime: Date;
    inWindow: boolean;
  };
  amountMismatch?: {
    id: string;
    hash: string;
    amountRaw: bigint;
    blockTime: Date;
    direction: 'UNDERPAID' | 'OVERPAID';
  };
};

export async function scanWalletTransfer(input: {
  networkId: string;
  token: TokenConfig;
  walletAddress: string;
  nextBlock: bigint;
  expectedAmountRaw: bigint;
  createdAt: Date;
  expiresAt: Date;
}): Promise<WalletScanResult> {
  const { networkId, token, walletAddress, nextBlock, expectedAmountRaw, createdAt, expiresAt } = input;
  requireIndependentRpcEndpoints(networkId);
  if (!ADDRESS_PATTERN.test(walletAddress) || walletAddress.toLowerCase() === ZERO_ADDRESS ||
      nextBlock < 0n || expectedAmountRaw <= 0n) throw new Error('Invalid wallet checkout details');

  const network = networkConfig(networkId);
  if (!network) throw new Error(`Unknown network: ${networkId}`);
  const requiredConf = requiredConfirmations(networkId);

  const [primaryHead, secondaryHead] = await Promise.all([checkedHead(networkId, false), checkedHead(networkId, true)]);
  const head = primaryHead < secondaryHead ? primaryHead : secondaryHead;
  if (head < BigInt(requiredConf) || head - BigInt(requiredConf) < nextBlock) {
    return { nextBlock, scannedThrough: null, scannedThroughTime: null, safeHead: null, transfer: null };
  }
  const safeHead = head - BigInt(requiredConf);

  const scanBlockRange = BigInt(network.logScanBlockRange);
  const toBlock = nextBlock + scanBlockRange - 1n < safeHead ? nextBlock + scanBlockRange - 1n : safeHead;

  if (isNativeToken(token)) {
    return scanNativeTransfer({ networkId, token, walletAddress, nextBlock, expectedAmountRaw, createdAt, expiresAt, safeHead, toBlock });
  }
  return scanErc20Transfer({ networkId, token, walletAddress, nextBlock, expectedAmountRaw, createdAt, expiresAt, safeHead, toBlock });
}

async function scanErc20Transfer(input: {
  networkId: string;
  token: TokenConfig;
  walletAddress: string;
  nextBlock: bigint;
  expectedAmountRaw: bigint;
  createdAt: Date;
  expiresAt: Date;
  safeHead: bigint;
  toBlock: bigint;
}): Promise<WalletScanResult> {
  const { networkId, token, walletAddress, nextBlock, expectedAmountRaw, createdAt, expiresAt, safeHead, toBlock } = input;
  const recipientTopic = `0x${walletAddress.slice(2).toLowerCase().padStart(64, '0')}`;
  const contractAddress = token.contract!;

  const filter = {
    fromBlock: `0x${nextBlock.toString(16)}`,
    toBlock: `0x${toBlock.toString(16)}`,
    address: contractAddress,
    topics: [TRANSFER_TOPIC, null, recipientTopic],
  };

  const [primaryLogs, secondaryLogs, primaryEndBlock, secondaryEndBlock] = await Promise.all([
    rpc(networkId, 'eth_getLogs', [filter]),
    rpc(networkId, 'eth_getLogs', [filter], true),
    rpc(networkId, 'eth_getBlockByNumber', [`0x${toBlock.toString(16)}`, false]),
    rpc(networkId, 'eth_getBlockByNumber', [`0x${toBlock.toString(16)}`, false], true),
  ]);
  if (!Array.isArray(primaryLogs) || !Array.isArray(secondaryLogs)) throw new Error('Wallet network returned invalid transfer logs');
  const logsPrimary = primaryLogs as unknown[];
  const logsSecondary = secondaryLogs as unknown[];
  if (!primaryEndBlock || typeof primaryEndBlock !== 'object' || !secondaryEndBlock || typeof secondaryEndBlock !== 'object') {
    throw new Error('Wallet network returned an invalid scan boundary');
  }
  const primaryEnd = primaryEndBlock as Record<string, unknown>;
  const secondaryEnd = secondaryEndBlock as Record<string, unknown>;
  if (typeof primaryEnd.hash !== 'string' || !HASH_PATTERN.test(primaryEnd.hash) ||
      typeof secondaryEnd.hash !== 'string' || !HASH_PATTERN.test(secondaryEnd.hash) ||
      primaryEnd.hash.toLowerCase() !== secondaryEnd.hash.toLowerCase() ||
      hexNumber(primaryEnd.timestamp) !== hexNumber(secondaryEnd.timestamp)) {
    throw new Error('Wallet RPCs disagree about the confirmed scan boundary');
  }
  const scanEndTime = new Date(Number(hexNumber(primaryEnd.timestamp)) * 1_000);
  if (!Number.isFinite(scanEndTime.getTime())) throw new Error('Wallet network returned an invalid scan time');

  const logs = [...logsPrimary, ...logsSecondary]
    .map(transferLog)
    .filter((log): log is TransferLog => log !== null)
    .sort((left, right) => left.blockNumber < right.blockNumber ? -1 : left.blockNumber > right.blockNumber ? 1
      : BigInt(left.logIndex) < BigInt(right.logIndex) ? -1 : BigInt(left.logIndex) > BigInt(right.logIndex) ? 1 : 0);

  for (const log of logs) {
    if (log.removed || log.blockNumber < nextBlock || log.blockNumber > toBlock ||
        log.address.toLowerCase() !== contractAddress.toLowerCase() ||
        log.topics[0]?.toLowerCase() !== TRANSFER_TOPIC ||
        log.topics[2]?.toLowerCase() !== recipientTopic) continue;

    const amountRaw = BigInt(log.data);
    if (amountRaw !== expectedAmountRaw) {
      // Amount mismatch: evidence for review, not an automatic match
      const blockTime = await verifiedBlockTime(networkId, log);
      if (blockTime.getTime() < createdAt.getTime() - 30_000) continue;
      return {
        nextBlock: toBlock + 1n,
        scannedThrough: toBlock,
        scannedThroughTime: scanEndTime,
        safeHead,
        transfer: null,
        amountMismatch: {
          id: `${networkId}:${log.transactionHash.toLowerCase()}:${log.logIndex.toLowerCase()}`,
          hash: log.transactionHash.toLowerCase(),
          amountRaw,
          blockTime,
          direction: amountRaw < expectedAmountRaw ? 'UNDERPAID' : 'OVERPAID',
        },
      };
    }

    const blockTime = await verifiedBlockTime(networkId, log);
    if (blockTime.getTime() < createdAt.getTime() - 30_000) continue;
    return {
      nextBlock: log.blockNumber,
      scannedThrough: toBlock,
      scannedThroughTime: scanEndTime,
      safeHead,
      transfer: {
        id: `${networkId}:${log.transactionHash.toLowerCase()}:${log.logIndex.toLowerCase()}`,
        hash: log.transactionHash.toLowerCase(),
        blockHash: log.blockHash.toLowerCase(),
        blockNumber: log.blockNumber,
        blockTime,
        inWindow: blockTime <= expiresAt,
      },
    };
  }

  return { nextBlock: toBlock + 1n, scannedThrough: toBlock, scannedThroughTime: scanEndTime, safeHead, transfer: null };
}

async function scanNativeTransfer(input: {
  networkId: string;
  token: TokenConfig;
  walletAddress: string;
  nextBlock: bigint;
  expectedAmountRaw: bigint;
  createdAt: Date;
  expiresAt: Date;
  safeHead: bigint;
  toBlock: bigint;
}): Promise<WalletScanResult> {
  const { networkId, walletAddress, nextBlock, expectedAmountRaw, expiresAt, safeHead, toBlock } = input;
  const walletLower = walletAddress.toLowerCase();

  // Native value transfers are not indexed by eth_getLogs. Walk every block in
  // the bounded range; advancing by a chunk here would silently skip payments.
  const maxBlocksPerSweep = 25n;
  const scanEnd = toBlock - nextBlock + 1n > maxBlocksPerSweep ? nextBlock + maxBlocksPerSweep - 1n : toBlock;

  let currentBlock = nextBlock;
  let scannedThroughTime: Date | null = null;
  while (currentBlock <= scanEnd) {
    const [primaryBlocks, secondaryBlocks] = await Promise.all([
      rpc(networkId, 'eth_getBlockByNumber', [`0x${currentBlock.toString(16)}`, true]),
      rpc(networkId, 'eth_getBlockByNumber', [`0x${currentBlock.toString(16)}`, true], true),
    ]);

    if (!primaryBlocks || typeof primaryBlocks !== 'object' || !secondaryBlocks || typeof secondaryBlocks !== 'object') {
      throw new Error('Wallet network returned invalid block data');
    }

    const primaryTxs = (primaryBlocks as Record<string, unknown>).transactions as unknown[] | undefined;
    const secondaryTxs = (secondaryBlocks as Record<string, unknown>).transactions as unknown[] | undefined;

    if (!Array.isArray(primaryTxs) || !Array.isArray(secondaryTxs)) {
      throw new Error('Wallet RPC returned incomplete native transfer data');
    }

    // Verify block hash matches between RPCs
    const primaryHash = (primaryBlocks as Record<string, string>).hash;
    const secondaryHash = (secondaryBlocks as Record<string, string>).hash;
    if (!primaryHash || !HASH_PATTERN.test(primaryHash) || !secondaryHash || !HASH_PATTERN.test(secondaryHash) || primaryHash.toLowerCase() !== secondaryHash.toLowerCase()) {
      throw new Error('Wallet RPCs disagree about block hash');
    }

    const blockTimestamp = hexNumber((primaryBlocks as Record<string, unknown>).timestamp);
    const blockTime = new Date(Number(blockTimestamp) * 1_000);
    if (!Number.isFinite(blockTime.getTime()) || hexNumber((secondaryBlocks as Record<string, unknown>).timestamp) !== blockTimestamp) {
      throw new Error('Wallet RPCs disagree about block time');
    }
    scannedThroughTime = blockTime;

    for (const tx of primaryTxs) {
      if (typeof tx !== 'object' || !tx) continue;
      const txObj = tx as Record<string, unknown>;
      const txTo = typeof txObj.to === 'string' ? txObj.to.toLowerCase() : null;
      const txValue = typeof txObj.value === 'string' ? hexNumber(txObj.value) : null;
      const txHash = typeof txObj.hash === 'string' ? txObj.hash : null;

      if (!txTo || txTo !== walletLower || !txHash || !HASH_PATTERN.test(txHash)) continue;
      if (!txValue || txValue <= 0n) continue;

      if (txValue !== expectedAmountRaw) {
        // Amount mismatch for native transfer
        return {
          nextBlock: currentBlock,
          scannedThrough: currentBlock,
          scannedThroughTime: blockTime,
          safeHead,
          transfer: null,
          amountMismatch: {
            id: `${networkId}:${String(txHash).toLowerCase()}:native`,
            hash: String(txHash).toLowerCase(),
            amountRaw: txValue,
            blockTime,
            direction: txValue < expectedAmountRaw ? 'UNDERPAID' : 'OVERPAID',
          },
        };
      }

      // Exact match - verify transaction receipt independently
      const [primaryReceipt, secondaryReceipt] = await Promise.all([
        rpc(networkId, 'eth_getTransactionReceipt', [String(txHash)]),
        rpc(networkId, 'eth_getTransactionReceipt', [String(txHash)], true),
      ]);
      if (!receiptHasNativeTransfer(primaryReceipt, txHash, currentBlock, primaryHash) ||
          !receiptHasNativeTransfer(secondaryReceipt, txHash, currentBlock, primaryHash)) {
        throw new Error('Native transfer could not be independently verified');
      }

      return {
        nextBlock: currentBlock,
        scannedThrough: currentBlock,
        scannedThroughTime: blockTime,
        safeHead,
        transfer: {
          id: `${networkId}:${String(txHash).toLowerCase()}:native`,
          hash: String(txHash).toLowerCase(),
          blockHash: primaryHash.toLowerCase(),
          blockNumber: currentBlock,
          blockTime,
          inWindow: blockTime <= expiresAt,
        },
      };
    }

    currentBlock += 1n;
  }

  return { nextBlock: scanEnd + 1n, scannedThrough: scanEnd, scannedThroughTime, safeHead, transfer: null };
}

function receiptHasNativeTransfer(value: unknown, txHash: string, blockNumber: bigint, blockHash: string): boolean {
  if (!value || typeof value !== 'object') return false;
  const receipt = value as Record<string, unknown>;
  return receipt.status === '0x1' && typeof receipt.transactionHash === 'string' &&
    receipt.transactionHash.toLowerCase() === txHash.toLowerCase() &&
    typeof receipt.blockHash === 'string' && receipt.blockHash.toLowerCase() === blockHash.toLowerCase() &&
    typeof receipt.blockNumber === 'string' && /^0x[0-9a-f]+$/i.test(receipt.blockNumber) && BigInt(receipt.blockNumber) === blockNumber;
}

/** Independently verify a manually signed treasury consolidation before recording it. */
export async function verifyConsolidationTransfer(input: {
  networkId: string;
  tokenContract: string | null;
  fromAddress: string;
  toAddress: string;
  amountRaw: bigint;
  transactionHash: string;
}): Promise<{ blockNumber: bigint; blockHash: string }> {
  requireIndependentRpcEndpoints(input.networkId);
  const network = networkConfig(input.networkId);
  if (!network || input.amountRaw <= 0n || !ADDRESS_PATTERN.test(input.fromAddress) || !ADDRESS_PATTERN.test(input.toAddress) || !HASH_PATTERN.test(input.transactionHash)) {
    throw new Error('Invalid consolidation verification details');
  }
  if (input.tokenContract && !ADDRESS_PATTERN.test(input.tokenContract)) throw new Error('Invalid token contract');

  const [primaryHead, secondaryHead, primaryTx, secondaryTx, primaryReceipt, secondaryReceipt] = await Promise.all([
    checkedHead(input.networkId, false), checkedHead(input.networkId, true),
    rpc(input.networkId, 'eth_getTransactionByHash', [input.transactionHash]),
    rpc(input.networkId, 'eth_getTransactionByHash', [input.transactionHash], true),
    rpc(input.networkId, 'eth_getTransactionReceipt', [input.transactionHash]),
    rpc(input.networkId, 'eth_getTransactionReceipt', [input.transactionHash], true),
  ]);
  if (!primaryTx || typeof primaryTx !== 'object' || !secondaryTx || typeof secondaryTx !== 'object' ||
      !primaryReceipt || typeof primaryReceipt !== 'object' || !secondaryReceipt || typeof secondaryReceipt !== 'object') {
    throw new Error('Consolidation transaction is not confirmed yet');
  }
  const tx = primaryTx as Record<string, unknown>;
  const tx2 = secondaryTx as Record<string, unknown>;
  const receipt = primaryReceipt as Record<string, unknown>;
  const receipt2 = secondaryReceipt as Record<string, unknown>;
  if (typeof tx.blockNumber !== 'string' || typeof tx2.blockNumber !== 'string') throw new Error('Consolidation transaction is still pending');
  const blockNumber = hexNumber(tx.blockNumber);
  const blockNumber2 = hexNumber(tx2.blockNumber);
  if (blockNumber !== blockNumber2 || primaryHead < blockNumber || secondaryHead < blockNumber ||
      (primaryHead - blockNumber + 1n) < BigInt(network.confirmationBlocks) ||
      (secondaryHead - blockNumber + 1n) < BigInt(network.confirmationBlocks)) {
    throw new Error('Consolidation transaction has not reached the required confirmations');
  }
  const blockHash = typeof receipt.blockHash === 'string' ? receipt.blockHash : '';
  if (!HASH_PATTERN.test(blockHash) || receipt.status !== '0x1' || receipt2.status !== '0x1' ||
      typeof tx.hash !== 'string' || tx.hash.toLowerCase() !== input.transactionHash.toLowerCase() ||
      typeof tx2.hash !== 'string' || tx2.hash.toLowerCase() !== input.transactionHash.toLowerCase() ||
      typeof receipt.transactionHash !== 'string' || receipt.transactionHash.toLowerCase() !== input.transactionHash.toLowerCase() ||
      typeof receipt2.transactionHash !== 'string' || receipt2.transactionHash.toLowerCase() !== input.transactionHash.toLowerCase() ||
      typeof receipt2.blockHash !== 'string' || receipt2.blockHash.toLowerCase() !== blockHash.toLowerCase() ||
      hexNumber(receipt.blockNumber) !== blockNumber || hexNumber(receipt2.blockNumber) !== blockNumber) {
    throw new Error('Consolidation receipts do not agree or the transaction failed');
  }

  if (input.tokenContract) {
    if (typeof tx.to !== 'string' || tx.to.toLowerCase() !== input.tokenContract.toLowerCase() ||
        typeof tx2.to !== 'string' || tx2.to.toLowerCase() !== input.tokenContract.toLowerCase()) {
      throw new Error('Consolidation transaction used the wrong token contract');
    }
    const hasExpectedTransfer = (value: Record<string, unknown>) => Array.isArray(value.logs) && value.logs.some((raw) => {
      const log = transferLog(raw);
      return log && !log.removed && log.address.toLowerCase() === input.tokenContract!.toLowerCase() &&
        log.topics[0].toLowerCase() === TRANSFER_TOPIC &&
        `0x${log.topics[1].slice(-40)}`.toLowerCase() === input.fromAddress.toLowerCase() &&
        `0x${log.topics[2].slice(-40)}`.toLowerCase() === input.toAddress.toLowerCase() &&
        BigInt(log.data) === input.amountRaw && log.blockNumber === blockNumber && log.blockHash.toLowerCase() === blockHash.toLowerCase();
    });
    if (!hasExpectedTransfer(receipt) || !hasExpectedTransfer(receipt2)) throw new Error('Consolidation token transfer details do not match');
  } else {
    if (typeof tx.from !== 'string' || tx.from.toLowerCase() !== input.fromAddress.toLowerCase() ||
        typeof tx2.from !== 'string' || tx2.from.toLowerCase() !== input.fromAddress.toLowerCase() ||
        typeof tx.to !== 'string' || tx.to.toLowerCase() !== input.toAddress.toLowerCase() ||
        typeof tx2.to !== 'string' || tx2.to.toLowerCase() !== input.toAddress.toLowerCase() ||
        hexNumber(tx.value) !== input.amountRaw || hexNumber(tx2.value) !== input.amountRaw) {
      throw new Error('Consolidation transaction details do not match');
    }
  }
  if (await verifyConfirmedBlock(input.networkId, blockNumber, blockHash) !== true) {
    throw new Error('Consolidation block is not canonical on both RPC readers');
  }
  return { blockNumber, blockHash: blockHash.toLowerCase() };
}

/**
 * Reorg detection: verifies that a previously confirmed block still exists
 * with the same hash on both independent RPCs. Returns true if the block
 * is intact (no reorg), false if a reorg is detected (hash mismatch or block missing).
 */
export async function verifyConfirmedBlock(networkId: string, blockNumber: bigint, expectedHash: string): Promise<boolean | null> {
  requireIndependentRpcEndpoints(networkId);
  const blockParam = `0x${blockNumber.toString(16)}`;
  let primaryBlock: unknown;
  let secondaryBlock: unknown;
  try {
    [primaryBlock, secondaryBlock] = await Promise.all([
      rpc(networkId, 'eth_getBlockByNumber', [blockParam, false]),
      rpc(networkId, 'eth_getBlockByNumber', [blockParam, false], true),
    ]);
  } catch {
    return null; // An RPC outage is not evidence of a reorganisation.
  }
  if (primaryBlock === null && secondaryBlock === null) return false;
  if (!primaryBlock || typeof primaryBlock !== 'object' || !secondaryBlock || typeof secondaryBlock !== 'object') {
    return null; // One reader is unavailable or the readers do not have a common view yet.
  }
  const primaryHash = (primaryBlock as Record<string, string>).hash;
  const secondaryHash = (secondaryBlock as Record<string, string>).hash;
  if (!primaryHash || !secondaryHash || !HASH_PATTERN.test(primaryHash) || !HASH_PATTERN.test(secondaryHash)) return null;
  if (primaryHash.toLowerCase() !== secondaryHash.toLowerCase()) return null; // RPCs disagree; retry later.
  if (primaryHash.toLowerCase() !== expectedHash.toLowerCase()) return false; // Both readers agree the block changed.
  return true;
}

