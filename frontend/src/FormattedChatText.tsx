import { CSSProperties, RefObject, useEffect, useLayoutEffect, useRef } from 'react';

export const PARALLEL_TRANSLATION_SELECTOR =
  '.google-src-text, [data-immersive-translate-translation-element-mark], .immersive-translate-target-wrapper, .immersive-translate-target-inner, font[class*="immersive-translate"]';

const INLINE_TOKEN_PATTERN = /(\[(?:(?:chunkId=|chunk_id=|id=)?[A-Za-z0-9_.:=-]{6,128}|[^\]]*?[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}[^\]]*)\])|(Fonte\s+verificada\s+#([0-9a-f]{6,12})\b)|(\*\*[^*\r\n]+\*\*)|(https:\/\/[^\s)\]]+)/gi;

const INLINE_HIDDEN_STYLE_RE = /(?:display\s*:\s*none|visibility\s*:\s*hidden|font-size\s*:\s*0(?:px|em|rem|%)?(?:\s*;|$)|opacity\s*:\s*0(?:\s*;|$))/i;
const MAX_CANONICAL_RESTORES_PER_WINDOW = 4;
const CANONICAL_WINDOW_MS = 250;
const OWNED_CANONICAL_HOSTS = new WeakSet<Element>();

function isOrContainsOwnedHost(el: Element): boolean {
  if (OWNED_CANONICAL_HOSTS.has(el)) return true;
  const hosts = el.querySelectorAll('[data-cortex-canonical-host="1"]');
  for (let i = 0; i < hosts.length; i += 1) {
    if (OWNED_CANONICAL_HOSTS.has(hosts[i])) return true;
  }
  return false;
}

function applyNoTranslateAttrs(el: Element): void {
  el.classList.add('notranslate');
  el.setAttribute('translate', 'no');
  el.setAttribute('data-no-translate', 'true');
  el.setAttribute('data-immersive-translate-walked', 'true');
  el.setAttribute('data-immersive-translate-effect', 'excluded');
}

export function isElementVisuallyHidden(el: Element): boolean {
  if (el instanceof HTMLElement && el.hidden) return true;
  if (el.getAttribute('aria-hidden') === 'true') return true;
  if (el.matches(PARALLEL_TRANSLATION_SELECTOR)) return true;
  const inlineStyle = el.getAttribute('style') || '';
  if (inlineStyle && INLINE_HIDDEN_STYLE_RE.test(inlineStyle)) return true;
  if (typeof window !== 'undefined' && typeof window.getComputedStyle === 'function') {
    const computed = window.getComputedStyle(el);
    if (
      computed.display === 'none'
      || computed.visibility === 'hidden'
      || computed.fontSize === '0px'
    ) {
      return true;
    }
    const hasActiveAnimation = Boolean(computed.animationName && computed.animationName !== 'none');
    const hasActiveTransition = Boolean(
      computed.transitionDuration
      && computed.transitionDuration !== '0s'
      && computed.transitionProperty
      && computed.transitionProperty !== 'none',
    );
    if (computed.opacity === '0' && !hasActiveAnimation && !hasActiveTransition) {
      return true;
    }
  }
  return false;
}

function scrubStageTwoFallback(
  root: HTMLElement,
  canonicalText: Map<Text, string>,
  expectedTextContent: string,
): void {
  Array.from(root.querySelectorAll('*')).forEach(el => {
    if (el.isConnected && isElementVisuallyHidden(el)) {
      el.remove();
    }
  });

  if (root.textContent === expectedTextContent) return;

  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const textNodes: Text[] = [];
  let current = walker.nextNode();
  while (current) {
    textNodes.push(current as Text);
    current = walker.nextNode();
  }

  for (const node of textNodes) {
    if ((root.textContent || '').trim() === expectedTextContent.trim()) break;
    const expected = canonicalText.get(node);
    if (expected !== undefined) {
      if (node.data !== expected) {
        node.data = expected;
      }
      continue;
    }
    const trimmed = node.data.trim();
    if (!trimmed) continue;
    const isDuplicateOfCanonical = Array.from(canonicalText.values()).some(val => {
      const c = val.trim();
      return c.length > 0 && (trimmed === c || (trimmed.includes(c) && c.length >= 12));
    });
    if (
      (isDuplicateOfCanonical || expectedTextContent.length > 0)
      && (root.textContent || '').length > expectedTextContent.length
    ) {
      node.remove();
    }
  }
}

function attachCanonicalTreeGuard(
  root: HTMLElement,
  canonicalChildren: Map<Node, Node[]>,
  canonicalText: Map<Text, string>,
  expectedTextContent: string,
): () => void {
  let restoreCount = 0;
  let windowStart = 0;

  const isCanonicalTreeIntact = (): boolean => {
    for (const [node, expected] of canonicalText) {
      if (!node.isConnected || node.data !== expected) return false;
    }
    for (const [parent, expectedKids] of canonicalChildren) {
      const actualKids = parent.childNodes;
      if (actualKids.length !== expectedKids.length) return false;
      for (let idx = 0; idx < expectedKids.length; idx += 1) {
        if (actualKids[idx] !== expectedKids[idx]) return false;
      }
    }
    return true;
  };

  if (typeof MutationObserver === 'undefined') {
    return () => {
      root.replaceChildren();
    };
  }

  const observer = new MutationObserver(() => {
    if (isCanonicalTreeIntact()) return;

    observer.disconnect();
    try {
      const now = Date.now();
      if (now - windowStart > CANONICAL_WINDOW_MS) {
        windowStart = now;
        restoreCount = 0;
      }
      restoreCount += 1;

      if (restoreCount <= MAX_CANONICAL_RESTORES_PER_WINDOW) {
        for (const [textNode, expectedData] of canonicalText) {
          if (textNode.data !== expectedData) {
            textNode.data = expectedData;
          }
        }
        for (const [parent, expectedKids] of canonicalChildren) {
          (parent as Element).replaceChildren(...expectedKids);
        }
      } else {
        scrubStageTwoFallback(root, canonicalText, expectedTextContent);
      }
    } finally {
      observer.observe(root, { childList: true, subtree: true, characterData: true });
    }
  });

  observer.observe(root, { childList: true, subtree: true, characterData: true });

  return () => {
    observer.disconnect();
    root.replaceChildren();
  };
}

export function scrubBubbleContainer(container: HTMLElement): void {
  Array.from(container.querySelectorAll('[data-cortex-bubble="1"]')).forEach(bubble => {
    const seenSlots = new Map<string, Element>();
    Array.from(bubble.children).forEach(child => {
      const slot = child.getAttribute('data-cortex-slot');
      if (!slot) {
        child.remove();
        return;
      }
      const existing = seenSlots.get(slot);
      if (!existing) {
        seenSlots.set(slot, child);
        return;
      }
      const existingOwned = isOrContainsOwnedHost(existing);
      const childOwned = isOrContainsOwnedHost(child);
      if (childOwned && !existingOwned) {
        existing.remove();
        seenSlots.set(slot, child);
      } else {
        child.remove();
      }
    });

    Array.from(bubble.querySelectorAll('*')).forEach(el => {
      if (!el.isConnected) return;
      if (el.closest('[data-cortex-canonical-host="1"]')) return;
      if (el.hasAttribute('data-cortex-slot')) return;
      if (isOrContainsOwnedHost(el)) return;
      if ((el.textContent || '').trim().length > 0 && isElementVisuallyHidden(el)) {
        el.remove();
      }
    });
  });
}

export function useBubbleContainerScrubber(
  containerRef: RefObject<HTMLElement | null>,
  deps: readonly unknown[],
): void {
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    scrubBubbleContainer(container);
    if (typeof MutationObserver === 'undefined') return;
    let scrubbing = false;
    const observer = new MutationObserver(() => {
      if (scrubbing) return;
      scrubbing = true;
      observer.disconnect();
      try {
        scrubBubbleContainer(container);
      } finally {
        scrubbing = false;
        observer.observe(container, {
          childList: true,
          subtree: true,
          attributes: true,
          attributeFilter: ['style', 'class', 'hidden'],
        });
      }
    });
    observer.observe(container, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['style', 'class', 'hidden'],
    });
    return () => observer.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}

