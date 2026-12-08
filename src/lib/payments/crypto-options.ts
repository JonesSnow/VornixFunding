// Multi-network, multi-token crypto payment options.
// Backed by network-config.ts (verified chain IDs, contracts, decimals, confirmations).
// Preserves the legacy CryptoOption interface for existing callers.
import { PAYMENT_OPTIONS, PaymentOption, networkConfig } from './network-config';

export type CryptoOption = PaymentOption;

export const CRYPTO_OPTIONS: CryptoOption[] = PAYMENT_OPTIONS;

export function cryptoOption(code: string): CryptoOption | undefined {
  return PAYMENT_OPTIONS.find((o) => o.code.toLowerCase() === code.toLowerCase());
}

export function cryptoOptionLabel(code: string): string {
  return cryptoOption(code)?.label ?? code.toUpperCase();
}

export function cryptoOptionChainId(code: string): number | undefined {
  const option = cryptoOption(code);
  return option ? networkConfig(option.network)?.chainId : undefined;
}

export function cryptoOptionContract(code: string): string | undefined {
  return cryptoOption(code)?.token.contract;
}

export function cryptoOptionDecimals(code: string): number | undefined {
  return cryptoOption(code)?.token.decimals;
}

export function isNativeTokenOption(code: string): boolean | undefined {
  return cryptoOption(code)?.token.kind === 'native';
}

function isCheckoutSupported(option: CryptoOption): boolean {
  const network = networkConfig(option.network);
  return option.token.enabled && option.token.verified && option.token.kind === 'erc20'
    && ['USDC', 'USDT'].includes(option.token.symbol) && Boolean(option.token.contract)
    && Boolean(network?.chainId && network.rpcPrimary && network.rpcSecondary);
}

/**
 * Returns the legacy-shaped option object used by wallet-chain.ts and direct-wallet.ts.
 * chainId, rpcPrimary, rpcSecondary are resolved from network-config.ts.
 * contract is resolved from token.contract.
 */
export function legacyOptionShape(code: string): {
  code: string;
  label: string;
  chainId: number;
  network: string;
  contract: string | undefined;
  rpcPrimary: string;
  rpcSecondary: string;
  scanBlockRange: number;
} | undefined {
  const option = cryptoOption(code);
  const network = option ? networkConfig(option.network) : undefined;
  if (!option || !network) return undefined;
  return {
    code: option.code,
    label: option.label,
    chainId: network.chainId,
    network: network.name,
    contract: option.token.contract,
    rpcPrimary: network.rpcPrimary,
    rpcSecondary: network.rpcSecondary,
    scanBlockRange: option.scanBlockRange,
  };
}

export function allEnabledOptions(): CryptoOption[] {
  return PAYMENT_OPTIONS.filter(isCheckoutSupported);
}

export function optionsForNetwork(networkId: string): CryptoOption[] {
  return PAYMENT_OPTIONS.filter((o) => o.network === networkId && isCheckoutSupported(o));
}
