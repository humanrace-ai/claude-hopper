import * as vscode from 'vscode';
import { SnippetsStore, Snippet } from '../services/snippets-store';

export interface InsertRequest {
  content: string;
  mode: 'auto' | 'file' | 'text';
}

export interface NotepadHandlers {
  onInsert(req: InsertRequest): Promise<void> | void;
}

const DRAFT_KEY = 'claudeHopper.draft';

export class HopperViewProvider implements vscode.WebviewViewProvider {
  public static readonly viewType = 'claudeHopper.panel';

  private view: vscode.WebviewView | undefined;

  constructor(
    private context: vscode.ExtensionContext,
    private snippets: SnippetsStore,
    private handlers: NotepadHandlers
  ) {}

  resolveWebviewView(webviewView: vscode.WebviewView): void {
    this.view = webviewView;

    webviewView.webview.options = {
      enableScripts: true,
      localResourceRoots: [this.context.extensionUri],
    };

    webviewView.webview.html = this.renderHtml(webviewView.webview);

    webviewView.webview.onDidReceiveMessage(async (msg) => {
      try {
        switch (msg.type) {
          case 'ready':
            this.sendInit();
            return;
          case 'insert':
            await this.handlers.onInsert({
              content: msg.content ?? '',
              mode: msg.mode ?? 'auto',
            });
            return;
          case 'saveDraft':
            await this.context.globalState.update(DRAFT_KEY, msg.content ?? '');
            return;
          case 'saveSnippet': {
            const body = msg.body ?? '';
            if (!body) return;
            // Native input box: webview prompt()/confirm() are no-ops in VS Code's
            // sandboxed iframe, so all label/confirm prompting happens host-side.
            const label = await vscode.window.showInputBox({
              prompt: 'Snippet label',
              placeHolder: 'Leave blank to auto-label from the text',
              value: '',
            });
            if (label === undefined) return; // cancelled
            const created = await this.snippets.save(label, body);
            this.postMessage({ type: 'snippets', snippets: this.snippets.list(), saved: created.id });
            return;
          }
          case 'deleteSnippet': {
            const target = this.snippets.list().find((s) => s.id === msg.id);
            if (!target) return;
            const pick = await vscode.window.showWarningMessage(
              `Delete snippet "${target.label}"?`,
              { modal: true },
              'Delete'
            );
            if (pick !== 'Delete') return;
            await this.snippets.remove(msg.id);
            this.postMessage({ type: 'snippets', snippets: this.snippets.list() });
            return;
          }
          case 'renameSnippet': {
            const target = this.snippets.list().find((s) => s.id === msg.id);
            if (!target) return;
            const label = await vscode.window.showInputBox({
              prompt: 'Rename snippet',
              value: target.label,
            });
            if (label === undefined) return; // cancelled
            await this.snippets.rename(msg.id, label.trim() || target.label);
            this.postMessage({ type: 'snippets', snippets: this.snippets.list() });
            return;
          }
        }
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        this.postMessage({ type: 'error', message });
      }
    });
  }

  focus(): void {
    this.view?.show?.(true);
  }

  private sendInit(): void {
    const draft = this.context.globalState.get<string>(DRAFT_KEY, '');
    const snippets = this.snippets.list();
    this.postMessage({ type: 'init', draft, snippets });
  }

  private postMessage(msg: unknown): void {
    this.view?.webview.postMessage(msg);
  }

