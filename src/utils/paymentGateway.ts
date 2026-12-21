/**
 * Payment Gateway Service: Shetab/Shaparak Bank Gateway & Crypto USDT (TRC-20)
 */

export interface FiatPaymentRequest {
  orderId: string;
  amountToman: number;
  coinReward: number;
  payerPhone: string;
  gatewayName: 'سامان' | 'ملت' | 'زرین‌پال';
  status: 'PENDING' | 'SUCCESS' | 'FAILED';
  createdAt: number;
}

export interface CryptoDepositRequest {
  txId: string;
  network: 'TRC20' | 'BEP20';
  walletAddress: string;
  amountUsdt: number;
  qrPayload: string;
  status: 'PENDING' | 'VERIFIED' | 'EXPIRED';
  expiresAt: number;
}

const TRC20_COMPANY_WALLET = 'TLsV52sRKhNpQv8bQ7d4Z1mK92wE8pXjAa';

export function createFiatOrder(amountToman: number, coinReward: number, payerPhone: string): FiatPaymentRequest {
  return {
    orderId: `ORD-${Date.now().toString().slice(-6)}`,
    amountToman,
    coinReward,
    payerPhone,
    gatewayName: 'زرین‌پال',
    status: 'PENDING',
    createdAt: Date.now(),
  };
}

export function createCryptoDeposit(amountUsdt: number): CryptoDepositRequest {
  const now = Date.now();
  return {
    txId: `TX-TRX-${Math.random().toString(36).slice(2, 8).toUpperCase()}`,
    network: 'TRC20',
    walletAddress: TRC20_COMPANY_WALLET,
    amountUsdt,
    qrPayload: `tron:${TRC20_COMPANY_WALLET}?amount=${amountUsdt}`,
    status: 'PENDING',
    expiresAt: now + 30 * 60 * 1000, // 30 minutes
  };
}
