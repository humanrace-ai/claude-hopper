export interface TerminalLike {
  sendText(text: string, addNewLine?: boolean): void;
  show(preserveFocus?: boolean): void;
  name: string;
}

export interface TerminalProvider {
  getActiveTerminal(): TerminalLike | undefined;
}

export class TerminalInjectorService {
  private terminalProvider: TerminalProvider;

  constructor(terminalProvider: TerminalProvider) {
    this.terminalProvider = terminalProvider;
  }

  inject(text: string, addNewLine = false): void {
    const terminal = this.terminalProvider.getActiveTerminal();
    if (!terminal) {
      throw new Error('No active terminal available');
    }
    terminal.sendText(text, addNewLine);
    terminal.show(true);
  }
}
