import {
  makeWASocket,
  useMultiFileAuthState,
  DisconnectReason,
  type WASocket,
  type BufferJSON,
  fetchLatestBaileysVersion,
} from '@whiskeysockets/baileys';
import { Boom } from '@hapi/boom';
import * as fs from 'fs';
import * as path from 'path';

export type ConnectionStatus =
  | 'disconnected'
  | 'connecting'
  | 'connected'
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
  private maxReconnectAttempts = 5;

  constructor(events: WhatsAppClientEvents) {
    this.events = events;
  }

  async connect(): Promise<void> {
    this.setStatus('connecting');
    const { version } = await fetchLatestBaileysVersion();

    const { state, saveCreds } = await useMultiFileAuthState(AUTH_FOLDER);

    this.sock = makeWASocket({
      version,
      auth: state,
      printQRInTerminal: false,
      logger: require('pino')({ level: 'silent' }),
      markOnlineOnConnect: false,
      syncFullHistory: false,
    });

    this.sock.ev.on('creds.update', saveCreds);

    this.sock.ev.on('connection.update', (update) => {
      const { connection, lastDisconnect, qr } = update;

      if (qr) {
        this.setStatus('waiting_for_scan');
        this.events.onQR(qr);
      }

      if (connection === 'close') {
        const statusCode = (lastDisconnect?.error as Boom)?.output?.statusCode;
        const shouldReconnect =
          statusCode !== DisconnectReason.loggedOut &&
          this.reconnectAttempts < this.maxReconnectAttempts;

        if (shouldReconnect) {
          this.reconnectAttempts++;
          this.setStatus('connecting');
          setTimeout(() => this.connect(), Math.min(this.reconnectAttempts * 2000, 10000));
        } else {
          this.setStatus('disconnected');
          this.events.onConnectionLost(
            statusCode === DisconnectReason.loggedOut ? 'logged_out' : 'connection_lost'
          );
        }
      } else if (connection === 'open') {
        this.reconnectAttempts = 0;
        this.setStatus('logged_in');
      }
    });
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

  getSocket(): WASocket | null {
    return this.sock;
  }

  async disconnect(): Promise<void> {
    if (this.sock) {
      await this.sock.logout();
      this.sock = null;
    }
    this.setStatus('disconnected');
  }

  private setStatus(status: ConnectionStatus): void {
    this.status = status;
    this.events.onStatusChange(status);
  }
}