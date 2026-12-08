/**
 * VORNIX crypto payment network configuration.
 * All chain IDs, native assets, token contracts, decimals, confirmation policies,
 * RPC URLs and explorer URLs verified against authoritative sources (Circle, Tether,
 * chainlist.org/ethereum-lists/chains, network documentation).
 *
 * Polygon native gas currency is POL (not MATIC).
 * USDT on BSC is Binance-Peg BSC-USD (18 decimals), identified separately in checkout.
 * USDT on Base is NOT officially issued by Tether (bridged version by GFX Labs via
 * Base's permissionless bridge; no Tether endorsement per CoinDesk, 19 Nov 2026)
 * — disabled per requirement 5 (verified-only).
 * USDT on Arbitrum is USDT0 (Tether's official omnichain deployment at the same
 * contract address) — enabled as Tether-issued.
 * Configured combinations: 15. Only verified stablecoin combinations are enabled because
 * native ETH/BNB quotes need live USD conversion. One owner address is shared;
 * overlapping identical quotes must be reviewed instead of credited automatically.
 */

const RPC = {
  // Arbitrum's free dRPC endpoint limits eth_getLogs to 100 blocks; scans are chunked to match.
  ethereum: { primary: 'https://ethereum-rpc.publicnode.com', secondary: 'https://ethereum.publicnode.com' },
  polygon: { primary: 'https://polygon.gateway.tenderly.co', secondary: 'https://polygon-bor.publicnode.com' },
  base: { primary: 'https://base.public.blockpi.network/v1/rpc/public', secondary: 'https://base-rpc.publicnode.com' },
  arbitrum: { primary: 'https://arb1.arbitrum.io/rpc', secondary: 'https://arbitrum.drpc.org' },
  optimism: { primary: 'https://mainnet.optimism.io', secondary: 'https://optimism.publicnode.com' },
  bsc: { primary: 'https://bsc-rpc.publicnode.com', secondary: 'https://bsc.publicnode.com' },
} as const;

const EXPLORER = {
  ethereum: 'https://etherscan.io',
  polygon: 'https://polygonscan.com',
  base: 'https://basescan.org',
  arbitrum: 'https://arbiscan.io',
  optimism: 'https://optimistic.etherscan.io',
  bsc: 'https://bscscan.com',
} as const;

export type NetworkId = 'ethereum' | 'polygon' | 'base' | 'arbitrum' | 'optimism' | 'bsc';

export type TokenKind = 'native' | 'erc20';

export interface NetworkConfig {
  id: NetworkId;
  name: string;
  chainId: number;
  nativeAsset: string;
  confirmationBlocks: number;
  finalityBlocks: number;
  logScanBlockRange: number;
  rpcPrimary: string;
  rpcSecondary: string;
  explorer: string;
}

export interface TokenConfig {
  symbol: string;
  name: string;
  kind: TokenKind;
  decimals: number;
  contract?: string; // null for native
  enabled: boolean;
  verified: boolean;
}

export interface PaymentOption {
  code: string;
  label: string;
  network: NetworkId;
  token: TokenConfig;
  scanBlockRange: number;
}

