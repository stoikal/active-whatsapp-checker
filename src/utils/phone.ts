export interface NormalizedPhone {
  phone: string;
  error?: string;
}

export function normalizePhone(raw: string, _countryCode?: string): NormalizedPhone {
  const phone = raw.trim();

  if (!phone) {
    return { phone: '', error: 'Empty phone number' };
  }

  return { phone };
}