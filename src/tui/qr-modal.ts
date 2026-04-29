import * as blessed from 'blessed';
import * as qrcode from 'qrcode-terminal';

export class QRModal {
  private box: blessed.Widgets.BoxElement;

  constructor(parent: blessed.Widgets.Screen) {
    this.box = blessed.box({
      parent,
      top: 'center',
      left: 'center',
      width: '70%',
      height: '90%',
      border: { type: 'line' },
      style: {
        border: { fg: 'cyan' },
      },
      label: ' Scan QR Code with WhatsApp ',
      align: 'center',
      valign: 'middle',
      hidden: true,
      tags: true,
    });
  }

  show(qrString: string): void {
    let qrAscii = '';
    qrcode.generate(qrString, { small: true }, (str: string) => {
      qrAscii = str;
    });

    const content = `{cyan-fg}${qrAscii}{/}\n\n{white-fg}Open WhatsApp > Settings > Linked Devices{/}\n{white-fg}Tap "Link a device" and scan this QR code{/}\n\n{yellow-fg}Press any key to close when scanned{/}`;
    this.box.setContent(content);
    this.box.show();
    this.box.setFront();
    this.box.focus();
    this.box.screen.render();
  }

  hide(): void {
    this.box.hide();
    this.box.screen.render();
  }
}