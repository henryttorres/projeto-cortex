import { Fragment, ReactNode, useEffect, useMemo, useRef } from 'react';

export const PARALLEL_TRANSLATION_SELECTOR =
  '.google-src-text, [data-immersive-translate-translation-element-mark], .immersive-translate-target-wrapper, .immersive-translate-target-inner, font[class*="immersive-translate"]';

const INLINE_TOKEN_PATTERN = /(\[(?:(?:chunkId=|chunk_id=|id=)?[A-Za-z0-9_.:=-]{6,128}|[^\]]*?[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}[^\]]*)\])|(Fonte\s+verificada\s+#([0-9a-f]{6,12})\b)|(\*\*[^*\r\n]+\*\*)|(https:\/\/[^\s)\]]+)/gi;

function normalizeCitationId(raw: string): string {
  const inner = raw.slice(1, -1).trim();
  const uuidMatch = inner.match(/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i);
  if (uuidMatch) return uuidMatch[1];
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
    if (match[1] || match[2]) {
      const cid = match[1] ? normalizeCitationId(full) : match[3];
      const shortId = cid.length > 8 ? cid.slice(0, 8) : cid;
      const key = shortId.toLowerCase();
      if (!seenIds.has(key)) {
        seenIds.add(key);
        nodes.push(
          <span
            key={`${lineKey}-cit-${partIdx++}`}
            className="chat-citation-pill notranslate"
            translate="no"
            data-no-translate="true"
            data-immersive-translate-walked="true"
            data-immersive-translate-effect="excluded"
            title={`Fonte auditada do acervo: ${cid}`}
          >
            Fonte verificada #{shortId}
          </span>,
        );
      } else if (nodes.length > 0 && typeof nodes[nodes.length - 1] === 'string') {
        nodes[nodes.length - 1] = (nodes[nodes.length - 1] as string).replace(/[ \t]+$/, '');
      }
    } else if (match[4]) {
      nodes.push(
        <strong key={`${lineKey}-b-${partIdx++}`}>
          {full.slice(2, -2)}
        </strong>,
      );
    } else if (match[5]) {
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
  const rootRef = useRef<HTMLDivElement>(null);
  const paragraphs = useMemo(
    () => text.split(/\n\s*\n/).filter(block => block.trim().length > 0),
    [text],
  );

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const scrub = () => {
      root.querySelectorAll(PARALLEL_TRANSLATION_SELECTOR).forEach(node => node.remove());
    };
    scrub();
    if (typeof MutationObserver === 'undefined') return;
    const observer = new MutationObserver(() => scrub());
    observer.observe(root, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [text]);

  if (!paragraphs.length) {
    return (
      <div
        ref={rootRef}
        className="office-chat__formatted notranslate"
        translate="no"
        data-no-translate="true"
        data-immersive-translate-walked="true"
        data-immersive-translate-effect="excluded"
      />
    );
  }

  const seenInMessage = new Set<string>();

  return (
    <div
      ref={rootRef}
      className="office-chat__formatted notranslate"
      translate="no"
      data-no-translate="true"
      data-immersive-translate-walked="true"
      data-immersive-translate-effect="excluded"
    >
      {paragraphs.map((block, blockIndex) => {
        const lines = block.split('\n');
        return (
          <p
            key={`p-${blockIndex}`}
            className="notranslate"
            translate="no"
            data-no-translate="true"
            data-immersive-translate-walked="true"
            data-immersive-translate-effect="excluded"
          >
            {lines.map((line, lineIndex) => (
              <Fragment key={`l-${blockIndex}-${lineIndex}`}>
                {lineIndex > 0 && <br />}
                {renderInlineLine(line, seenInMessage, `${blockIndex}-${lineIndex}`)}
              </Fragment>
            ))}
          </p>
        );
      })}
    </div>
  );
}
