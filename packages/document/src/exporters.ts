import type { BlazeDocument, DocumentBlock } from './schema';

function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'");
}

/**
 * Self-written inline HTML-to-Markdown converter.
 */
export function htmlToMarkdown(html: string): string {
  if (!html) return '';
  let md = html;
  md = md.replace(/<br\s*\/?>/gi, '\n');
  md = md.replace(/<strong[^>]*>([\s\S]*?)<\/strong>/gi, '**$1**');
  md = md.replace(/<b[^>]*>([\s\S]*?)<\/b>/gi, '**$1**');
  md = md.replace(/<em[^>]*>([\s\S]*?)<\/em>/gi, '*$1*');
  md = md.replace(/<i[^>]*>([\s\S]*?)<\/i>/gi, '*$1*');
  md = md.replace(/<u[^>]*>([\s\S]*?)<\/u>/gi, '<u>$1</u>');
  md = md.replace(/<(?:s|del|strike)[^>]*>([\s\S]*?)<\/(?:s|del|strike)>/gi, '~~$1~~');
  md = md.replace(/<code[^>]*>([\s\S]*?)<\/code>/gi, '`$1`');
  md = md.replace(/<a[^>]*href=["']([^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi, '[$2]($1)');
  md = md.replace(/<[^>]+>/g, '');
  return decodeHtmlEntities(md).trim();
}

export function htmlToPlainText(html: string): string {
  if (!html) return '';
  return decodeHtmlEntities(html.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '')).trim();
}

export interface ExportedAsset {
  filename: string;
  base64: string;
}

export interface MarkdownExportBundle {
  markdown: string;
  assets: ExportedAsset[];
}

function extFromMime(mime: string, fallback: string): string {
  const m = mime.toLowerCase().split(';')[0]?.trim() ?? '';
  const map: Record<string, string> = {
    'image/png': 'png',
    'image/jpeg': 'jpg',
    'image/jpg': 'jpg',
    'image/webp': 'webp',
    'image/gif': 'gif',
    'image/svg+xml': 'svg',
    'video/mp4': 'mp4',
    'video/webm': 'webm',
    'application/pdf': 'pdf',
    'text/plain': 'txt',
    'application/json': 'json',
  };
  if (map[m]) return map[m]!;
  const sub = m.split('/')[1]?.replace(/[^a-z0-9]/g, '');
  return sub || fallback;
}

function allocateAssetFilename(
  block: DocumentBlock,
  mime: string,
  used: Set<string>,
  idx: number
): string {
  const fallbackExt = extFromMime(mime, block.type === 'image' ? 'png' : block.type === 'video' ? 'mp4' : 'bin');
  const rawName = (block.name ?? '').trim().replace(/[<>:"/\\|?*\x00-\x1f]/g, '_');
  const baseWithExt = rawName
    ? rawName.includes('.')
      ? rawName
      : `${rawName}.${fallbackExt}`
    : `${block.type}_${idx}.${fallbackExt}`;

  let candidate = baseWithExt;
  let counter = 2;
  const dot = baseWithExt.lastIndexOf('.');
  const stem = dot > 0 ? baseWithExt.slice(0, dot) : baseWithExt;
  const ext = dot > 0 ? baseWithExt.slice(dot) : '';
  while (used.has(candidate.toLowerCase())) {
    candidate = `${stem}_${counter}${ext}`;
    counter += 1;
  }
  used.add(candidate.toLowerCase());
  return candidate;
}

/**
 * Converts a BlazeDocument into GitHub-flavored Markdown and extracts embedded base64 media into assets/.
 */
export function documentToMarkdownBundle(doc: BlazeDocument): MarkdownExportBundle {
  const out: string[] = [];
  const assets: ExportedAsset[] = [];
  const usedNames = new Set<string>();
  let assetCounter = 1;

  if (doc.title.trim()) {
    out.push(`# ${doc.title.trim()}`, '');
  }

  for (const block of doc.blocks) {
    if ((block.type === 'image' || block.type === 'video' || block.type === 'file') && block.src) {
      const dataMatch = block.src.match(/^data:([^;]+);base64,(.+)$/);
      if (dataMatch) {
        const mime = dataMatch[1] ?? block.mimeType ?? 'application/octet-stream';
        const base64 = dataMatch[2] ?? '';
        const filename = allocateAssetFilename(block, mime, usedNames, assetCounter++);
        assets.push({ filename, base64 });
        const relPath = `assets/${filename}`;
        if (block.type === 'image') {
          out.push(`![${block.caption || block.name || 'image'}](${relPath})`, '');
        } else if (block.type === 'video') {
          out.push(`[Video: ${block.caption || block.name || filename}](${relPath})`, '');
        } else {
          out.push(`[Attachment: ${block.name || filename} (${formatBytes(block.size ?? 0)})](${relPath})`, '');
        }
        continue;
      }
    }
    out.push(...blockToMarkdown(block), '');
  }

  return {
    markdown: out.join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n',
    assets,
  };
}

/**
 * Converts a BlazeDocument into clean GitHub-flavored Markdown.
 */
export function documentToMarkdown(doc: BlazeDocument): string {
  return documentToMarkdownBundle(doc).markdown;
}

function blockToMarkdown(block: DocumentBlock): string[] {
  switch (block.type) {
    case 'h1':
      return [`# ${htmlToMarkdown(block.html ?? '')}`];
    case 'h2':
      return [`## ${htmlToMarkdown(block.html ?? '')}`];
    case 'h3':
      return [`### ${htmlToMarkdown(block.html ?? '')}`];
    case 'paragraph':
      return [htmlToMarkdown(block.html ?? '')];
    case 'quote':
      return htmlToMarkdown(block.html ?? '')
        .split('\n')
        .map((line) => `> ${line}`);
    case 'bullet_list':
      return (block.items ?? []).map((it) => `- ${htmlToMarkdown(it.html)}`);
    case 'numbered_list':
      return (block.items ?? []).map((it, idx) => `${idx + 1}. ${htmlToMarkdown(it.html)}`);
    case 'check_list':
      return (block.items ?? []).map((it) => `- [${it.checked ? 'x' : ' '}] ${htmlToMarkdown(it.html)}`);
    case 'toggle_list': {
      const summary = htmlToMarkdown(block.html ?? 'Toggle');
      const body = htmlToMarkdown(block.childrenHtml ?? '');
      return [`<details>`, `<summary>${summary}</summary>`, '', body, `</details>`];
    }
    case 'code': {
      const lang = block.language?.trim() ?? '';
      return [`\`\`\`${lang}`, block.code ?? '', `\`\`\``];
    }
    case 'divider':
      return ['---'];
    case 'table': {
      const rows = block.rows ?? [];
      if (rows.length === 0) return [];
      const header = rows[0]!;
      const sep = header.map(() => '---');
      const lines = [`| ${header.join(' | ')} |`, `| ${sep.join(' | ')} |`];
      for (let i = 1; i < rows.length; i += 1) {
        lines.push(`| ${rows[i]!.join(' | ')} |`);
      }
      return lines;
    }
    case 'image':
      return [`![${block.caption || block.name || 'image'}](${block.src ?? ''})`];
    case 'video':
      return [`[Video: ${block.caption || block.name || 'video'}](${block.src ?? ''})`];
    case 'file':
      return [`[Attachment: ${block.name ?? 'file'} (${formatBytes(block.size ?? 0)})](${block.src ?? ''})`];
  }
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

// ============================================================================
// Self-written pure-TS PDF 1.4 Generator (zero external dependencies)
// ============================================================================

interface PdfLine {
  text: string;
  font: 'F1' | 'F2' | 'F3'; // F1=Helvetica, F2=Helvetica-Bold, F3=Courier
  size: number;
  indent?: number;
  spaceAfter?: number;
}

function sanitizePdfText(input: string): string {
  // Map common Unicode punctuation to WinAnsi / ASCII equivalents for standard Type1 fonts
  return input
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2022/g, '*')
    .replace(/[^\x20-\x7E]/g, ' ');
}

function escapePdfString(str: string): string {
  return sanitizePdfText(str).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

function wrapText(text: string, maxChars: number): string[] {
  const clean = sanitizePdfText(text);
  const paragraphs = clean.split('\n');
  const lines: string[] = [];

  for (const para of paragraphs) {
    if (!para.trim()) {
      lines.push('');
      continue;
    }
    const words = para.split(/\s+/);
    let current = '';
    for (const w of words) {
      if (!current) {
        current = w;
      } else if (current.length + 1 + w.length <= maxChars) {
        current += ` ${w}`;
      } else {
        lines.push(current);
        current = w;
      }
    }
    if (current) lines.push(current);
  }
  return lines;
}

function buildPdfLines(doc: BlazeDocument): PdfLine[] {
  const lines: PdfLine[] = [];

  if (doc.title.trim()) {
    for (const l of wrapText(doc.title.trim(), 48)) {
      lines.push({ text: l, font: 'F2', size: 20, spaceAfter: 6 });
    }
    lines.push({ text: '', font: 'F1', size: 10, spaceAfter: 6 });
  }

  for (const block of doc.blocks) {
    switch (block.type) {
      case 'h1':
        for (const l of wrapText(htmlToPlainText(block.html ?? ''), 54)) {
          lines.push({ text: l, font: 'F2', size: 16, spaceAfter: 5 });
        }
        lines.push({ text: '', font: 'F1', size: 6, spaceAfter: 4 });
        break;
      case 'h2':
        for (const l of wrapText(htmlToPlainText(block.html ?? ''), 60)) {
          lines.push({ text: l, font: 'F2', size: 14, spaceAfter: 4 });
        }
        lines.push({ text: '', font: 'F1', size: 6, spaceAfter: 3 });
        break;
      case 'h3':
        for (const l of wrapText(htmlToPlainText(block.html ?? ''), 68)) {
          lines.push({ text: l, font: 'F2', size: 12, spaceAfter: 4 });
        }
        break;
      case 'paragraph': {
        const txt = htmlToPlainText(block.html ?? '');
        if (!txt) {
          lines.push({ text: '', font: 'F1', size: 11, spaceAfter: 4 });
        } else {
          for (const l of wrapText(txt, 82)) {
            lines.push({ text: l, font: 'F1', size: 11, spaceAfter: 4 });
          }
          lines.push({ text: '', font: 'F1', size: 6, spaceAfter: 4 });
        }
        break;
      }
      case 'quote': {
        const txt = htmlToPlainText(block.html ?? '');
        for (const l of wrapText(txt, 74)) {
          lines.push({ text: `| ${l}`, font: 'F1', size: 11, indent: 14, spaceAfter: 4 });
        }
        lines.push({ text: '', font: 'F1', size: 6, spaceAfter: 4 });
        break;
      }
      case 'bullet_list':
        for (const it of block.items ?? []) {
          for (const [i, l] of wrapText(htmlToPlainText(it.html), 76).entries()) {
            lines.push({ text: `${i === 0 ? '* ' : '  '}${l}`, font: 'F1', size: 11, indent: 14, spaceAfter: 3 });
          }
        }
        lines.push({ text: '', font: 'F1', size: 6, spaceAfter: 4 });
        break;
      case 'numbered_list':
        for (const [idx, it] of (block.items ?? []).entries()) {
          for (const [i, l] of wrapText(htmlToPlainText(it.html), 74).entries()) {
            lines.push({
              text: `${i === 0 ? `${idx + 1}. ` : '   '}${l}`,
              font: 'F1',
              size: 11,
              indent: 14,
              spaceAfter: 3,
            });
          }
        }
        lines.push({ text: '', font: 'F1', size: 6, spaceAfter: 4 });
        break;
      case 'check_list':
        for (const it of block.items ?? []) {
          const box = it.checked ? '[x]' : '[ ]';
          for (const [i, l] of wrapText(htmlToPlainText(it.html), 74).entries()) {
            lines.push({
              text: `${i === 0 ? `${box} ` : '    '}${l}`,
              font: 'F1',
              size: 11,
              indent: 14,
              spaceAfter: 3,
            });
          }
        }
        lines.push({ text: '', font: 'F1', size: 6, spaceAfter: 4 });
        break;
      case 'toggle_list':
        lines.push({
          text: `> ${htmlToPlainText(block.html ?? 'Toggle')}`,
          font: 'F2',
          size: 11,
          spaceAfter: 3,
        });
        for (const l of wrapText(htmlToPlainText(block.childrenHtml ?? ''), 76)) {
          lines.push({ text: l, font: 'F1', size: 10.5, indent: 14, spaceAfter: 3 });
        }
        lines.push({ text: '', font: 'F1', size: 6, spaceAfter: 4 });
        break;
      case 'code':
        for (const l of (block.code ?? '').split('\n')) {
          for (const wl of wrapText(l, 78)) {
            lines.push({ text: wl, font: 'F3', size: 9.5, indent: 10, spaceAfter: 3 });
          }
        }
        lines.push({ text: '', font: 'F1', size: 6, spaceAfter: 4 });
        break;
      case 'divider':
        lines.push({ text: '--------------------------------------------------------------------', font: 'F1', size: 10, spaceAfter: 8 });
        break;
      case 'table':
        for (const row of block.rows ?? []) {
          lines.push({ text: `| ${row.join(' | ')} |`, font: 'F3', size: 9.5, spaceAfter: 3 });
        }
        lines.push({ text: '', font: 'F1', size: 6, spaceAfter: 4 });
        break;
      case 'image':
        lines.push({ text: `[Image: ${block.caption || block.name || 'embedded image'}]`, font: 'F1', size: 10.5, spaceAfter: 6 });
        break;
      case 'video':
        lines.push({ text: `[Video: ${block.caption || block.name || 'embedded video'}]`, font: 'F1', size: 10.5, spaceAfter: 6 });
        break;
      case 'file':
        lines.push({
          text: `[Attachment: ${block.name ?? 'file'} (${formatBytes(block.size ?? 0)})]`,
          font: 'F1',
          size: 10.5,
          spaceAfter: 6,
        });
        break;
    }
  }

  return lines;
}

/**
 * Generates a valid binary PDF 1.4 document from a BlazeDocument.
 */
export function documentToPdfBytes(doc: BlazeDocument): Uint8Array {
  const pageWidth = 612;
  const pageHeight = 792;
  const marginX = 54;
  const topY = pageHeight - 54;
  const bottomY = 54;

  const pdfLines = buildPdfLines(doc);
  const pages: string[] = [];
  let streamParts: string[] = [];
  let y = topY;

  for (const line of pdfLines) {
    const step = line.size + (line.spaceAfter ?? 4);
    if (y - step < bottomY) {
      pages.push(streamParts.join('\n'));
      streamParts = [];
      y = topY;
    }
    if (line.text) {
      const x = marginX + (line.indent ?? 0);
      streamParts.push(`BT /${line.font} ${line.size} Tf ${x} ${y.toFixed(1)} Td (${escapePdfString(line.text)}) Tj ET`);
    }
    y -= step;
  }
  if (streamParts.length > 0 || pages.length === 0) {
    pages.push(streamParts.join('\n'));
  }

  // Build PDF objects:
  // 1: Catalog, 2: Pages, 3: F1 Helvetica, 4: F2 Helvetica-Bold, 5: F3 Courier
  // Then for each page i: PageObj (6 + i*2), ContentObj (7 + i*2)
  const objects: string[] = [];
  const pageIds: number[] = [];

  for (let i = 0; i < pages.length; i += 1) {
    pageIds.push(6 + i * 2);
  }

  objects.push(`1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n`);
  objects.push(`2 0 obj\n<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>\nendobj\n`);
  objects.push(`3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n`);
  objects.push(`4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n`);
  objects.push(`5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>\nendobj\n`);

  for (let i = 0; i < pages.length; i += 1) {
    const pageObjId = 6 + i * 2;
    const contentObjId = 7 + i * 2;
    const content = pages[i]!;
    objects.push(
      `${pageObjId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R >> >> /Contents ${contentObjId} 0 R >>\nendobj\n`
    );
    objects.push(
      `${contentObjId} 0 obj\n<< /Length ${content.length} >>\nstream\n${content}\nendstream\nendobj\n`
    );
  }

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(pdf.length);
    pdf += obj;
  }

  const xrefOffset = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += `0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i += 1) {
    pdf += `${String(offsets[i]!).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

  const bytes = new Uint8Array(pdf.length);
  for (let i = 0; i < pdf.length; i += 1) {
    bytes[i] = pdf.charCodeAt(i) & 0xff;
  }
  return bytes;
}

export function documentToPdfBase64(doc: BlazeDocument): string {
  const bytes = documentToPdfBytes(doc);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}
