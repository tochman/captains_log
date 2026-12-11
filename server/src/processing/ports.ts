// Provider ports (contracts/provider-ports.md). Adapters throw ProviderError on failure.

export interface Transcriber {
  transcribe(input: {
    operationId: string;
    audio: Uint8Array;
    mimeType: string;
    languageHint: 'sv' | 'en' | 'auto';
  }): Promise<{ text: string }>;
}

export interface UncertainSpan {
  start: number;
  end: number;
}

export interface Composer {
  compose(input: { operationId: string; transcript: string; locale: string }): Promise<{
    text: string;
    uncertainSpans: UncertainSpan[];
  }>;
}
