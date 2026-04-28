export interface NormalizedPhone {
  phone: string;
  error?: string;
}

export function normalizePhone(raw: string, _countryCode?: string): NormalizedPhone {
  let phone = raw.trim();

  if (!phone) {
    return { phone: '', error: 'Empty phone number' };
  }

  phone = phone.replace(/[\s\-\(\)\.]/g, '');

  if (phone.startsWith('+')) {
    return { phone };
  }

  phone = phone.replace(/^0/, '');

  if (!phone.startsWith('62')) {
    phone = '62' + phone;
  }

  if (!/^\d+$/.test(phone)) {
    return { phone: raw, error: 'Invalid phone format' };
  }

  return { phone: '+' + phone };
}