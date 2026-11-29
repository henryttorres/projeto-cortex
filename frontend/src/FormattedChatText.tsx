import { Fragment, ReactNode } from 'react';

const INLINE_TOKEN_PATTERN = /(\[(?:chunkId=|chunk_id=|id=)?[A-Za-z0-9_.:=-]{6,128}\])|(\*\*[^*\r\n]+\*\*)|(https:\/\/[^\s)\]]+)/g;

function normalizeCitationId(raw: string): string {
  const inner = raw.slice(1, -1).trim();
  for (const prefix of ['chunkId=', 'chunk_id=', 'id=']) {
    if (inner.startsWith(prefix)) return inner.slice(prefix.length).trim();
  }
  return inner;
}

function renderInlineLine(line: string, seenIds: Set<string>, lineKey: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  let lastIndex = 0;
  INLINE_TOKEN_PATTERN.lastIndex = 0;
  let match: RegExpExecArray | null;
  let partIdx = 0;

  while ((match = INLINE_TOKEN_PATTERN.exec(line)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(line.slice(lastIndex, match.index));
    }

    const full = match[0];
    if (match[1]) {
      const cid = normalizeCitationId(full);
      if (!seenIds.has(cid)) {
        seenIds.add(cid);
        const shortId = cid.length > 8 ? cid.slice(0, 8) : cid;
        nodes.push(
          <span
            key={`${lineKey}-cit-${partIdx++}`}
            className="chat-citation-pill"
            title={`Fonte auditada do acervo: ${cid}`}
          >
            Fonte verificada #{shortId}
          </span>,
        );
      }
    } else if (match[2]) {
      nodes.push(
        <strong key={`${lineKey}-b-${partIdx++}`}>
          {full.slice(2, -2)}
        </strong>,
      );
    } else if (match[3]) {
      const trailingMatch = full.match(/[.,;!?]+$/);
      const trailing = trailingMatch ? trailingMatch[0] : '';
      const cleanUrl = trailing ? full.slice(0, -trailing.length) : full;
      const label = cleanUrl.includes('notebook.google.com')
        ? 'Abrir Caderno NotebookLM ↗'
        : cleanUrl;
      nodes.push(
        <Fragment key={`${lineKey}-url-${partIdx++}`}>
          <a
            href={cleanUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="chat-inline-link"
          >
            {label}
          </a>
          {trailing}
        </Fragment>,
      );
    }

    lastIndex = INLINE_TOKEN_PATTERN.lastIndex;
  }

  if (lastIndex < line.length) {
    nodes.push(line.slice(lastIndex));
  }
  return nodes;
}

export default function FormattedChatText({ text }: { text: string }) {
  const paragraphs = text.split(/\n\s*\n/).filter(block => block.trim().length > 0);
  if (!paragraphs.length) return <div className="office-chat__formatted" />;

  return (
    <div className="office-chat__formatted">
      {paragraphs.map((block, blockIndex) => {
        const seenInBlock = new Set<string>();
        const lines = block.split('\n');
        return (
          <p key={`p-${blockIndex}`}>
            {lines.map((line, lineIndex) => (
              <Fragment key={`l-${blockIndex}-${lineIndex}`}>
                {lineIndex > 0 && <br />}
                {renderInlineLine(line, seenInBlock, `${blockIndex}-${lineIndex}`)}
              </Fragment>
            ))}
          </p>
        );
      })}
    </div>
  );
}
