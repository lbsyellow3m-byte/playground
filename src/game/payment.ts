import type { CoinPack, UserProfile } from './types';

export interface CoinPaymentResult {
  ok: boolean;
  orderId?: string;
  mode: 'coming_soon' | 'pg';
  error?: string;
}

/**
 * Payment Gateway Adapter for Coin Recharges.
 * - Real-money coin recharge is currently disabled ("추후 오픈 예정") until PG credentials are enabled.
 * - When ready to launch real payments, configure PG_PROVIDER + PG_SECRET_KEY on server.ts
 *   and connect the PG widget SDK in the `mode === 'pg'` branch below.
 */
export const COIN_RECHARGE_COMING_SOON = true;

export async function requestCoinPackPayment(
  pack: CoinPack,
  buyer: Pick<UserProfile, 'uid' | 'name' | 'phoneHash'>
): Promise<CoinPaymentResult> {
  if (COIN_RECHARGE_COMING_SOON) {
    return {
      ok: false,
      mode: 'coming_soon',
      error: '유료 코인 충전은 추후 오픈 예정입니다. 접속 적립과 미니게임 보상으로 코인을 모아보세요!',
    };
  }

  try {
    const prepResp = await fetch('/api/payments/prepare', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        packId: pack.id,
        buyerUid: buyer.uid,
        buyerName: buyer.name,
      }),
    });
    const prepData = (await prepResp.json().catch(() => ({}))) as {
      ok?: boolean;
      orderId?: string;
      amount?: number;
      mode?: 'coming_soon' | 'pg';
      comingSoon?: boolean;
      error?: string;
    };
    if (!prepResp.ok || !prepData.ok || !prepData.orderId) {
      return {
        ok: false,
        mode: prepData.comingSoon ? 'coming_soon' : prepData.mode || 'coming_soon',
        error: prepData.error || '유료 코인 충전은 추후 오픈 예정입니다.',
      };
    }

    return {
      ok: false,
      mode: 'pg',
      error: '실결제 PG 위젯 연동이 필요합니다. 관리자 결제 설정을 확인해주세요.',
    };
  } catch {
    return {
      ok: false,
      mode: 'coming_soon',
      error: '결제 서버와 통신 중 오류가 발생했습니다. 잠시 후 다시 시도해주세요.',
    };
  }
}
