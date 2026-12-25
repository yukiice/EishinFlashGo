export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

export interface LogEntry {
  id: number;
  timestamp: number;
  level: LogLevel;
  scope: string;
  message: string;
}

class RingLogger {
  private entries: LogEntry[] = [];
  private seq = 1;
  private maxEntries = 500;

  log(level: LogLevel, scope: string, message: string) {
    const entry: LogEntry = {
      id: this.seq++,
      timestamp: Date.now(),
      level,
      scope,
      message,
    };
    this.entries.push(entry);
    if (this.entries.length > this.maxEntries) {
      this.entries.shift();
    }
    if (level === 'error') {
      console.error(`[${scope}] ${message}`);
    } else if (level === 'warn') {
      console.warn(`[${scope}] ${message}`);
    } else if (process.env.NODE_ENV !== 'test') {
      console.log(`[${scope}] ${message}`);
    }
  }

  debug(scope: string, message: string) {
    this.log('debug', scope, message);
  }

  info(scope: string, message: string) {
    this.log('info', scope, message);
  }

  warn(scope: string, message: string) {
    this.log('warn', scope, message);
  }

  error(scope: string, message: string) {
    this.log('error', scope, message);
  }

  getLogs(limit = 200): LogEntry[] {
    return this.entries.slice(-limit).reverse();
  }

  clear() {
    this.entries = [];
  }
}

export const logger = new RingLogger();
