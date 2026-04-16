import * as vscode from 'vscode';
import * as crypto from 'crypto';

export interface Snippet {
  id: string;
  label: string;
  body: string;
  createdAt: number;
}

const KEY = 'claudeHopper.snippets';

export class SnippetsStore {
  constructor(private context: vscode.ExtensionContext) {}

  list(): Snippet[] {
    return this.context.globalState.get<Snippet[]>(KEY, []);
  }

  async save(label: string, body: string): Promise<Snippet> {
    const snippet: Snippet = {
      id: crypto.randomUUID(),
      label: label.trim() || body.slice(0, 40),
      body,
      createdAt: Date.now(),
    };
    const next = [snippet, ...this.list()];
    await this.context.globalState.update(KEY, next);
    return snippet;
  }

  async remove(id: string): Promise<void> {
    const next = this.list().filter((s) => s.id !== id);
    await this.context.globalState.update(KEY, next);
  }

  async rename(id: string, label: string): Promise<void> {
    const next = this.list().map((s) => (s.id === id ? { ...s, label } : s));
    await this.context.globalState.update(KEY, next);
  }
}