type CanonicalTextProps = {
  as?: 'span' | 'strong' | 'p' | 'h4';
  text: string;
  className?: string;
  style?: CSSProperties;
  title?: string;
  testId?: string;
  slot?: string;
};

export function CanonicalText({
  as: Tag = 'span',
  text,
  className,
  style,
  title,
  testId,
  slot,
}: CanonicalTextProps) {
  const hostRef = useRef<HTMLElement | null>(null);

  useLayoutEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    OWNED_CANONICAL_HOSTS.add(host);
    const canonicalChildren = new Map<Node, Node[]>();
    const canonicalText = new Map<Text, string>();
    const node = document.createTextNode(text);
    canonicalText.set(node, text);
    canonicalChildren.set(host, text ? [node] : []);
    if (text) {
      host.replaceChildren(node);
    } else {
      host.replaceChildren();
    }
    return attachCanonicalTreeGuard(host, canonicalChildren, canonicalText, text);
  }, [text]);

  const mergedClass = className ? `${className} notranslate` : 'notranslate';

  return (
    <Tag
      ref={hostRef as RefObject<never>}
      className={mergedClass}
      style={style}
      title={title}
      data-testid={testId}
      data-cortex-slot={slot}
      data-cortex-canonical-host="1"
      translate="no"
      data-no-translate="true"
      data-immersive-translate-walked="true"
      data-immersive-translate-effect="excluded"
    />
  );
}

function normalizeCitationId(raw: string): string {
  const inner = raw.slice(1, -1).trim();
  const uuidMatch = inner.match(/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i);
  if (uuidMatch) return uuidMatch[1];
  for (const prefix of ['chunkId=', 'chunk_id=', 'id=']) {
    if (inner.startsWith(prefix)) return inner.slice(prefix.length).trim();
  }
  return inner;
}

