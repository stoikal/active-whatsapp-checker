import * as blessed from 'blessed';
import { Dashboard } from './dashboard';
import { LogPanel } from './log-panel';
import { QRModal } from './qr-modal';

export type AppStatus = 'disconnected' | 'connecting' | 'waiting_for_scan' | 'logged_in' | 'checking' | 'paused' | 'done';

export interface AppCallbacks {
  onStart: (filePath: string) => void;
  onPause: () => void;
  onResume: () => void;
  onQuit: () => void;
  onSelectFile: () => Promise<string | null>;
}

export class App {
  private screen: blessed.Widgets.Screen;
  private dashboard: Dashboard;
  private logPanel: LogPanel;
  private qrModal: QRModal;
  private status: AppStatus = 'disconnected';

  constructor(private callbacks: AppCallbacks) {
    this.screen = blessed.screen({
      smartCSR: true,
      title: 'WhatsApp Number Checker',
      fullUnicode: true,
    });

    this.dashboard = new Dashboard(this.screen);
    this.logPanel = new LogPanel(this.screen);
    this.qrModal = new QRModal(this.screen);

    this.setupKeys();
    this.render();
  }

  private setupKeys(): void {
    this.screen.key(['q', 'C-c'], () => {
      this.callbacks.onQuit();
    });

    this.screen.key('s', () => {
      if (this.status === 'logged_in' || this.status === 'done') {
        this.callbacks.onStart('');
      }
    });

    this.screen.key('p', () => {
      if (this.status === 'checking') {
        this.callbacks.onPause();
      }
    });

    this.screen.key('r', () => {
      if (this.status === 'paused') {
        this.callbacks.onResume();
      }
    });

    this.screen.key('f', () => {
      this.callbacks.onSelectFile();
    });
  }

  setStatus(status: AppStatus): void {
    this.status = status;
    const helpMap: Record<string, string> = {
      disconnected: '[S]tart  [Q]uit',
      connecting: 'Connecting... [Q]uit',
      waiting_for_scan: 'Waiting for QR scan... [Q]uit',
      logged_in: '[S]tart  [F]ile  [Q]uit',
      checking: '[P]ause  [Q]uit',
      paused: '[R]esume  [Q]uit',
      done: '[S]tart  [F]ile  [Q]uit',
    };
    this.dashboard.setHelpActive(helpMap[status] ?? '[Q]uit');
  }

  showQR(qr: string): void {
    this.qrModal.show(qr);
    const handler = () => {
      this.qrModal.hide();
      this.screen.unkey('enter', handler);
    };
    this.screen.key('enter', handler);
  }

  hideQR(): void {
    this.qrModal.hide();
  }

  log(message: string): void {
    this.logPanel.log(message);
  }

  updateStats(stats: { total: number; active: number; inactive: number; errors: number; checked: number }): void {
    this.dashboard.updateStats(stats);
  }

  updateProgress(checked: number, total: number): void {
    this.dashboard.updateProgress(checked, total);
  }

  addResult(phone: string, status: string, detail: string, jid: string): void {
    this.dashboard.addResultRow(phone, status, detail, jid);
  }

  async selectFile(files: string[]): Promise<string | null> {
    return new Promise((resolve) => {
      const list = blessed.list({
        parent: this.screen,
        top: 'center',
        left: 'center',
        width: '50%',
        height: '50%',
        border: { type: 'line' },
        style: {
          border: { fg: 'green' },
          selected: { bg: 'grey', fg: 'white' },
        },
        label: ' Select CSV File ',
        keys: true,
        vi: true,
        tags: true,
      });

      list.setItems(files.map((f) => f.split('/').pop() ?? f));

      list.on('select', (item: any) => {
        const idx = list.getItemIndex(item);
        list.destroy();
        this.screen.render();
        resolve(files[idx] ?? null);
      });

      list.key(['escape'], () => {
        list.destroy();
        this.screen.render();
        resolve(null);
      });

      this.screen.render();
      list.focus();
    });
  }

  render(): void {
    this.screen.render();
  }

  destroy(): void {
    this.screen.destroy();
  }

  getDashboard(): Dashboard {
    return this.dashboard;
  }

  getLogPanel(): LogPanel {
    return this.logPanel;
  }
}