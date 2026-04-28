import {
  makeWASocket,
  useMultiFileAuthState,
  DisconnectReason,
  type WASocket,
  fetchLatestBaileysVersion,
} from '@whiskeysockets/baileys';
import { Boom } from '@hapi/boom';
import * as path from 'path';

export type ConnectionStatus =
  | 'disconnected'
  | 'connecting'
  | 'waiting_for_scan'
  | 'logged_in';

export interface WhatsAppClientEvents {
  onQR: (qr: string) => void;
  onStatusChange: (status: ConnectionStatus) => void;
  onConnectionLost: (reason: string) => void;
}

const AUTH_FOLDER = path.resolve(process.cwd(), 'auth_info');

export class WhatsAppClient {
  private sock: WASocket | null = null;
  private status: ConnectionStatus = 'disconnected';
  private events: WhatsAppClientEvents;
  private reconnectAttempts = 0;
  private maxReconnectAttempts = 10;
  private isShuttingDown = false;

  constructor(events: WhatsAppClientEvents) {
    this.events = events;
  }

  async connect(): Promise<void> {
    if (this.isShuttingDown) return;
    this.setStatus('connecting');

    try {
      const { version } = await fetchLatestBaileysVersion();
      const { state, saveCreds } = await useMultiFileAuthState(AUTH_FOLDER);

      const sock = makeWASocket({
        version,
        auth: state,
        printQRInTerminal: false,
        logger: require('pino')({ level: 'silent' }),
        markOnlineOnConnect: false,
        syncFullHistory: false,
      });

      this.sock = sock;

      sock.ev.on('creds.update', saveCreds);

      sock.ev.on('connection.update', (update) => {
        const { connection, lastDisconnect, qr } = update;

        if (qr) {
          this.setStatus('waiting_for_scan');
          this.events.onQR(qr);
        }

        if (connection === 'open') {
          this.reconnectAttempts = 0;
          this.setStatus('logged_in');
        }

        if (connection === 'close') {
          if (this.isShuttingDown) return;

          const statusCode = (lastDisconnect?.error as Boom)?.output?.statusCode;

          if (statusCode === DisconnectReason.loggedOut) {
            this.setStatus('disconnected');
            this.events.onConnectionLost('logged_out');
            return;
          }

          this.reconnectAttempts++;
          const delay = Math.min(this.reconnectAttempts * 1000, 5000);

          if (this.reconnectAttempts <= this.maxReconnectAttempts) {
            this.setStatus('connecting');
            setTimeout(() => this.connect(), delay);
          } else {
            this.setStatus('disconnected');
            this.events.onConnectionLost('connection_lost');
          }
        }
      });
    } catch (err: any) {
      if (this.isShuttingDown) return;

      this.reconnectAttempts++;
      if (this.reconnectAttempts <= this.maxReconnectAttempts) {
        const delay = Math.min(this.reconnectAttempts * 2000, 10000);
        this.setStatus('connecting');
        setTimeout(() => this.connect(), delay);
      } else {
        this.setStatus('disconnected');
        this.events.onConnectionLost(`connection_error: ${err?.message ?? String(err)}`);
      }
    }
  }

  async checkNumber(phone: string): Promise<{ exists: boolean; jid: string }> {
    if (!this.sock || this.status !== 'logged_in') {
      throw new Error('WhatsApp not connected');
    }

    const formattedPhone = phone.replace(/[^0-9]/g, '');
    const jid = `${formattedPhone}@s.whatsapp.net`;

    const result = await this.sock.onWhatsApp(jid);

    if (!result || result.length === 0) {
      return { exists: false, jid: '' };
    }

    const match = result[0] as any;
    return {
      exists: Boolean(match?.exists),
      jid: String(match?.jid ?? ''),
    };
  }

  get isConnected(): boolean {
    return this.status === 'logged_in';
  }

  getStatus(): ConnectionStatus {
    return this.status;
  }

  disconnect(): void {
    this.isShuttingDown = true;
    if (this.sock) {
      this.sock.end(undefined);
      this.sock = null;
    }
    this.setStatus('disconnected');
  }

  private setStatus(status: ConnectionStatus): void {
    this.status = status;
    this.events.onStatusChange(status);
  }
}