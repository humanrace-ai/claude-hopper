import * as vscode from 'vscode';
import * as path from 'path';
import { NoteWriterService } from './services/note-writer';
import { TerminalInjectorService, TerminalProvider } from './services/terminal-injector';
import { CleanupService } from './services/cleanup-service';
import { SnippetsStore } from './services/snippets-store';
import { HopperViewProvider } from './views/hopper-provider';

interface Config {
  noteTTL: number;
  noteDir: string;
  fileThreshold: number;
  defaultInsertMode: 'auto' | 'file' | 'text';
  fileExtension: string;
  sendNewline: boolean;
}

function getConfig(): Config {
  const c = vscode.workspace.getConfiguration('claudeHopper');
  return {
    noteTTL: c.get<number>('noteTTL', 3600),
    noteDir: c.get<string>('noteDir', '/tmp/claude-hopper/notes'),
    fileThreshold: c.get<number>('fileThreshold', 500),
    defaultInsertMode: c.get<'auto' | 'file' | 'text'>('defaultInsertMode', 'auto'),
    fileExtension: c.get<string>('fileExtension', 'md'),
    sendNewline: c.get<boolean>('sendNewline', false),
  };
}

export function activate(context: vscode.ExtensionContext) {
  const cfg = getConfig();

  const noteWriter = new NoteWriterService({
    noteDir: cfg.noteDir,
    fileExtension: cfg.fileExtension,
  });

  const terminalProvider: TerminalProvider = {
    getActiveTerminal() {
      const t = vscode.window.activeTerminal;
      return t
        ? {
            sendText: t.sendText.bind(t),
            show: t.show.bind(t),
            name: t.name,
          }
        : undefined;
    },
  };
  const terminalInjector = new TerminalInjectorService(terminalProvider);

  const cleanupService = new CleanupService(
    { dir: cfg.noteDir, ttlSeconds: cfg.noteTTL },
    {
      info: (msg) => console.log(`[claude-hopper] ${msg}`),
      error: (msg) => console.error(`[claude-hopper] ${msg}`),
    }
  );
  cleanupService.start();

  const snippets = new SnippetsStore(context);

  const resolveInsertMode = (requested: 'auto' | 'file' | 'text', length: number): 'file' | 'text' => {
    const mode = requested === 'auto' ? cfg.defaultInsertMode : requested;
    if (mode === 'file') return 'file';
    if (mode === 'text') return 'text';
    return length > cfg.fileThreshold ? 'file' : 'text';
  };

  const insert = async (content: string, mode: 'auto' | 'file' | 'text'): Promise<void> => {
    if (!content) return;

    if (!vscode.window.activeTerminal) {
      const pick = await vscode.window.showWarningMessage(
        'ClaudeHopper: No active terminal. Open one and try again.',
        'Open Terminal'
      );
      if (pick === 'Open Terminal') {
        vscode.commands.executeCommand('workbench.action.terminal.new');
      }
      return;
    }

    const resolved = resolveInsertMode(mode, content.length);

    if (resolved === 'file') {
      const filePath = await noteWriter.write(content);
      const payload = `@${filePath} `;
      terminalInjector.inject(payload, cfg.sendNewline);
      vscode.window.setStatusBarMessage(
        `ClaudeHopper: hopped @${path.basename(filePath)}`,
        3000
      );
    } else {
      terminalInjector.inject(content, cfg.sendNewline);
      vscode.window.setStatusBarMessage('ClaudeHopper: hopped text', 2000);
    }
  };

  const provider = new HopperViewProvider(context, snippets, {
    onInsert: ({ content, mode }) => insert(content, mode),
  });

  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider(HopperViewProvider.viewType, provider, {
      webviewOptions: { retainContextWhenHidden: true },
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('claudeHopper.insertAsFile', async () => {
      const draft = context.globalState.get<string>('claudeHopper.draft', '');
      await insert(draft, 'file');
    }),
    vscode.commands.registerCommand('claudeHopper.insertAsText', async () => {
      const draft = context.globalState.get<string>('claudeHopper.draft', '');
      await insert(draft, 'text');
    }),
    vscode.commands.registerCommand('claudeHopper.cleanupNotes', async () => {
      try {
        const count = await cleanupService.cleanup();
        vscode.window.showInformationMessage(`ClaudeHopper: cleaned ${count} expired note(s)`);
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        vscode.window.showErrorMessage(`ClaudeHopper: cleanup failed - ${msg}`);
      }
    }),
    vscode.commands.registerCommand('claudeHopper.focus', () => {
      vscode.commands.executeCommand('claudeHopper.panel.focus');
      provider.focus();
    })
  );

  context.subscriptions.push({ dispose: () => cleanupService.stop() });

  console.log('[claude-hopper] activated');
}

export function deactivate() {}
