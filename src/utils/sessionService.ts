import {
  createServerSession,
  getAuthToken,
  logoutServerSession,
  ServerAccountState,
} from './apiClient';
import { ServerTransaction } from '../types/shelem';

export interface ActiveClientSession {
  userId: string;
  handle: string;
  displayName: string;
  walletAddress: string;
  isAuthenticated: boolean;
}

export async function startVerifiedSession(params: {
  userId?: string;
  handle?: string;
  displayName?: string;
  avatarUrl?: string;
  isVip?: boolean;
  phone?: string;
}): Promise<{
  session: ActiveClientSession;
  account: ServerAccountState;
  transactions: ServerTransaction[];
}> {
  const res = await createServerSession(params);
  return {
    session: {
      userId: res.account.userId,
      handle: res.account.handle,
      displayName: res.account.displayName,
      walletAddress: res.account.walletAddress,
      isAuthenticated: Boolean(res.token),
    },
    account: res.account,
    transactions: res.transactions,
  };
}

export function hasActiveSession(): boolean {
  return Boolean(getAuthToken());
}

export async function endVerifiedSession(): Promise<void> {
  await logoutServerSession();
}
