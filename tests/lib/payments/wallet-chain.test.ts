import { afterEach, describe, expect, it, vi } from 'vitest';
import { cryptoOption } from '@/lib/payments/crypto-options';
import { getDirectWalletAddress, getWalletQuoteStartBlock, scanWalletTransfer } from '@/lib/payments/wallet-chain';

const option = cryptoOption('usdc-polygon')!;
const walletAddress = '0x0000000000000000000000000000000000001234';
const senderAddress = '0x0000000000000000000000000000000000000001';
const transferTopic = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';
const recipientTopic = `0x${walletAddress.slice(2).padStart(64, '0')}`;
const senderTopic = `0x${'1'.padStart(64, '0')}`;
const blockHash = `0x${'a'.repeat(64)}`;
const transactionHash = `0x${'b'.repeat(64)}`;
const rawAmount = 6_997_821n;

function mockRpc(overrides: { contract?: string; amount?: bigint; sender?: string; recipient?: string; head?: string; secondaryChainId?: string; secondaryReceiptStatus?: string; secondaryReceiptBlock?: string; secondaryTransferBlockHash?: string; malformedData?: string; primaryLogsMissing?: boolean; secondaryBoundaryMismatch?: boolean; rpcFailure?: boolean; rpcFailureOnce?: boolean; blockTime?: Date } = {}) {
  const blockTime = overrides.blockTime ?? new Date(Date.now() - 60_000);
  let failedBlockHeadOnce = false;
  const log = {
    address: overrides.contract ?? option.token.contract,
    transactionHash, blockHash, blockNumber: '0xbf', logIndex: '0x0',
    data: overrides.malformedData ?? `0x${(overrides.amount ?? rawAmount).toString(16).padStart(64, '0')}`,
    topics: [transferTopic, overrides.sender ? `0x${overrides.sender.slice(2).padStart(64, '0')}` : senderTopic,
      overrides.recipient ? `0x${overrides.recipient.slice(2).padStart(64, '0')}` : recipientTopic], removed: false,
  };
  const fetcher = vi.fn(async (url: string, init: RequestInit) => {
    const { method, params } = JSON.parse(String(init.body)) as { method: string; params: unknown[] };
    const secondary = url.includes('polygon-bor.publicnode');
    if (overrides.rpcFailureOnce && secondary && method === 'eth_blockNumber' && !failedBlockHeadOnce) {
      failedBlockHeadOnce = true;
      throw new TypeError('temporary network failure');
    }
    if (overrides.rpcFailure && secondary && method === 'eth_getLogs') return { ok: false } as Response;
    let result: unknown;
    switch (method) {
      case 'eth_chainId': result = secondary && overrides.secondaryChainId ? overrides.secondaryChainId : '0x89'; break;
      case 'eth_blockNumber': result = overrides.head ?? '0x100'; break;
      case 'eth_getLogs': result = !secondary && overrides.primaryLogsMissing ? [] : [log]; break;
      case 'eth_getTransactionReceipt': result = { status: secondary ? overrides.secondaryReceiptStatus ?? '0x1' : '0x1', transactionHash, blockNumber: secondary ? overrides.secondaryReceiptBlock ?? '0xbf' : '0xbf', blockHash, logs: [log] }; break;
      case 'eth_getBlockByNumber': result = { hash: params[0] === '0xbf' ? secondary ? overrides.secondaryTransferBlockHash ?? blockHash : blockHash : secondary && overrides.secondaryBoundaryMismatch ? `0x${'d'.repeat(64)}` : `0x${'c'.repeat(64)}`, timestamp: `0x${Math.floor(blockTime.getTime() / 1_000).toString(16)}` }; break;
      default: throw new Error(`Unexpected RPC method: ${method}`);
    }
    return { ok: true, json: async () => ({ jsonrpc: '2.0', id: 1, result }) } as Response;
  });
  vi.stubGlobal('fetch', fetcher);
  return { fetcher, blockTime };
}

