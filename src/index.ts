import * as path from 'path';
import { WhatsAppClient, type ConnectionStatus } from './whatsapp/client';
import { NumberChecker, type CheckResult } from './whatsapp/checker';
import { CSVReader, type ParsedRow } from './csv/reader';
import { CSVWriter } from './csv/writer';
import { normalizePhone } from './utils/phone';
import { App, type AppStatus } from './tui/app';

const INPUT_DIR = path.resolve(process.cwd(), 'input');
const OUTPUT_DIR = path.resolve(process.cwd(), 'output');

async function main() {
  let checker: NumberChecker | null = null;
  let writer: CSVWriter | null = null;
  let client: WhatsAppClient;

  const app = new App({
    onStart: async (filePath: string) => {
      if (!client.isConnected) {
        app.log('{red-fg}Not connected to WhatsApp. Please wait...{/}');
        return;
      }

      let selectedFile = filePath;
      if (!selectedFile) {
        const files = await CSVReader.listCSVs(INPUT_DIR);
        if (files.length === 0) {
          app.log('{red-fg}No CSV files found in input/ directory{/}');
          return;
        }
        if (files.length === 1) {
          selectedFile = files[0];
        } else {
          selectedFile = (await app.selectFile(files)) ?? '';
          if (!selectedFile) return;
        }
      }

      await startChecking(selectedFile);
    },
    onPause: () => {
      checker?.pause();
      app.setStatus('paused');
      app.log('{yellow-fg}Paused{/}');
    },
    onResume: () => {
      checker?.resume();
      app.setStatus('checking');
      app.log('{green-fg}Resumed{/}');
    },
    onQuit: () => {
      gracefulShutdown();
    },
    onSelectFile: async (): Promise<string | null> => {
      if (!client.isConnected) {
        app.log('{red-fg}Not connected to WhatsApp{/}');
        return null;
      }
      const files = await CSVReader.listCSVs(INPUT_DIR);
      if (files.length === 0) {
        app.log('{red-fg}No CSV files found in input/ directory{/}');
        return null;
      }
      return app.selectFile(files);
    },
  });

  client = new WhatsAppClient({
    onQR: (qr: string) => app.showQR(qr),
    onStatusChange: (status: ConnectionStatus) => {
      const appStatusMap: Record<string, AppStatus> = {
        disconnected: 'disconnected',
        connecting: 'connecting',
        waiting_for_scan: 'waiting_for_scan',
        logged_in: 'logged_in',
      };
      const mapped = appStatusMap[status] ?? 'disconnected';
      app.setStatus(mapped);
      if (status === 'logged_in') {
        app.hideQR();
        app.log('{green-fg}Connected to WhatsApp!{/}');
      }
    },
    onConnectionLost: (reason: string) => {
      app.log(`{red-fg}Connection lost: ${reason}{/}`);
      app.setStatus('disconnected');
    },
  });

  async function startChecking(filePath: string): Promise<void> {
    try {
      app.log(`Loading ${path.basename(filePath)}...`);
      const rows: ParsedRow[] = await new CSVReader(filePath).read();

      if (rows.length === 0) {
        app.log('{red-fg}CSV has no rows{/}');
        return;
      }

      const phones: string[] = [];
      const normalizedMap = new Map<string, ParsedRow>();

      for (const row of rows) {
        const norm = normalizePhone(row.phone, row.countryCode);
        if (norm.error) {
          app.addResult(row.phone, 'error', norm.error, '');
          continue;
        }
        phones.push(norm.phone);
        normalizedMap.set(norm.phone, row);
      }

      if (phones.length === 0) {
        app.log('{red-fg}No valid phone numbers found{/}');
        return;
      }

      const headers = Object.keys(rows[0].raw);
      writer = new CSVWriter(OUTPUT_DIR, path.basename(filePath));
      await writer.init(headers);

      app.updateStats({ total: phones.length, active: 0, inactive: 0, errors: 0, checked: 0 });
      app.setStatus('checking');

      let active = 0;
      let inactive = 0;
      let errors = 0;
      let checked = 0;

      checker = new NumberChecker(client);

      checker.onResult = (result: CheckResult) => {
        checked++;
        if (result.status === 'active') active++;
        else if (result.status === 'inactive') inactive++;
        else errors++;

        app.updateStats({ total: phones.length, active, inactive, errors, checked });
        app.updateProgress(checked, phones.length);
        app.addResult(result.phone, result.status, result.detail, result.jid);

        const originalRow = normalizedMap.get(result.phone);
        if (originalRow && writer) {
          writer.writeRow(originalRow.raw, result);
        }
      };

      checker.onLog = (msg: string) => {
        app.log(msg);
      };

      await checker.checkAll(phones);

      const outputPath = await writer.end();
      app.log(`{green-fg}Done! Results saved to ${outputPath}{/}`);
      app.setStatus('done');
    } catch (err: any) {
      app.log(`{red-fg}Error: ${err.message}{/}`);
      app.setStatus('done');
    }
  }

  async function gracefulShutdown(): Promise<void> {
    app.log('{yellow-fg}Shutting down...{/}');
    checker?.stop();
    if (writer) {
      await writer.end();
    }
    await client.disconnect();
    app.destroy();
    process.exit(0);
  }

  app.log('{cyan-fg}Connecting to WhatsApp...{/}');
  app.setStatus('connecting');
  await client.connect();
}

main().catch((err) => {
  console.error('Fatal error:', err);
  process.exit(1);
});