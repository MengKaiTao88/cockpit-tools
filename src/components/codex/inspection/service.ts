import { invoke } from '@tauri-apps/api/core';
import { openUrl } from '@tauri-apps/plugin-opener';
import type { Job, Jobs, Pool, Query, SmsSettings } from './inspection';

export function request<T extends Pool | Jobs | Job | SmsSettings | { stopped: true } | { png: string } = Pool | Jobs | Job>(query: Query) {
  return invoke<T>('codex_inspection', { query });
}

export function openWorkbench() {
  return openUrl('http://127.0.0.1:4399/#login');
}

export async function accountKey(id: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(id));
  return Array.from(new Uint8Array(digest), n => n.toString(16).padStart(2, '0')).join('');
}
