import { WhatsAppClient } from './client';

export interface CheckResult {
  phone: string;
  status: 'active' | 'inactive' | 'error';
  jid: string;
  detail: string;
  checkedAt: string;
}

export interface CheckerConfig {
  maxConcurrency: number;
  intervalMs: number;
  maxRetries: number;
  retryBaseDelayMs: number;
}

const DEFAULT_CONFIG: CheckerConfig = {
  maxConcurrency: parseInt(process.env.MAX_CONCURRENCY ?? '5', 10),
  intervalMs: parseInt(process.env.CHECK_INTERVAL_MS ?? '1000', 10),
  maxRetries: 3,
  retryBaseDelayMs: 2000,
};

export type CheckerState = 'idle' | 'running' | 'paused' | 'done';

export class NumberChecker {
  private client: WhatsAppClient;
  private config: CheckerConfig;
  private _state: CheckerState = 'idle';
  private results: CheckResult[] = [];
  private pauseResolver: (() => void) | null = null;
  private activeCount = 0;

  onResult: ((result: CheckResult) => void) | null = null;
  onProgress: ((checked: number, total: number) => void) | null = null;
  onStateChange: ((state: CheckerState) => void) | null = null;
  onLog: ((message: string) => void) | null = null;

  constructor(client: WhatsAppClient, config: Partial<CheckerConfig> = {}) {
    this.client = client;
    this.config = { ...DEFAULT_CONFIG, ...config };
  }

  async checkAll(phones: string[]): Promise<CheckResult[]> {
    this.results = [];
    this.setState('running');

    const total = phones.length;
    let checked = 0;
    let lastCheckTime = 0;

    for (let i = 0; i < phones.length; i++) {
      await this.ensureNotPaused();
      if (this._state !== 'running') break;

      const phone = phones[i];

      while (this.activeCount >= this.config.maxConcurrency) {
        await this.sleep(100);
      }

      const now = Date.now();
      const elapsed = now - lastCheckTime;
      if (elapsed < this.config.intervalMs && lastCheckTime > 0) {
        await this.sleep(this.config.intervalMs - elapsed);
      }
      lastCheckTime = Date.now();

      this.activeCount++;
      this.checkOne(phone)
        .then((result) => {
          this.results.push(result);
          this.onResult?.(result);
          checked++;
          this.onProgress?.(checked, total);
        })
        .finally(() => {
          this.activeCount--;
        });
    }

    while (this.activeCount > 0) {
      await this.sleep(100);
    }

    this.setState('done');
    return this.results;
  }

  pause(): void {
    if (this._state === 'running') {
      this.setState('paused');
    }
  }

  resume(): void {
    if (this._state === 'paused') {
      this.setState('running');
      this.pauseResolver?.();
      this.pauseResolver = null;
    }
  }

  stop(): void {
    this.setState('idle');
    this.pauseResolver?.();
    this.pauseResolver = null;
  }

  getState(): CheckerState {
    return this._state;
  }

  private async ensureNotPaused(): Promise<void> {
    while (this._state === 'paused') {
      await new Promise<void>((resolve) => {
        this.pauseResolver = resolve;
      });
    }
  }

  private setState(value: CheckerState): void {
    this._state = value;
    this.onStateChange?.(value);
  }

  private async checkOne(phone: string): Promise<CheckResult> {
    const checkedAt = new Date().toISOString();
    this.log(`Checking ${phone}...`);

    for (let attempt = 1; attempt <= this.config.maxRetries; attempt++) {
      try {
        const { exists, jid } = await this.client.checkNumber(phone);
        if (exists) {
          this.log(`${phone} -> active`);
          return { phone, status: 'active', jid, detail: 'Registered on WhatsApp', checkedAt };
        } else {
          this.log(`${phone} -> inactive`);
          return { phone, status: 'inactive', jid: '', detail: 'Not registered', checkedAt };
        }
      } catch (err: any) {
        const msg = err?.message ?? String(err);
        if (msg.toLowerCase().includes('rate') || msg.toLowerCase().includes('429')) {
          this.log(`Rate limited on ${phone}, backing off...`);
          await this.sleep(this.config.retryBaseDelayMs * Math.pow(2, attempt));
          continue;
        }
        if (attempt < this.config.maxRetries) {
          this.log(`Retry ${attempt}/${this.config.maxRetries} for ${phone}: ${msg}`);
          await this.sleep(this.config.retryBaseDelayMs * attempt);
          continue;
        }
        this.log(`${phone} -> error: ${msg}`);
        return { phone, status: 'error', jid: '', detail: msg, checkedAt };
      }
    }

    return {
      phone,
      status: 'error',
      jid: '',
      detail: 'Max retries exceeded',
      checkedAt,
    };
  }

  getResults(): CheckResult[] {
    return [...this.results];
  }

  private log(msg: string): void {
    this.onLog?.(msg);
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}