export const NETWORKS: Record<NetworkId, NetworkConfig> = {
  ethereum: {
    id: 'ethereum',
    name: 'Ethereum',
    chainId: 1,
    nativeAsset: 'ETH',
    confirmationBlocks: 12,
    finalityBlocks: 64,
    logScanBlockRange: 1_000,
    rpcPrimary: RPC.ethereum.primary,
    rpcSecondary: RPC.ethereum.secondary,
    explorer: EXPLORER.ethereum,
  },
  polygon: {
    id: 'polygon',
    name: 'Polygon PoS',
    chainId: 137,
    nativeAsset: 'POL',
    confirmationBlocks: 64,
    finalityBlocks: 128,
    logScanBlockRange: 1_000,
    rpcPrimary: RPC.polygon.primary,
    rpcSecondary: RPC.polygon.secondary,
    explorer: EXPLORER.polygon,
  },
  base: {
    id: 'base',
    name: 'Base',
    chainId: 8453,
    nativeAsset: 'ETH',
    confirmationBlocks: 5,
    finalityBlocks: 15,
    logScanBlockRange: 1_000,
    rpcPrimary: RPC.base.primary,
    rpcSecondary: RPC.base.secondary,
    explorer: EXPLORER.base,
  },
  arbitrum: {
    id: 'arbitrum',
    name: 'Arbitrum One',
    chainId: 42161,
    nativeAsset: 'ETH',
    confirmationBlocks: 8,
    finalityBlocks: 32,
    logScanBlockRange: 100,
    rpcPrimary: RPC.arbitrum.primary,
    rpcSecondary: RPC.arbitrum.secondary,
    explorer: EXPLORER.arbitrum,
  },
  optimism: {
    id: 'optimism',
    name: 'Optimism',
    chainId: 10,
    nativeAsset: 'ETH',
    confirmationBlocks: 15,
    finalityBlocks: 60,
    logScanBlockRange: 1_000,
    rpcPrimary: RPC.optimism.primary,
    rpcSecondary: RPC.optimism.secondary,
    explorer: EXPLORER.optimism,
  },
  bsc: {
    id: 'bsc',
    name: 'BNB Smart Chain',
    chainId: 56,
    nativeAsset: 'BNB',
    confirmationBlocks: 15,
    finalityBlocks: 60,
    logScanBlockRange: 1_000,
    rpcPrimary: RPC.bsc.primary,
    rpcSecondary: RPC.bsc.secondary,
    explorer: EXPLORER.bsc,
  },
} as const;

