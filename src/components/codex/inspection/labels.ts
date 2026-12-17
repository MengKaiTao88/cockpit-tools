import i18n from 'i18next';

export function labelText(key: string, fallback: string, values: Record<string, string | number> = {}) {
  if (i18n.isInitialized) return i18n.t('codex.inspection.' + key, { defaultValue: fallback, ...values });
  return fallback.replace(/{{(\w+)}}/g, (_, name: string) => String(values[name] ?? ''));
}
