import { JSDOM } from 'jsdom';
import {
  normalizeEpisodeUrl,
  type ChapterRoad,
  type Plugin,
  type SearchItem,
} from '@kazumi/shared';

export function toRelativeXPath(expr: string): string {
  const trimmed = expr.trim();
  if (!trimmed) return '.';
  if (trimmed.startsWith('//')) {
    return `.${trimmed}`;
  }
  if (trimmed.startsWith('/')) {
    return `.${trimmed}`;
  }
  return trimmed;
}

export function evaluateXPathNodes(doc: Document, contextNode: Node, expr: string): Node[] {
  const trimmed = expr.trim();
  if (!trimmed) return [contextNode];
  const result = doc.evaluate(trimmed, contextNode, null, 7 /* ORDERED_NODE_SNAPSHOT_TYPE */, null);
  const nodes: Node[] = [];
  for (let i = 0; i < result.snapshotLength; i++) {
    const item = result.snapshotItem(i);
    if (item) nodes.push(item);
  }
  return nodes;
}

export function extractTextFromNode(node: Node | undefined): string {
  if (!node) return '';
  if (node.nodeType === 2 /* ATTRIBUTE_NODE */) {
    return (node as Attr).value.trim();
  }
  return (node.textContent ?? '').replace(/\s+/g, ' ').trim();
}

export function extractHrefFromNode(node: Node | undefined): string {
  if (!node) return '';
  if (node.nodeType === 2 /* ATTRIBUTE_NODE */) {
    return (node as Attr).value.trim();
  }
  if (node.nodeType === 1 /* ELEMENT_NODE */) {
    const el = node as Element;
    return (
      el.getAttribute('href') ||
      el.getAttribute('data-href') ||
      el.getAttribute('value') ||
      ''
    ).trim();
  }
  return (node.textContent ?? '').trim();
}

export interface XPathRequestSpec {
  url: string;
  method: 'GET' | 'POST';
  headers: Record<string, string>;
  body?: string;
}

export function buildXPathSearchRequest(
  plugin: Plugin,
  keyword: string,
  userAgent: string,
  cookieHeader?: string,
): XPathRequestSpec {
  const encodedKeyword = encodeURIComponent(keyword);
  const rawSearchUrl = plugin.searchURL.replace(/@keyword/g, encodedKeyword);
  const headers: Record<string, string> = {
    'User-Agent': userAgent,
    Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  };
  if (plugin.referer) {
    headers.Referer = plugin.referer;
  } else if (plugin.baseURL) {
    headers.Referer = plugin.baseURL;
  }
  if (cookieHeader) {
    headers.Cookie = cookieHeader;
  }

  if (!plugin.usePost) {
    return {
      url: rawSearchUrl,
      method: 'GET',
      headers,
    };
  }

  const parsed = new URL(rawSearchUrl);
  const body = parsed.searchParams.toString();
  parsed.search = '';
  headers['Content-Type'] = 'application/x-www-form-urlencoded; charset=UTF-8';

  return {
    url: parsed.toString(),
    method: 'POST',
    headers,
    body,
  };
}

export function parseXPathSearchHtml(html: string, plugin: Plugin): { items: SearchItem[]; doc: Document } {
  const dom = new JSDOM(html);
  const doc = dom.window.document;
  const listNodes = evaluateXPathNodes(doc, doc, plugin.searchList);
  const items: SearchItem[] = [];
  const seen = new Set<string>();

  const relNameExpr = toRelativeXPath(plugin.searchName);
  const relResultExpr = toRelativeXPath(plugin.searchResult);

  for (const node of listNodes) {
    const nameNodes = evaluateXPathNodes(doc, node, relNameExpr);
    const resultNodes = evaluateXPathNodes(doc, node, relResultExpr);

    const name = extractTextFromNode(nameNodes[0]);
    const rawHref = extractHrefFromNode(resultNodes[0]);
    const src = normalizeEpisodeUrl(plugin.baseURL, rawHref);

    if (name && src && !seen.has(src)) {
      seen.add(src);
      items.push({ name, src });
    }
  }

  return { items, doc };
}

export function parseXPathChaptersHtml(html: string, plugin: Plugin): { roads: ChapterRoad[]; doc: Document } {
  const dom = new JSDOM(html);
  const doc = dom.window.document;
  const roadNodes = evaluateXPathNodes(doc, doc, plugin.chapterRoads);
  const relChapterExpr = toRelativeXPath(plugin.chapterResult);
  const roads: ChapterRoad[] = [];

  roadNodes.forEach((roadNode, index) => {
    const chapterNodes = evaluateXPathNodes(doc, roadNode, relChapterExpr);
    const data: string[] = [];
    const identifier: string[] = [];

    for (const chNode of chapterNodes) {
      const href = extractHrefFromNode(chNode);
      const title = extractTextFromNode(chNode);
      const fullUrl = normalizeEpisodeUrl(plugin.baseURL, href);
      if (fullUrl) {
        data.push(fullUrl);
        identifier.push(title || `第${data.length}集`);
      }
    }

    if (data.length > 0) {
      roads.push({
        name: `线路${index + 1}`,
        data,
        identifier,
      });
    }
  });

  return { roads, doc };
}