export const TOKENS: Record<string, TokenConfig> = {
  // Native-coin checkout stays disabled until USD-to-coin conversion is implemented.
  eth_ethereum: { symbol: 'ETH', name: 'Ethereum', kind: 'native', decimals: 18, enabled: false, verified: true },
  eth_base: { symbol: 'ETH', name: 'Ethereum', kind: 'native', decimals: 18, enabled: false, verified: true },
  eth_arbitrum: { symbol: 'ETH', name: 'Ethereum', kind: 'native', decimals: 18, enabled: false, verified: true },
  eth_optimism: { symbol: 'ETH', name: 'Ethereum', kind: 'native', decimals: 18, enabled: false, verified: true },
  bnb_bsc: { symbol: 'BNB', name: 'BNB', kind: 'native', decimals: 18, enabled: false, verified: true },
  // USDC (Circle-issued native, verified against Circle's contract list)
  usdc_ethereum: { symbol: 'USDC', name: 'USD Coin', kind: 'erc20', decimals: 6, contract: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48', enabled: true, verified: true },
  usdc_polygon: { symbol: 'USDC', name: 'USD Coin', kind: 'erc20', decimals: 6, contract: '0x3c499c542cef5e3811e1192ce70d8cc03d5c3359', enabled: true, verified: true },
  usdc_base: { symbol: 'USDC', name: 'USD Coin', kind: 'erc20', decimals: 6, contract: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913', enabled: true, verified: true },
  usdc_arbitrum: { symbol: 'USDC', name: 'USD Coin', kind: 'erc20', decimals: 6, contract: '0xaf88d065e77c8cC2239327C5EDb3A432268e5831', enabled: true, verified: true },
  usdc_optimism: { symbol: 'USDC', name: 'USD Coin', kind: 'erc20', decimals: 6, contract: '0x0b2C639c533813f4Aa9D7837CAf62653d097Ff85', enabled: true, verified: true },
  // USDT (Tether-issued, verified only)
  usdt_ethereum: { symbol: 'USDT', name: 'Tether USD', kind: 'erc20', decimals: 6, contract: '0xdAC17F958D2ee523a2206206994597C13D831ec7', enabled: true, verified: true },
  usdt_polygon: { symbol: 'USDT', name: 'Tether USD', kind: 'erc20', decimals: 6, contract: '0xc2132D05D31c914a87C6611C10748AEb04B58e8F', enabled: true, verified: true },
  usdt_arbitrum: { symbol: 'USDT', name: 'Tether USD', kind: 'erc20', decimals: 6, contract: '0xFd086bC7CD5C481DCC9C85ebE478A1C0b69FCbb9', enabled: true, verified: true },
  usdt_optimism: { symbol: 'USDT', name: 'Tether USD', kind: 'erc20', decimals: 6, contract: '0x94b008aA00579c1307B0EF2c499aD98a8ce58e58', enabled: true, verified: true },
  // USDT on Base DISABLED: Not officially issued by Tether on Base (bridged version,
  // not endorsed by Tether Inc.). Kept disabled per requirement 5.
  usdt_base: { symbol: 'USDT', name: 'Tether USD', kind: 'erc20', decimals: 6, contract: '0xfde4C96c8593536E31F229EA8f37b2ADa2699bb2', enabled: false, verified: false },
  // Binance-Peg BSC-USD. Not a direct Tether-issued contract; checkout labels it explicitly.
  usdt_bsc: { symbol: 'USDT', name: 'Binance-Peg BSC-USD', kind: 'erc20', decimals: 18, contract: '0x55d398326f99059fF775485246999027B3197955', enabled: true, verified: true },
} as const;

export const PAYMENT_OPTIONS: PaymentOption[] = [
  // USDC
  { code: 'usdc-ethereum', label: 'USDC · Ethereum', network: 'ethereum', token: TOKENS.usdc_ethereum, scanBlockRange: 2000 },
  { code: 'usdc-polygon', label: 'USDC · Polygon', network: 'polygon', token: TOKENS.usdc_polygon, scanBlockRange: 2000 },
  { code: 'usdc-base', label: 'USDC · Base', network: 'base', token: TOKENS.usdc_base, scanBlockRange: 2000 },
  { code: 'usdc-arbitrum', label: 'USDC · Arbitrum One', network: 'arbitrum', token: TOKENS.usdc_arbitrum, scanBlockRange: 2000 },
  { code: 'usdc-optimism', label: 'USDC · Optimism', network: 'optimism', token: TOKENS.usdc_optimism, scanBlockRange: 2000 },
  // USDT (verified networks only — Base excluded as unverified)
  { code: 'usdt-ethereum', label: 'USDT · Ethereum', network: 'ethereum', token: TOKENS.usdt_ethereum, scanBlockRange: 2000 },
  { code: 'usdt-polygon', label: 'USDT · Polygon', network: 'polygon', token: TOKENS.usdt_polygon, scanBlockRange: 2000 },
  { code: 'usdt-arbitrum', label: 'USDT · Arbitrum One', network: 'arbitrum', token: TOKENS.usdt_arbitrum, scanBlockRange: 2000 },
  { code: 'usdt-optimism', label: 'USDT · Optimism', network: 'optimism', token: TOKENS.usdt_optimism, scanBlockRange: 2000 },
  { code: 'usdt-bsc', label: 'USDT · BNB Smart Chain', network: 'bsc', token: TOKENS.usdt_bsc, scanBlockRange: 2000 },
  // Native ETH
  { code: 'eth-ethereum', label: 'ETH · Ethereum', network: 'ethereum', token: TOKENS.eth_ethereum, scanBlockRange: 2000 },
  { code: 'eth-base', label: 'ETH · Base', network: 'base', token: TOKENS.eth_base, scanBlockRange: 2000 },
  { code: 'eth-arbitrum', label: 'ETH · Arbitrum One', network: 'arbitrum', token: TOKENS.eth_arbitrum, scanBlockRange: 2000 },
  { code: 'eth-optimism', label: 'ETH · Optimism', network: 'optimism', token: TOKENS.eth_optimism, scanBlockRange: 2000 },
  // Native BNB
  { code: 'bnb-bsc', label: 'BNB · BNB Smart Chain', network: 'bsc', token: TOKENS.bnb_bsc, scanBlockRange: 2000 },
] as const;

export function networkConfig(id: string): NetworkConfig | undefined {
  return (NETWORKS as Record<string, NetworkConfig>)[id];
}

export function paymentOption(code: string): PaymentOption | undefined {
  return PAYMENT_OPTIONS.find((o) => o.code.toLowerCase() === code.toLowerCase());
}

export function allEnabledOptions(): PaymentOption[] {
  return PAYMENT_OPTIONS.filter((o) => o.token.enabled && o.token.verified);
}

export function optionsForNetwork(network: NetworkId): PaymentOption[] {
  return PAYMENT_OPTIONS.filter((o) => o.network === network && o.token.enabled);
}

export function requiredConfirmations(network: NetworkId): number {
  return NETWORKS[network].confirmationBlocks;
}

export function isNativeToken(token: TokenConfig): boolean {
  return token.kind === 'native';
}

export function baseUnitMultiplier(token: TokenConfig): bigint {
  return 10n ** BigInt(token.decimals);
}
