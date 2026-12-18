const path = require('path');
const { spawn } = require('child_process');
const { app } = require('electron');
const EventEmitter = require('events');

function resolveAgentPath() {
  if (app.isPackaged) {
    return path.join(process.resourcesPath, 'native', 'BatteryAgent.exe');
  }
  return path.join(__dirname, '..', '..', 'native', 'bin', 'BatteryAgent.exe');
}

class BatteryService extends EventEmitter {
  constructor() {
    super();
    this.proc = null;
    this.buffer = '';
    this.lastSnapshot = null;
    this.stopped = false;
    this.restartTimer = null;
    this.pinTarget = null;
    this.spotifyEnabled = false;
  }

  start() {
    this.stopped = false;
    this._spawn();
  }

  stop() {
    this.stopped = true;
    if (this.restartTimer) {
      clearTimeout(this.restartTimer);
      this.restartTimer = null;
    }
    if (this.proc && !this.proc.killed) {
      try {
        this.proc.stdin.write('quit\n');
      } catch {
        // ignore
      }
      setTimeout(() => {
        if (this.proc && !this.proc.killed) {
          this.proc.kill();
        }
      }, 300);
    }
  }

  refresh() {
    if (this.proc && !this.proc.killed && this.proc.stdin.writable) {
      try {
        this.proc.stdin.write('refresh\n');
      } catch {
        // ignore
      }
    }
  }

  setPinTarget(hwndStr, mode) {
    this.pinTarget = hwndStr ? { hwndStr, mode: mode === 'top' ? 'top' : 'desktop' } : null;
    this._sendPinTarget();
  }

  setSpotifyEnabled(enabled) {
    const next = Boolean(enabled);
    if (this.spotifyEnabled === next) return;
    this.spotifyEnabled = next;
    this._sendSpotifyState();
  }

  _sendSpotifyState() {
    if (this.proc && !this.proc.killed && this.proc.stdin.writable) {
      try {
        this.proc.stdin.write(`spotify ${this.spotifyEnabled ? 'on' : 'off'}\n`);
      } catch {
        // ignore
      }
    }
  }

  _sendPinTarget() {
    if (!this.pinTarget) return;
    if (this.proc && !this.proc.killed && this.proc.stdin.writable) {
      try {
        this.proc.stdin.write(`pin ${this.pinTarget.hwndStr} ${this.pinTarget.mode}\n`);
      } catch {
        // ignore
      }
    }
  }

  getLastSnapshot() {
    return this.lastSnapshot;
  }

  _spawn() {
    if (this.stopped) return;
    const exePath = resolveAgentPath();
    this.buffer = '';

    const args = ['--watch'];
    if (this.spotifyEnabled) {
      args.push('--spotify');
    }

    const child = spawn(exePath, args, {
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    this.proc = child;
    this._sendPinTarget();
    this._sendSpotifyState();

    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk) => {
      this.buffer += chunk;
      let idx;
      while ((idx = this.buffer.indexOf('\n')) >= 0) {
        const line = this.buffer.slice(0, idx).trim();
        this.buffer = this.buffer.slice(idx + 1);
        if (!line) continue;
        try {
          const parsed = JSON.parse(line);
          this.lastSnapshot = parsed;
          this.emit('update', parsed);
        } catch (err) {
          console.error('Failed to parse BatteryAgent output:', err);
        }
      }
    });

    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (errText) => {
      if (errText && errText.trim()) {
        console.error('BatteryAgent stderr:', errText.trim());
      }
    });

    child.on('exit', () => {
      if (this.proc === child) {
        this.proc = null;
      }
      if (!this.stopped) {
        this.restartTimer = setTimeout(() => this._spawn(), 2000);
      }
    });
  }
}

module.exports = { BatteryService };
