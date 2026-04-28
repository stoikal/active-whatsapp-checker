import * as blessed from 'blessed';

export class LogPanel {
  private box: blessed.Widgets.BoxElement;
  private lines: string[] = [];
  private maxLines = 500;

  constructor(parent: blessed.Widgets.Screen) {
    this.box = blessed.box({
      parent,
      top: '70%',
      left: 0,
      width: '100%',
      height: '30%',
      border: { type: 'line' },
      style: {
        border: { fg: 'green' },
      },
      label: ' Log ',
      scrollable: true,
      alwaysScroll: true,
      scrollbar: {
        ch: '█',
        style: { fg: 'green' },
      },
      keys: true,
      vi: true,
      tags: true,
    });
  }

  log(message: string): void {
    const time = new Date().toLocaleTimeString('en-US', { hour12: false });
    this.lines.push(`{grey-fg}[${time}]{/} ${message}`);
    if (this.lines.length > this.maxLines) {
      this.lines = this.lines.slice(-this.maxLines);
    }
    this.box.setContent(this.lines.join('\n'));
    this.box.setScrollPerc(100);
    this.box.screen.render();
  }

  focus(): void {
    this.box.focus();
  }

  getElement(): blessed.Widgets.BoxElement {
    return this.box;
  }
}