/**
 * VORNIX Core Types
 * Central type definitions for the application
 */

// Product categories - 4 main evaluation paths
export enum ProductCategory {
  BEGINNER = 'BEGINNER',
  PRO = 'PRO',
  EXPERT = 'EXPERT',
  DIRECT_FUNDED = 'DIRECT_FUNDED',
}

// User tier type
export type UserTier = 'beginner' | 'pro' | 'expert' | 'direct-funded';

// Account sizes (9 sizes as per spec)
export enum AccountSize {
  K1 = 'K1',
  K5 = 'K5',
  K10 = 'K10',
  K25 = 'K25',
  K50 = 'K50',
  K60 = 'K60',
  K100 = 'K100',
  K250 = 'K250',
  K500 = 'K500',
  K1M = 'K1M',
}

// Account size display labels with $ amounts
export const AccountSizeLabel: Record<AccountSize, string> = {
  [AccountSize.K1]: '$1K',
  [AccountSize.K5]: '$5K',
  [AccountSize.K10]: '$10K',
  [AccountSize.K25]: '$25K',
  [AccountSize.K50]: '$50K',
  [AccountSize.K60]: '$60K',
  [AccountSize.K100]: '$100K',
  [AccountSize.K250]: '$250K',
  [AccountSize.K500]: '$500K',
  [AccountSize.K1M]: '$1M',
};

// Account size numeric values in USD
export const AccountSizeValue: Record<AccountSize, number> = {
  [AccountSize.K1]: 1000,
  [AccountSize.K5]: 5000,
  [AccountSize.K10]: 10000,
  [AccountSize.K25]: 25000,
  [AccountSize.K50]: 50000,
  [AccountSize.K60]: 60000,
  [AccountSize.K100]: 100000,
  [AccountSize.K250]: 250000,
  [AccountSize.K500]: 500000,
  [AccountSize.K1M]: 1000000,
};

// Evaluation stages
export enum EvaluationStage {
  ONE = 'ONE',
  TWO = 'TWO',
  THREE = 'THREE',
  FOUR = 'FOUR',
}

// Evaluation status
export enum EvaluationStatus {
  PENDING = 'PENDING',
  ACTIVE = 'ACTIVE',
  PASSED = 'PASSED',
  FAILED = 'FAILED',
  SUSPENDED = 'SUSPENDED',
  CANCELLED = 'CANCELLED',
  COMPLETED = 'COMPLETED',
}

export enum EvaluationPhase {
  EVALUATION = 'EVALUATION',
  FUNDED = 'FUNDED',
}

// Account lifecycle status
export enum AccountStatus {
  PENDING_VERIFICATION = 'PENDING_VERIFICATION',
  AVAILABLE = 'AVAILABLE',
  RESERVED = 'RESERVED',
  ASSIGNED = 'ASSIGNED',
  UNHEALTHY = 'UNHEALTHY',
  SUSPENDED = 'SUSPENDED',
  RETIRED = 'RETIRED',
}

export enum MonitoringStatus {
  DISCONNECTED = 'DISCONNECTED',
  STARTING = 'STARTING',
  CONNECTED = 'CONNECTED',
  SYNCHRONIZING = 'SYNCHRONIZING',
  HEALTHY = 'HEALTHY',
  STALE = 'STALE',
  ERROR = 'ERROR',
  RECONNECTING = 'RECONNECTING',
  DISABLED = 'DISABLED',
}

export enum MT5AccountMode {
  UNVERIFIED = 'UNVERIFIED',
  DEMO = 'DEMO',
  CONTEST = 'CONTEST',
  REAL = 'REAL',
}

// Payment states (10-state machine)
export enum PaymentStatus {
  CREATED = 'CREATED',
  PENDING = 'PENDING',
  CONFIRMED = 'CONFIRMED',
  UNDERPAID = 'UNDERPAID',
  OVERPAID = 'OVERPAID',
  EXPIRED = 'EXPIRED',
  FAILED = 'FAILED',
  REFUNDED = 'REFUNDED',
  DISPUTED = 'DISPUTED',
  COMPLETED = 'COMPLETED',
}

export enum RefundStatus {
  PENDING = 'PENDING',
  APPROVED = 'APPROVED',
  PROCESSED = 'PROCESSED',
  REJECTED = 'REJECTED',
}

// Order status
export enum OrderStatus {
  PENDING = 'PENDING',
  PAID = 'PAID',
  FULFILLED = 'FULFILLED',
  FAILED = 'FAILED',
  CANCELLED = 'CANCELLED',
}

// Reward status
export enum RewardStatus {
  PENDING = 'PENDING',
  APPROVED = 'APPROVED',
  PAID = 'PAID',
  REJECTED = 'REJECTED',
  CANCELLED = 'CANCELLED',
}

// Trading rules
export interface TradingRules {
  profitTarget: number;
  dailyLoss: number;
  overallLoss: number;
  overallLossType: 'STATIC' | 'TRAILING';
  tradingDays: number;
}

// Stage interface for product stages
export interface Stage {
  id: string;
  name: string;
  stage: EvaluationStage;
  profitTarget: number;
  dailyLoss: number;
  overallLoss: number;
  overallLossType: 'STATIC' | 'TRAILING';
  tradingDays: number;
  target: number;
  maxLoss: number;
  createdAt?: Date;
  updatedAt?: Date;
}

