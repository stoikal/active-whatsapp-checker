import * as fs from 'fs';
import * as path from 'path';
import { stringify } from 'csv-stringify';
import type { CheckResult } from '../whatsapp/checker';

export class CSVWriter {
  private filePath: string;
  private stream: fs.WriteStream | null = null;
  private stringifier: ReturnType<typeof stringify> | null = null;
  private headers: string[] = [];

  constructor(outputDir: string, inputFileName: string, customPath?: string) {
    if (customPath) {
      this.filePath = customPath;
    } else {
      const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
      const baseName = path.basename(inputFileName, '.csv');
      this.filePath = path.join(outputDir, `${baseName}_result_${timestamp}.csv`);
    }
  }

  async init(headers: string[], append = false): Promise<void> {
    this.headers = [...headers, 'status', 'jid', 'detail', 'checked_at'];
    this.stream = fs.createWriteStream(this.filePath, { flags: append ? 'a' : 'w' });

    this.stringifier = stringify({
      header: !append,
      columns: this.headers,
    });

    this.stringifier.pipe(this.stream);

    await new Promise<void>((resolve, reject) => {
      this.stream!.on('open', () => resolve());
      this.stream!.on('error', reject);
    });
  }

  writeRow(rawRow: Record<string, string>, result: CheckResult): void {
    if (!this.stringifier) throw new Error('CSVWriter not initialized');

    const row: Record<string, string> = {
      ...rawRow,
      status: result.status,
      jid: result.jid,
      detail: result.detail,
      checked_at: result.checkedAt,
    };
    this.stringifier.write(row);
  }

  async end(): Promise<string> {
    return new Promise((resolve, reject) => {
      if (!this.stringifier || !this.stream) {
        resolve(this.filePath);
        return;
      }

      this.stringifier.end();
      this.stream.on('finish', () => resolve(this.filePath));
      this.stream.on('error', reject);
    });
  }

  getFilePath(): string {
    return this.filePath;
  }
}