function input(blockTime: Date) {
  return {
    networkId: option.network, token: option.token, walletAddress, nextBlock: 190n, expectedAmountRaw: rawAmount,
    createdAt: new Date(blockTime.getTime() - 30_000),
    expiresAt: new Date(blockTime.getTime() + 30_000),
  };
}

afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe('direct-wallet USDC verification', () => {
  it('refuses a burn address and checks both chain heads before quoting', async () => {
    vi.stubEnv('DIRECT_WALLET_ADDRESS', `0x${'0'.repeat(40)}`);
    expect(getDirectWalletAddress()).toBeNull();
    vi.stubEnv('DIRECT_WALLET_ADDRESS', walletAddress);
    const { fetcher } = mockRpc();
    await expect(getWalletQuoteStartBlock(option.network)).resolves.toBe(257n);
    expect(fetcher.mock.calls.filter(([, init]) => JSON.parse(String(init.body)).method === 'eth_getLogs')).toHaveLength(0);
  });

  it('refuses two chain readers pointed at the same endpoint', async () => {
    vi.stubEnv('DIRECT_WALLET_ADDRESS', walletAddress);
    vi.stubEnv('DIRECT_WALLET_RPC_POLYGON_PRIMARY', 'https://polygon-rpc.com');
    vi.stubEnv('DIRECT_WALLET_RPC_POLYGON_SECONDARY', 'https://polygon-rpc.com');
    mockRpc();
    await expect(getWalletQuoteStartBlock(option.network)).rejects.toThrow('independent');
  });

  it('retries a temporary RPC connection failure once before preparing a quote', async () => {
    vi.stubEnv('DIRECT_WALLET_ADDRESS', walletAddress);
    const { fetcher } = mockRpc({ rpcFailureOnce: true });

    await expect(getWalletQuoteStartBlock(option.network)).resolves.toBe(257n);
    expect(fetcher.mock.calls.filter(([url, init]) => url.includes('polygon-bor.publicnode') && JSON.parse(String(init.body)).method === 'eth_blockNumber')).toHaveLength(2);
  });

  it('accepts an exact transfer to the wallet only after independent receipt checks and 64 confirmations', async () => {
    const { fetcher, blockTime } = mockRpc();
    const result = await scanWalletTransfer(input(blockTime));
    expect(result.transfer).toMatchObject({
      id: `${option.network}:${transactionHash}:0x0`, hash: transactionHash, inWindow: true,
    });
    expect(result.safeHead).toBe(192n);
    expect(fetcher.mock.calls.filter(([, init]) => JSON.parse(String(init.body)).method === 'eth_getTransactionReceipt')).toHaveLength(2);
  });

  it('rejects another token and flags a verified amount mismatch without crediting the order', async () => {
    const wrongToken = mockRpc({ contract: '0x0000000000000000000000000000000000009999' });
    const unrelated = await scanWalletTransfer(input(wrongToken.blockTime));
    expect(unrelated.transfer).toBeNull();
    expect(unrelated.amountMismatch).toBeUndefined();
    const wrongAmount = mockRpc({ amount: rawAmount - 1n });
    const underpaid = await scanWalletTransfer(input(wrongAmount.blockTime));
    expect(underpaid.transfer).toBeNull();
    expect(underpaid.amountMismatch).toMatchObject({ amountRaw: rawAmount - 1n, direction: 'UNDERPAID', hash: transactionHash });
    const tooMuch = mockRpc({ amount: rawAmount + 1n });
    expect((await scanWalletTransfer(input(tooMuch.blockTime))).amountMismatch?.direction).toBe('OVERPAID');
  });

  it('matches incoming transfers by receiving wallet and amount without requiring payer identity', async () => {
    const wrongSender = mockRpc({ sender: '0x0000000000000000000000000000000000000002' });
    expect((await scanWalletTransfer(input(wrongSender.blockTime))).transfer?.hash).toBe(transactionHash);
    expect(wrongSender.fetcher.mock.calls.filter(([, init]) => {
      const request = JSON.parse(String(init.body));
      return request.method === 'eth_getLogs' && request.params[0].topics[1] === null;
    })).toHaveLength(2);
  });

  it('reports an underpayment from any sending wallet for support review', async () => {
    const otherSender = '0x0000000000000000000000000000000000000002';
    const { fetcher, blockTime } = mockRpc({ sender: otherSender });
    const result = await scanWalletTransfer(input(blockTime));
    expect(result.transfer?.hash).toBe(transactionHash);
    expect(fetcher.mock.calls.filter(([, init]) => {
      const request = JSON.parse(String(init.body));
      return request.method === 'eth_getLogs' && request.params[0].topics[1] === null;
    })).toHaveLength(2);
    const wrongAmount = mockRpc({ sender: otherSender, amount: rawAmount - 1n });
    const unmatched = await scanWalletTransfer(input(wrongAmount.blockTime));
    expect(unmatched.transfer).toBeNull();
    expect(unmatched.amountMismatch).toMatchObject({ amountRaw: rawAmount - 1n, direction: 'UNDERPAID' });
  });

  it('does not credit a transfer to another receiving address', async () => {
    const wrongRecipient = mockRpc({ recipient: '0x0000000000000000000000000000000000009999' });
    expect((await scanWalletTransfer(input(wrongRecipient.blockTime))).transfer).toBeNull();
  });

  it('waits until the transfer has 64 subsequent blocks', async () => {
    const pending = mockRpc({ head: '0xfe' });
    const result = await scanWalletTransfer(input(pending.blockTime));
    expect(result.transfer).toBeNull();
    expect(result.nextBlock).toBe(191n);
    const confirmed = mockRpc({ head: '0xff' });
    expect((await scanWalletTransfer(input(confirmed.blockTime))).transfer).not.toBeNull();
  });

  it('finds a transfer when one RPC omits a log, and refuses disagreeing confirmed blocks', async () => {
    const incompletePrimary = mockRpc({ primaryLogsMissing: true });
    expect((await scanWalletTransfer(input(incompletePrimary.blockTime))).transfer?.inWindow).toBe(true);
    const disagreeingBlocks = mockRpc({ secondaryBoundaryMismatch: true });
    await expect(scanWalletTransfer(input(disagreeingBlocks.blockTime))).rejects.toThrow('disagree');
  });

  it('refuses a mismatched network or receipt from the independent endpoint', async () => {
    const wrongNetwork = mockRpc({ secondaryChainId: '0x1' });
    await expect(scanWalletTransfer(input(wrongNetwork.blockTime))).rejects.toThrow('wrong network');
    const wrongReceipt = mockRpc({ secondaryReceiptStatus: '0x0' });
    await expect(scanWalletTransfer(input(wrongReceipt.blockTime))).rejects.toThrow('independently verified');
  });

  it('refuses a receipt from another block and conflicting canonical blocks', async () => {
    const wrongReceiptBlock = mockRpc({ secondaryReceiptBlock: '0xbe' });
    await expect(scanWalletTransfer(input(wrongReceiptBlock.blockTime))).rejects.toThrow('independently verified');
    const reorg = mockRpc({ secondaryTransferBlockHash: `0x${'e'.repeat(64)}` });
    await expect(scanWalletTransfer(input(reorg.blockTime))).rejects.toThrow('independently verified');
  });

  it('ignores a malformed token amount and leaves the scan pending on RPC failure', async () => {
    const malformed = mockRpc({ malformedData: `0x${rawAmount.toString(16)}` });
    expect((await scanWalletTransfer(input(malformed.blockTime))).transfer).toBeNull();
    const outage = mockRpc({ rpcFailure: true });
    await expect(scanWalletTransfer(input(outage.blockTime))).rejects.toThrow('temporarily unavailable');
  });

  it('marks a verified transfer after expiry for manual review, never automatic assignment', async () => {
    const { blockTime } = mockRpc();
    const result = await scanWalletTransfer({ ...input(blockTime), expiresAt: new Date(blockTime.getTime() - 1_000) });
    expect(result.transfer?.inWindow).toBe(false);
  });
});

