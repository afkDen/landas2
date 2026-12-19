// The parts of web-push 4.0.0 (an ES module with named exports) that LANDAS uses; the package ships no types.
declare module 'web-push' {
  export type PushSubscription = { endpoint: string; keys: { p256dh: string; auth: string } };
  export type RequestOptions = {
    vapidDetails?: { subject: string; publicKey: string; privateKey: string };
    TTL?: number;
    urgency?: 'very-low' | 'low' | 'normal' | 'high';
    timeout?: number;
    topic?: string;
  };
  export type SendResult = { statusCode: number; body: string; headers: Record<string, string> };
  export function sendNotification(sub: PushSubscription, payload?: string, options?: RequestOptions): Promise<SendResult>;
  export function generateVAPIDKeys(): { publicKey: string; privateKey: string };
}