// Product interface with stages array
export interface Product {
  id: string;
  name: string;
  category: ProductCategory;
  tier: UserTier;
  size: AccountSize;
  currency: string;
  price: number;
  profitTarget: number | null;
  dailyDrawdown: number;
  maxLoss: number;
  rewardShare: number;
  terms?: Record<string, unknown> | null;
  isPublished?: boolean;
  publishedAt?: Date | null;
  archivedAt?: Date | null;
  stages: Stage[];
  createdAt?: Date;
  updatedAt?: Date;
}

// Product with rulesets for API responses
export interface ProductWithRulesets {
  id: string;
  name: string;
  category: ProductCategory;
  size?: AccountSize;
  price: number;
  rulesets?: Ruleset[];
  createdAt?: Date;
  updatedAt?: Date;
}

// Ruleset per stage
export interface Ruleset {
  id: string;
  stage: EvaluationStage;
  profitTarget: number;
  dailyLoss: number;
  overallLoss: number;
  overallLossType: 'STATIC' | 'TRAILING';
  tradingDays: number;
}

// MT5 Account inventory
export interface MT5Account {
  id: string;
  accountId?: string;
  broker: string;
  server: string;
  login: string;
  size: AccountSize;
  category: ProductCategory;
  currency: string;
  leverage?: number | null;
  accountMode: MT5AccountMode;
  lastVerifiedAt?: Date | null;
  verificationNote?: string | null;
  monitoringStatus: MonitoringStatus;
  status: AccountStatus;
  customerId?: string;
  assignedAt?: Date;
  lastHeartbeat?: Date;
  createdAt?: Date;
  updatedAt?: Date;
}

// Event from MT5 monitoring
export interface MT5Event {
  id: string;
  accountId: string;
  type: 'balance' | 'equity' | 'profit' | 'trade' | 'heartbeat';
  timestamp: Date;
  data: {
    balance: number;
    equity: number;
    profit: number;
    floating: number;
  };
  hmacSignature: string;
}

// Overall loss type enum
export enum OverallLossType {
  STATIC = 'STATIC',
  TRAILING = 'TRAILING',
}

// Actor types for audit logging
export enum ActorType {
  USER = 'USER',
  ADMIN = 'ADMIN',
  SYSTEM = 'SYSTEM',
  SERVICE = 'SERVICE',
}

// Ticket status
export enum TicketStatus {
  OPEN = 'OPEN',
  IN_PROGRESS = 'IN_PROGRESS',
  RESOLVED = 'RESOLVED',
  CLOSED = 'CLOSED',
}

// Ticket priority
export enum TicketPriority {
  LOW = 'LOW',
  NORMAL = 'NORMAL',
  HIGH = 'HIGH',
  CRITICAL = 'CRITICAL',
}

// Violation types
export enum ViolationType {
  DAILY_LOSS = 'DAILY_LOSS',
  OVERALL_LOSS = 'OVERALL_LOSS',
  PROFIT_TARGET = 'PROFIT_TARGET',
  POSITION_RISK = 'POSITION_RISK',
  PROHIBITED_TRADE = 'PROHIBITED_TRADE',
  INACTIVITY = 'INACTIVITY',
  TAMPERING = 'TAMPERING',
}

// Violation severity
export enum ViolationSeverity {
  LOW = 'LOW',
  MEDIUM = 'MEDIUM',
  HIGH = 'HIGH',
  CRITICAL = 'CRITICAL',
}

// Monitoring data interface for MT5 data
export interface MonitoringData {
  id: string;
  timestamp: Date;
  symbol: string;
  price: number;
  volume: number;
  equity: number;
  balance: number;
  margin: number;
  freeMargin: number;
  accountId: string;
}

// Evaluation interface
export interface Evaluation {
  id: string;
  customerId: string;
  productId: string;
  accountId: string | null;
  status: EvaluationStatus;
  phase?: EvaluationPhase;
  currentStage: EvaluationStage;
  startingBalance: number;
  currentBalance: number;
  highestEquity: number;
  dailyLossFloor: number;
  overallLossFloor: number;
  tradeCount: number;
  qualifyingDays: number;
  startDate: Date | null;
  completionDate: Date | null;
  lastTradeDate: Date | null;
  product?: Product;
  stage?: Stage;
  progress?: Record<string, unknown>;
  riskEvents?: RiskEvent[];
}

// Risk event interface
export interface RiskEvent {
  id: string;
  evaluationId: string;
  ruleId: string;
  ruleName: string;
  type: 'WARNING' | 'BREACH';
  message: string;
  currentValue: number;
  threshold: number;
  timestamp: Date;
  metadata?: Record<string, unknown>;
}

// User roles (5 defined in security plan)
export enum UserRole {
  SUPER_ADMIN = 'SUPER_ADMIN',
  ADMIN = 'ADMIN',
  SUPPORT = 'SUPPORT',
  RISK_ANALYST = 'RISK_ANALYST',
  VIEWER = 'VIEWER',
  CUSTOMER = 'CUSTOMER',
}
