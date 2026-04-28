import * as blessed from 'blessed';

export interface DashboardStats {
  total: number;
  active: number;
  inactive: number;
  errors: number;
  checked: number;
}

export class Dashboard {
  private statsBox: blessed.Widgets.BoxElement;
  private progressBox: blessed.Widgets.BoxElement;
  private table: blessed.Widgets.ListElement;
  private helpBox: blessed.Widgets.BoxElement;

  constructor(parent: blessed.Widgets.Screen) {
    this.statsBox = blessed.box({
      parent,
      top: 0,
      left: 0,
      width: '100%',
      height: 3,
      tags: true,
      align: 'center',
      valign: 'middle',
      style: { bg: 'black', fg: 'white' },
      content: '{bold}WhatsApp Number Checker — Connecting...{/}',
    });

    this.progressBox = blessed.box({
      parent,
      top: 3,
      left: 0,
      width: '100%',
      height: 3,
      tags: true,
      valign: 'middle',
      content: '{grey-fg}No progress yet{/}',
    });

    this.table = blessed.list({
      parent,
      top: 6,
      left: 0,
      width: '100%',
      height: '63%',
      border: { type: 'line' },
      style: {
        border: { fg: 'green' },
        selected: { bg: 'grey', fg: 'white' },
      },
      label: ' Results ',
      keys: true,
      vi: true,
      scrollable: true,
      scrollbar: {
        ch: '█',
        style: { fg: 'cyan' },
      },
      tags: true,
    });

    this.helpBox = blessed.box({
      parent,
      bottom: 0,
      left: 0,
      width: '100%',
      height: 1,
      tags: true,
      align: 'center',
      content:
        '{bold}[S]{/}tart  {bold}[P]{/}ause  {bold}[R]{/}esume  {bold}[Q]{/}uit  {bold}[F]{/}ile',
      style: { bg: 'grey', fg: 'white' },
    });
  }

  updateStats(stats: DashboardStats): void {
    const { total, active, inactive, errors, checked } = stats;
    this.statsBox.setContent(
      `{bold}Total:{/} ${total}  |  {green-fg}Active:{/} ${active}  |  {red-fg}Inactive:{/} ${inactive}  |  {yellow-fg}Errors:{/} ${errors}`
    );
    this.statsBox.screen.render();
  }

  updateConnection(status: string): void {
    const colors: Record<string, string> = {
      connected: 'green',
      logged_in: 'green',
      connecting: 'yellow',
      waiting_for_scan: 'magenta',
      disconnected: 'red',
    };
    const color = colors[status] ?? 'white';
    const currentContent = this.statsBox.getContent();
    this.statsBox.screen.render();
  }

  updateProgress(checked: number, total: number): void {
    if (total === 0) return;
    const pct = Math.round((checked / total) * 100);
    const barWidth = 50;
    const filled = Math.round((checked / total) * barWidth);
    const bar = '█'.repeat(filled) + '░'.repeat(barWidth - filled);
    this.progressBox.setContent(
      `{cyan-fg}[${bar}]{/} {bold}${pct}%{/} (${checked}/${total})`
    );
    this.progressBox.screen.render();
  }

  addResultRow(phone: string, status: string, detail: string, jid: string): void {
    const statusColor =
      status === 'active' ? 'green' : status === 'inactive' ? 'red' : 'yellow';
    const truncatedJid = jid && jid.length > 20 ? jid.substring(0, 17) + '...' : jid || '-';
    const formattedPhone = phone.length > 15 ? phone.substring(0, 12) + '...' : phone;

    const row = `{cyan-fg}${formattedPhone.padEnd(18)}{/}{${statusColor}-fg}${status.padEnd(10)}{/}${detail.padEnd(22)}${truncatedJid}`;
    this.table.addItem(row);
    this.table.setScrollPerc(100);
    this.table.screen.render();
  }

  setHelpActive(actions: string): void {
    this.helpBox.setContent(`{bold}${actions}{/}`);
    this.helpBox.screen.render();
  }

  focus(): void {
    this.table.focus();
  }

  getElement(): blessed.Widgets.ListElement {
    return this.table;
  }
}