import { paragraphs, type DocsBody, type Paragraph } from './docs-model';

export interface Marker {
  date: string;
  startIndex: number;
  endIndex: number;
  /** Position in `paragraphs`. */
  position: number;
}

export interface Structure {
  paragraphs: Paragraph[];
  introduction: Paragraph[];
  /** Newest first, as found in the document. */
  markers: Marker[];
  /** Start of the document's final (terminator) paragraph: the last valid insertion index. */
  endIndex: number;
}

export function parseStructure(body: DocsBody): Structure {
  const ps = paragraphs(body);
  const markers: Marker[] = [];
  ps.forEach((p, position) => {
    if (p.block.kind === 'date') markers.push({ date: p.block.date, startIndex: p.startIndex, endIndex: p.endIndex, position });
  });
  const last = body.content.at(-1)!;
  return {
    paragraphs: ps,
    introduction: ps.slice(0, markers[0]?.position ?? ps.length),
    markers,
    endIndex: last.startIndex ?? 1,
  };
}
