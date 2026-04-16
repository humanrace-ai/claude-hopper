import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import * as crypto from 'crypto';

export interface NoteWriterConfig {
  noteDir: string;
  fileExtension: string;
}

export class NoteWriterService {
  private config: NoteWriterConfig;

  constructor(config: NoteWriterConfig) {
    this.config = {
      ...config,
      noteDir: this.resolveDir(config.noteDir),
    };
  }

  async write(content: string): Promise<string> {
    const dir = this.config.noteDir;
    fs.mkdirSync(dir, { recursive: true, mode: 0o755 });

    const filename = `${crypto.randomUUID()}.${this.config.fileExtension}`;
    const filePath = path.join(dir, filename);

    await fs.promises.writeFile(filePath, content, { mode: 0o644, encoding: 'utf8' });

    return filePath;
  }

  resolveDir(dir: string): string {
    if (dir.startsWith('~/') || dir === '~') {
      return path.join(os.homedir(), dir.slice(2));
    }
    return dir;
  }
}