  private renderHtml(webview: vscode.Webview): string {
    const nonce = getNonce();
    const csp = [
      `default-src 'none'`,
      `img-src ${webview.cspSource} data:`,
      `style-src ${webview.cspSource} 'unsafe-inline'`,
      `script-src 'nonce-${nonce}'`,
    ].join('; ');

    const faviconUri = webview.asWebviewUri(
      vscode.Uri.joinPath(this.context.extensionUri, 'media', 'humanrace.png')
    );

    return /* html */ `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta http-equiv="Content-Security-Policy" content="${csp}" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>ClaudeHopper</title>
  <style>
    :root { color-scheme: light dark; }
    html, body {
      margin: 0; padding: 0; height: 100%;
      font-family: var(--vscode-font-family);
      color: var(--vscode-foreground);
      background: var(--vscode-sideBar-background);
      font-size: var(--vscode-font-size);
    }
    body { display: flex; flex-direction: column; height: 100vh; }
    .credit {
      display: flex; align-items: center; gap: 6px;
      padding: 6px 8px 5px;
      font-size: 11px;
      color: var(--vscode-descriptionForeground);
      border-bottom: 1px solid var(--vscode-panel-border);
    }
    .credit a {
      color: inherit; text-decoration: none;
      display: inline-flex; align-items: center; gap: 6px;
    }
    .credit a:hover { color: var(--vscode-textLink-foreground); }
    .credit img { width: 14px; height: 14px; border-radius: 2px; display: block; }
    .toolbar {
      display: flex; gap: 4px; padding: 6px 8px;
      border-bottom: 1px solid var(--vscode-panel-border);
      flex-wrap: wrap;
    }
    button {
      font-family: inherit; font-size: 12px;
      padding: 4px 10px; border: 1px solid var(--vscode-button-border, transparent);
      background: var(--vscode-button-background);
      color: var(--vscode-button-foreground);
      cursor: pointer; border-radius: 2px;
    }
    button:hover { background: var(--vscode-button-hoverBackground); }
    button.secondary {
      background: var(--vscode-button-secondaryBackground);
      color: var(--vscode-button-secondaryForeground);
    }
    button.secondary:hover { background: var(--vscode-button-secondaryHoverBackground); }
    button.icon {
      padding: 2px 6px; background: transparent;
      color: var(--vscode-foreground); border: none;
    }
    button.icon:hover { background: var(--vscode-toolbar-hoverBackground); }
    select {
      font-family: inherit; font-size: 12px;
      padding: 3px 4px; border: 1px solid var(--vscode-dropdown-border);
      background: var(--vscode-dropdown-background);
      color: var(--vscode-dropdown-foreground);
    }
    .pad {
      flex: 1 1 auto; display: flex; flex-direction: column;
      padding: 6px 8px; min-height: 0;
    }
    textarea {
      flex: 1 1 auto; width: 100%; resize: none; box-sizing: border-box;
      font-family: var(--vscode-editor-font-family, monospace);
      font-size: var(--vscode-editor-font-size, 13px);
      color: var(--vscode-input-foreground);
      background: var(--vscode-input-background);
      border: 1px solid var(--vscode-input-border, transparent);
      padding: 6px; min-height: 120px;
    }
    textarea:focus { outline: 1px solid var(--vscode-focusBorder); }
    .meta {
      font-size: 11px; color: var(--vscode-descriptionForeground);
      padding: 4px 0;
    }
    .snippets {
      border-top: 1px solid var(--vscode-panel-border);
      padding: 6px 8px;
      max-height: 40%; overflow-y: auto;
    }
    .snippets h3 {
      margin: 0 0 6px 0; font-size: 11px; font-weight: 600;
      text-transform: uppercase; letter-spacing: 0.5px;
      color: var(--vscode-descriptionForeground);
      display: flex; justify-content: space-between; align-items: center;
    }
    .snippet {
      display: flex; align-items: center; gap: 4px;
      padding: 3px 4px; border-radius: 2px;
      font-size: 12px;
    }
    .snippet:hover { background: var(--vscode-list-hoverBackground); }
    .snippet-label {
      flex: 1; cursor: pointer; overflow: hidden;
      white-space: nowrap; text-overflow: ellipsis;
    }
    .empty { color: var(--vscode-descriptionForeground); font-style: italic; font-size: 12px; padding: 4px; }
    .row { display: flex; gap: 4px; align-items: center; }
    .grow { flex: 1; }
  </style>
</head>
<body>
  <div class="credit">
    <a href="https://humanrace.ai" title="Visit humanrace.ai">
      <img src="${faviconUri}" alt="Human Race" />
      <span>With love from Human Race</span>
    </a>
  </div>
  <div class="toolbar">
    <button id="insertBtn" title="Insert into active terminal">Insert</button>
    <select id="modeSelect" title="Insert mode">
      <option value="auto">Auto</option>
      <option value="file">As file</option>
      <option value="text">As text</option>
    </select>
    <button id="saveBtn" class="secondary" title="Save pad as snippet">Save snippet</button>
    <button id="clearBtn" class="secondary" title="Clear pad">Clear</button>
  </div>
  <div class="pad">
    <textarea id="pad" placeholder="Paste here. Then Insert to send to the active terminal."></textarea>
    <div class="meta" id="meta">0 chars</div>
  </div>
  <div class="snippets">
    <h3><span>Snippets</span></h3>
    <div id="snippetList"></div>
  </div>

  <script nonce="${nonce}">
    const vscode = acquireVsCodeApi();
    const pad = document.getElementById('pad');
    const meta = document.getElementById('meta');
    const modeSelect = document.getElementById('modeSelect');
    const insertBtn = document.getElementById('insertBtn');
    const saveBtn = document.getElementById('saveBtn');
    const clearBtn = document.getElementById('clearBtn');
    const snippetList = document.getElementById('snippetList');

    let draftTimer = null;
    function scheduleDraftSave() {
      if (draftTimer) clearTimeout(draftTimer);
      draftTimer = setTimeout(() => {
        vscode.postMessage({ type: 'saveDraft', content: pad.value });
      }, 400);
    }

    function updateMeta() {
      meta.textContent = pad.value.length + ' chars';
    }

    pad.addEventListener('input', () => {
      updateMeta();
      scheduleDraftSave();
    });

    insertBtn.addEventListener('click', () => {
      if (!pad.value) return;
      vscode.postMessage({
        type: 'insert',
        content: pad.value,
        mode: modeSelect.value,
      });
    });

    saveBtn.addEventListener('click', () => {
      if (!pad.value) return;
      // Label is collected host-side via showInputBox (webview modals are blocked).
      vscode.postMessage({ type: 'saveSnippet', body: pad.value });
    });

    clearBtn.addEventListener('click', () => {
      pad.value = '';
      updateMeta();
      scheduleDraftSave();
    });

    function renderSnippets(snippets) {
      snippetList.innerHTML = '';
      if (!snippets.length) {
        const empty = document.createElement('div');
        empty.className = 'empty';
        empty.textContent = 'No snippets yet. Type, then "Save snippet".';
        snippetList.appendChild(empty);
        return;
      }
      for (const s of snippets) {
        const row = document.createElement('div');
        row.className = 'snippet';

        const label = document.createElement('span');
        label.className = 'snippet-label';
        label.textContent = s.label;
        label.title = s.body;
        label.addEventListener('click', () => {
          pad.value = s.body;
          updateMeta();
          scheduleDraftSave();
          pad.focus();
        });

        const insertBtnSm = document.createElement('button');
        insertBtnSm.className = 'icon';
        insertBtnSm.textContent = '→';
        insertBtnSm.title = 'Insert this snippet directly';
        insertBtnSm.addEventListener('click', (e) => {
          e.stopPropagation();
          vscode.postMessage({ type: 'insert', content: s.body, mode: modeSelect.value });
        });

        const renameBtn = document.createElement('button');
        renameBtn.className = 'icon';
        renameBtn.textContent = '✎';
        renameBtn.title = 'Rename';
        renameBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          vscode.postMessage({ type: 'renameSnippet', id: s.id });
        });

        const delBtn = document.createElement('button');
        delBtn.className = 'icon';
        delBtn.textContent = '×';
        delBtn.title = 'Delete';
        delBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          vscode.postMessage({ type: 'deleteSnippet', id: s.id });
        });

        row.appendChild(label);
        row.appendChild(insertBtnSm);
        row.appendChild(renameBtn);
        row.appendChild(delBtn);
        snippetList.appendChild(row);
      }
    }

    window.addEventListener('message', (ev) => {
      const msg = ev.data;
      if (msg.type === 'init') {
        pad.value = msg.draft || '';
        renderSnippets(msg.snippets || []);
        updateMeta();
      } else if (msg.type === 'snippets') {
        renderSnippets(msg.snippets || []);
      } else if (msg.type === 'error') {
        console.error('[claude-hopper]', msg.message);
      }
    });

    vscode.postMessage({ type: 'ready' });
  </script>
</body>
</html>`;
  }
}

function getNonce(): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  let out = '';
  for (let i = 0; i < 32; i++) out += chars.charAt(Math.floor(Math.random() * chars.length));
  return out;
}
