import { invoke } from '@tauri-apps/api/core';
import type {
  BackendState,
  PlanPreview,
  OrderResult,
  Transfers,
  ProviderResult,
  Visual,
  Job,
  Jobs,
  Pool,
  Query,
  SmsSettings,
} from './inspection';

export function request<
  T extends
    | BackendState
    | PlanPreview
    | OrderResult
    | Transfers
    | ProviderResult
    | Visual
    | Pool
    | Jobs
    | Job
    | SmsSettings
    | { stopped: true }
    | { png: string } = Pool | Jobs | Job,
>(query: Query) {
  return invoke<T>('codex_inspection', { query });
}

export async function accountKey(id: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(id));
  return Array.from(new Uint8Array(digest), (n) => n.toString(16).padStart(2, '0')).join('');
}
