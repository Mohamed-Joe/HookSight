export interface CapturedRequest {
  id: string;
  receivedAt: string;
  method: string;
  path: string;
  query: Record<string, string>;
  headers: Record<string, string>;
  /** Raw bytes, base64, so signatures are checked against exactly what arrived. */
  body: string;
  size: number;
}

export type Scheme = 'github' | 'stripe' | 'shopify' | 'hmac';
