import * as fs from 'fs';
import * as path from 'path';
import { parse } from 'csv-parse';

export interface CSVRawRow {
  [key: string]: string;
}

export interface ParsedRow {
  phone: string;
  countryCode: string;
  raw: CSVRawRow;
}

export class CSVReader {
  private filePath: string;

  constructor(filePath: string) {
    this.filePath = filePath;
  }

  async read(): Promise<ParsedRow[]> {
    return new Promise((resolve, reject) => {
      const rows: ParsedRow[] = [];

      const stream = fs.createReadStream(this.filePath);
      const parser = parse({
        columns: true,
        skip_empty_lines: true,
        trim: true,
        bom: true,
      });

      stream
        .pipe(parser)
        .on('data', (row: CSVRawRow) => {
          const phone = (row.phone ?? row.Phone ?? row.PHONE ?? '').trim();
          const countryCode = (row.country_code ?? row.Country_Code ?? row.COUNTRY_CODE ?? '').trim();
          rows.push({ phone, countryCode, raw: row });
        })
        .on('error', (err: Error) => {
          reject(new Error(`CSV parse error: ${err.message}`));
        })
        .on('end', () => {
          const noPhone = rows.filter((r) => !r.phone);
          if (rows.length === 0) {
            reject(new Error('CSV is empty'));
            return;
          }
          if (noPhone.length === rows.length) {
            reject(new Error('CSV missing "phone" column'));
            return;
          }
          resolve(rows);
        });
    });
  }

  static async listCSVs(dir: string): Promise<string[]> {
    const entries = await fs.promises.readdir(dir);
    return entries
      .filter((e) => e.toLowerCase().endsWith('.csv'))
      .map((e) => path.join(dir, e));
  }
}