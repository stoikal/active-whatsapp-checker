import * as path from 'path';
import * as fs from 'fs';
import { WhatsAppClient, type ConnectionStatus } from './whatsapp/client';
import { NumberChecker, type CheckResult } from './whatsapp/checker';
import { CSVReader, type ParsedRow } from './csv/reader';
import { CSVWriter } from './csv/writer';
import { normalizePhone } from './utils/phone';
import { App, type AppStatus } from './tui/app';
import { saveProgress, loadProgress, clearProgress, type Progress } from './csv/progress';

const INPUT_DIR = path.resolve(process.cwd(), 'input');
const OUTPUT_DIR = path.resolve(process.cwd(), 'output');

async function main() {
  let checker: NumberChecker | null = null;
  let writer: CSVWriter | null = null;
  let client: WhatsAppClient;
  let currentProgress: Progress | null = null;
  let currentInputFile = '';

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
      currentInputFile = filePath;
      const rows: ParsedRow[] = await new CSVReader(filePath).read();

      if (rows.length === 0) {
        app.log('{red-fg}CSV has no rows{/}');
        return;
      }

      const allPhones: string[] = [];
      const normalizedMap = new Map<string, ParsedRow>();

      let errors = 0;

      for (const row of rows) {
        const norm = normalizePhone(row.phone, row.countryCode);
        if (norm.error) {
          errors++;
          app.addResult(row.phone, 'error', norm.error, '');
          continue;
        }
        allPhones.push(norm.phone);
        normalizedMap.set(norm.phone, row);
      }

      if (allPhones.length === 0) {
        app.log('{red-fg}No valid phone numbers found{/}');
        return;
      }

      const headers = Object.keys(rows[0].raw);
      const progress = loadProgress(filePath);
      const checkedSet = new Set<string>(progress?.checkedPhones ?? []);
      const active = progress?.active ?? 0;
      const inactive = progress?.inactive ?? 0;
      errors += progress?.errors ?? 0;
      let outputPath: string;

      if (progress) {
        app.log(`{yellow-fg}Resuming — ${checkedSet.size} already checked, ${allPhones.length - checkedSet.size} remaining{/}`);
        outputPath = progress.outputFile;
        writer = new CSVWriter(OUTPUT_DIR, path.basename(filePath), progress.outputFile);
        await writer.init(headers, true);
      } else {
        writer = new CSVWriter(OUTPUT_DIR, path.basename(filePath));
        await writer.init(headers);
        outputPath = writer.getFilePath();
      }

      const phones = allPhones.filter(p => !checkedSet.has(p));
      const total = allPhones.length;
      let checked = checkedSet.size;

      currentProgress = {
        inputFile: filePath,
        outputFile: outputPath,
        checkedPhones: [...checkedSet],
        active,
        inactive,
        errors,
        total,
      };

      app.updateStats({ total, active, inactive, errors, checked });
      app.updateProgress(checked, total);
      app.setStatus('checking');

      if (phones.length === 0) {
        app.log('{green-fg}All numbers already checked!{/}');
        await writer.end();
        app.log(`{green-fg}Results: ${outputPath}{/}`);
        app.setStatus('done');
        clearProgress(filePath);
        return;
      }

      checker = new NumberChecker(client);

      checker.onResult = (result: CheckResult) => {
        checked++;
        checkedSet.add(result.phone);
        if (result.status === 'active') active++;
        else if (result.status === 'inactive') inactive++;
        else errors++;

        app.updateStats({ total, active, inactive, errors, checked });
        app.updateProgress(checked, total);
        app.addResult(result.phone, result.status, result.detail, result.jid);

        const originalRow = normalizedMap.get(result.phone);
        if (originalRow && writer) {
          writer.writeRow(originalRow.raw, result);
        }

        currentProgress = {
          inputFile: filePath,
          outputFile: outputPath,
          checkedPhones: [...checkedSet],
          active,
          inactive,
          errors,
          total,
        };
        saveProgress(currentProgress);
      };

      checker.onLog = (msg: string) => {
        app.log(msg);
      };

      await checker.checkAll(phones);

      await writer.end();
      app.log(`{green-fg}Done! Results saved to ${outputPath}{/}`);
      app.setStatus('done');
      clearProgress(filePath);
      currentProgress = null;
    } catch (err: any) {
      app.log(`{red-fg}Error: ${err.message}{/}`);
      app.setStatus('done');
    }
  }

  function gracefulShutdown(): void {
    app.log('{yellow-fg}Shutting down... Progress saved.{/}');
    checker?.stop();

    if (currentProgress) {
      saveProgress(currentProgress);
      app.log(`{yellow-fg}Progress: ${currentProgress.checkedPhones.length}/${currentProgress.total} checked. Will resume next time.{/}`);
    }

    if (writer) {
      try { writer.end(); } catch {}
    }
    client.disconnect();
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