function buildCanonicalInlineNodes(
  line: string,
  seenIds: Set<string>,
  canonicalChildren: Map<Node, Node[]>,
  canonicalText: Map<Text, string>,
): Node[] {
  const nodes: Node[] = [];
  let lastIndex = 0;
  INLINE_TOKEN_PATTERN.lastIndex = 0;
  let match: RegExpExecArray | null;

  const pushText = (value: string) => {
    if (!value) return;
    const textNode = document.createTextNode(value);
    canonicalText.set(textNode, value);
    nodes.push(textNode);
  };

  while ((match = INLINE_TOKEN_PATTERN.exec(line)) !== null) {
    if (match.index > lastIndex) {
      pushText(line.slice(lastIndex, match.index));
    }

    const full = match[0];
    if (match[1] || match[2]) {
      const cid = match[1] ? normalizeCitationId(full) : match[3];
      const shortId = cid.length > 8 ? cid.slice(0, 8) : cid;
      const key = shortId.toLowerCase();
      if (!seenIds.has(key)) {
        seenIds.add(key);
        const span = document.createElement('span');
        span.className = 'chat-citation-pill notranslate';
        span.title = `Fonte auditada do acervo: ${cid}`;
        applyNoTranslateAttrs(span);
        const pillText = `Fonte verificada #${shortId}`;
        const pillTextNode = document.createTextNode(pillText);
        span.appendChild(pillTextNode);
        canonicalText.set(pillTextNode, pillText);
        canonicalChildren.set(span, [pillTextNode]);
        nodes.push(span);
      } else if (nodes.length > 0 && nodes[nodes.length - 1].nodeType === Node.TEXT_NODE) {
        const prevText = nodes[nodes.length - 1] as Text;
        const trimmedData = prevText.data.replace(/[ \t]+$/, '');
        prevText.data = trimmedData;
        canonicalText.set(prevText, trimmedData);
      }
    } else if (match[4]) {
      const strong = document.createElement('strong');
      applyNoTranslateAttrs(strong);
      const boldText = full.slice(2, -2);
      const boldNode = document.createTextNode(boldText);
      strong.appendChild(boldNode);
      canonicalText.set(boldNode, boldText);
      canonicalChildren.set(strong, [boldNode]);
      nodes.push(strong);
    } else if (match[5]) {
      const trailingMatch = full.match(/[.,;!?]+$/);
      const trailing = trailingMatch ? trailingMatch[0] : '';
      const cleanUrl = trailing ? full.slice(0, -trailing.length) : full;
      const label = cleanUrl.includes('notebook.google.com')
        ? 'Abrir Caderno NotebookLM ↗'
        : cleanUrl;
      const anchor = document.createElement('a');
      anchor.href = cleanUrl;
      anchor.target = '_blank';
      anchor.rel = 'noopener noreferrer';
      anchor.className = 'chat-inline-link notranslate';
      applyNoTranslateAttrs(anchor);
      const linkNode = document.createTextNode(label);
      anchor.appendChild(linkNode);
      canonicalText.set(linkNode, label);
      canonicalChildren.set(anchor, [linkNode]);
      nodes.push(anchor);
      if (trailing) {
        pushText(trailing);
      }
    }

    lastIndex = INLINE_TOKEN_PATTERN.lastIndex;
  }

  if (lastIndex < line.length) {
    pushText(line.slice(lastIndex));
  }
  return nodes;
}

export default function FormattedChatText({ text, slot = 'body' }: { text: string; slot?: string }) {
  const rootRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    OWNED_CANONICAL_HOSTS.add(root);

    const paragraphs = text.split(/\n\s*\n/).filter(block => block.trim().length > 0);
    const canonicalChildren = new Map<Node, Node[]>();
    const canonicalText = new Map<Text, string>();

    if (!paragraphs.length) {
      canonicalChildren.set(root, []);
      root.replaceChildren();
      return attachCanonicalTreeGuard(root, canonicalChildren, canonicalText, '');
    }

    const seenInMessage = new Set<string>();
    const rootKids: Node[] = [];

    for (const block of paragraphs) {
      const p = document.createElement('p');
      applyNoTranslateAttrs(p);
      const pKids: Node[] = [];
      const lines = block.split('\n');
      lines.forEach((line, lineIndex) => {
        if (lineIndex > 0) {
          pKids.push(document.createElement('br'));
        }
        pKids.push(...buildCanonicalInlineNodes(line, seenInMessage, canonicalChildren, canonicalText));
      });
      p.replaceChildren(...pKids);
      canonicalChildren.set(p, pKids);
      rootKids.push(p);
    }

    canonicalChildren.set(root, rootKids);
    root.replaceChildren(...rootKids);
    const expectedTextContent = root.textContent || '';

    return attachCanonicalTreeGuard(root, canonicalChildren, canonicalText, expectedTextContent);
  }, [text]);

  return (
    <div
      ref={rootRef}
      className="office-chat__formatted notranslate"
      data-cortex-slot={slot}
      data-cortex-canonical-host="1"
      translate="no"
      data-no-translate="true"
      data-immersive-translate-walked="true"
      data-immersive-translate-effect="excluded"
    />
  );
}
