import type { DesignTokens, Project, SelectedNodeInfo } from '../types';

export function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function sanitizeArtboardHtml(html: string): string {
  if (!html) return '';
  const { container } = parseHtmlFragment(html);
  // Strip potentially dangerous tags
  container
    .querySelectorAll('script, iframe, object, embed, link[rel="import"], base')
    .forEach((el) => el.remove());

  // Strip inline JS event handlers (onclick, onerror, etc.) and javascript: URIs
  container.querySelectorAll('*').forEach((el) => {
    for (const attr of Array.from(el.attributes)) {
      const name = attr.name.toLowerCase();
      if (name.startsWith('on')) {
        el.removeAttribute(attr.name);
      } else if (
        (name === 'href' || name === 'src' || name === 'action') &&
        attr.value.trim().toLowerCase().startsWith('javascript:')
      ) {
        el.removeAttribute(attr.name);
      }
    }
  });
  return container.innerHTML;
}

function parseHtmlFragment(html: string): { doc: Document; container: HTMLElement } {
  const parser = new DOMParser();
  const doc = parser.parseFromString(`<div id="__tigma_wrap__">${html}</div>`, 'text/html');
  const container = doc.getElementById('__tigma_wrap__') as HTMLElement;
  return { doc, container };
}

function findNode(container: HTMLElement, nodeId: string): HTMLElement | null {
  return container.querySelector(`[data-node-id="${CSS.escape(nodeId)}"]`) as HTMLElement | null;
}

function uniqueNodeId(prefix = 'el'): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 7)}`;
}

export function extractNodeInfo(
  artboardHtml: string,
  artboardId: string,
  nodeId: string
): SelectedNodeInfo | null {
  const { container } = parseHtmlFragment(artboardHtml);
  const target = findNode(container, nodeId);
  if (!target) return null;

  const clone = target.cloneNode(true) as HTMLElement;
  clone.removeAttribute('data-tigma-hover');
  clone.removeAttribute('data-tigma-selected');
  clone.removeAttribute('data-tigma-editing');
  clone.removeAttribute('contenteditable');

  return {
    artboardId,
    nodeId,
    tagName: target.tagName.toLowerCase(),
    textContent: (target.textContent || '').trim().slice(0, 200),
    className: typeof target.className === 'string' ? target.className : '',
    outerHTML: clone.outerHTML,
    hasChildElements: target.children.length > 0,
  };
}

export interface NodeStylePatch {
  text?: string;
  backgroundColor?: string;
  color?: string;
  fontSize?: string;
  fontWeight?: string;
  padding?: string;
  gap?: string;
  borderRadius?: string;
  positionMode?: 'flow' | 'free';
  left?: string;
  top?: string;
}

export function replaceNodeOuterHtml(
  artboardHtml: string,
  nodeId: string,
  newOuterHtml: string
): string {
  const { doc, container } = parseHtmlFragment(artboardHtml);
  const target = findNode(container, nodeId);
  if (!target) return artboardHtml;

  const temp = doc.createElement('div');
  temp.innerHTML = sanitizeArtboardHtml(newOuterHtml.trim());
  const replacement = temp.firstElementChild as HTMLElement | null;
  if (!replacement) return artboardHtml;

  if (!replacement.getAttribute('data-node-id')) {
    replacement.setAttribute('data-node-id', nodeId);
  }
  target.replaceWith(replacement);
  return container.innerHTML;
}

export function updateNodeProperties(
  artboardHtml: string,
  nodeId: string,
  patch: NodeStylePatch
): string {
  const { container } = parseHtmlFragment(artboardHtml);
  const target = findNode(container, nodeId);
  if (!target) return artboardHtml;

  if (patch.text !== undefined) {
    // Only update leaf elements or existing direct text node — never wipe child elements!
    if (target.children.length === 0) {
      target.textContent = patch.text;
    } else {
      const firstTextNode = Array.from(target.childNodes).find(
        (n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim()
      );
      if (firstTextNode) {
        firstTextNode.textContent = patch.text;
      }
    }
  }

  if (patch.backgroundColor !== undefined) {
    target.style.backgroundColor = patch.backgroundColor;
  }
  if (patch.color !== undefined) {
    target.style.color = patch.color;
  }
  if (patch.fontSize !== undefined) {
    target.style.fontSize = patch.fontSize;
  }
  if (patch.fontWeight !== undefined) {
    target.style.fontWeight = patch.fontWeight;
  }
  if (patch.padding !== undefined) {
    target.style.padding = patch.padding;
  }
  if (patch.gap !== undefined) {
    target.style.gap = patch.gap;
    if (!target.style.display) {
      target.style.display = 'flex';
    }
  }
  if (patch.borderRadius !== undefined) {
    target.style.borderRadius = patch.borderRadius;
  }
  if (patch.positionMode === 'free') {
    target.style.position = 'absolute';
    target.style.left = patch.left || target.style.left || '24px';
    target.style.top = patch.top || target.style.top || '24px';
    target.style.zIndex = '20';
  } else if (patch.positionMode === 'flow') {
    target.style.position = 'relative';
    target.style.left = '';
    target.style.top = '';
    target.style.zIndex = '';
  } else {
    if (patch.left !== undefined) target.style.left = patch.left;
    if (patch.top !== undefined) target.style.top = patch.top;
  }

  return container.innerHTML;
}

export function insertElementIntoArtboard(
  artboardHtml: string,
  targetNodeId: string | null,
  kind: 'box' | 'text' | 'image'
): { html: string; newNodeId: string } {
  const { doc, container } = parseHtmlFragment(artboardHtml);
  const newNodeId = uniqueNodeId(kind);

  const root =
    (targetNodeId ? findNode(container, targetNodeId) : null) ||
    (container.firstElementChild as HTMLElement | null) ||
    container;

  let el: HTMLElement;
  if (kind === 'box') {
    el = doc.createElement('div');
    el.setAttribute('data-node-id', newNodeId);
    el.className =
      'p-4 rounded-xl bg-slate-100 border border-slate-200 flex flex-col gap-2 my-2';
    el.innerHTML = `<span data-node-id="${uniqueNodeId('lbl')}" class="text-xs font-medium text-slate-600">Container Box</span>`;
  } else if (kind === 'text') {
    el = doc.createElement('p');
    el.setAttribute('data-node-id', newNodeId);
    el.className = 'text-base font-semibold text-slate-800 my-1';
    el.textContent = 'New Text Block';
  } else {
    el = doc.createElement('img');
    el.setAttribute('data-node-id', newNodeId);
    el.setAttribute('src', 'https://placehold.co/400x240/e2e8f0/475569?text=Image+Placeholder');
    el.setAttribute('alt', 'Placeholder');
    el.className = 'w-full h-40 object-cover rounded-xl my-2 border border-slate-200';
  }

  const leafTags = ['P', 'H1', 'H2', 'H3', 'H4', 'SPAN', 'BUTTON', 'IMG', 'INPUT', 'LABEL'];
  if (root !== container && leafTags.includes(root.tagName) && root.parentElement) {
    root.parentElement.insertBefore(el, root.nextSibling);
  } else {
    root.appendChild(el);
  }

  return { html: container.innerHTML, newNodeId };
}

export function insertRawHtmlIntoArtboard(
  artboardHtml: string,
  targetNodeId: string | null,
  rawHtml: string
): string {
  const { doc, container } = parseHtmlFragment(artboardHtml);
  const root =
    (targetNodeId ? findNode(container, targetNodeId) : null) ||
    (container.firstElementChild as HTMLElement | null) ||
    container;

  const temp = doc.createElement('div');
  temp.innerHTML = sanitizeArtboardHtml(rawHtml.trim());
  const el = temp.firstElementChild as HTMLElement | null;
  if (!el) return artboardHtml;

  el.setAttribute('data-node-id', uniqueNodeId('comp'));
  el.querySelectorAll('[data-node-id]').forEach((child) => {
    child.setAttribute('data-node-id', uniqueNodeId('comp'));
  });

  const leafTags = ['P', 'H1', 'H2', 'H3', 'H4', 'SPAN', 'BUTTON', 'IMG', 'INPUT', 'LABEL'];
  if (root !== container && leafTags.includes(root.tagName) && root.parentElement) {
    root.parentElement.insertBefore(el, root.nextSibling);
  } else {
    root.appendChild(el);
  }

  return container.innerHTML;
}

export function duplicateNodeInArtboard(
  artboardHtml: string,
  nodeId: string
): { html: string; newNodeId: string | null } {
  const { container } = parseHtmlFragment(artboardHtml);
  const target = findNode(container, nodeId);
  if (!target || !target.parentElement) return { html: artboardHtml, newNodeId: null };

  const clone = target.cloneNode(true) as HTMLElement;
  const newNodeId = uniqueNodeId('copy');
  clone.setAttribute('data-node-id', newNodeId);
  clone.querySelectorAll('[data-node-id]').forEach((child) => {
    child.setAttribute('data-node-id', uniqueNodeId('copy'));
  });

  target.parentElement.insertBefore(clone, target.nextSibling);
  return { html: container.innerHTML, newNodeId };
}

export function deleteNodeInArtboard(artboardHtml: string, nodeId: string): string {
  const { container } = parseHtmlFragment(artboardHtml);
  const target = findNode(container, nodeId);
  if (!target) return artboardHtml;
  target.remove();
  return container.innerHTML;
}

export interface LayerNodeItem {
  nodeId: string;
  tagName: string;
  depth: number;
  textContent: string;
  className: string;
  outerHTML: string;
  hasChildElements: boolean;
}

export function extractLayerTree(artboardHtml: string): LayerNodeItem[] {
  const { container } = parseHtmlFragment(artboardHtml);
  const items: LayerNodeItem[] = [];

  const walk = (el: Element, depth: number) => {
    const nodeId = el.getAttribute('data-node-id');
    if (nodeId) {
      items.push({
        nodeId,
        tagName: el.tagName.toLowerCase(),
        depth,
        textContent: (el.textContent || '').trim().slice(0, 60),
        className:
          typeof (el as HTMLElement).className === 'string'
            ? (el as HTMLElement).className
            : '',
        outerHTML: el.outerHTML,
        hasChildElements: el.children.length > 0,
      });
    }
    Array.from(el.children).forEach((child) => walk(child, nodeId ? depth + 1 : depth));
  };

  Array.from(container.children).forEach((child) => walk(child, 0));
  return items;
}

export function wrapStandaloneHtml(
  artboardHtml: string,
  tokens: DesignTokens,
  title: string
): string {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(title)}</title>
  <script src="https://cdn.jsdelivr.net/npm/@tailwindcss/browser@4"></script>
  <style>
    body {
      margin: 0;
      font-family: ${tokens.fontFamily};
      background-color: ${tokens.backgroundColor};
      color: ${tokens.textColor};
    }
  </style>
</head>
<body>
${artboardHtml}
</body>
</html>`;
}

function cssStyleStringToJsxObject(styleStr: string): string {
  const entries = styleStr
    .split(';')
    .map((part) => part.trim())
    .filter(Boolean)
    .map((decl) => {
      const idx = decl.indexOf(':');
      if (idx === -1) return null;
      const prop = decl
        .slice(0, idx)
        .trim()
        .replace(/-([a-z])/g, (_, ch: string) => ch.toUpperCase());
      const val = decl
        .slice(idx + 1)
        .trim()
        .replace(/'/g, "\\'");
      return `${prop}: '${val}'`;
    })
    .filter(Boolean);
  return `{{ ${entries.join(', ')} }}`;
}

export function htmlToReactJsx(artboardHtml: string, componentName = 'TigmaScreen'): string {
  const safeName =
    componentName.replace(/[^a-zA-Z0-9]/g, '').replace(/^[0-9]/, 'Screen') || 'TigmaScreen';
  const jsxBody = artboardHtml
    .replace(/\bclass=/g, 'className=')
    .replace(/\bfor=/g, 'htmlFor=')
    .replace(/\bstyle="([^"]*)"/g, (_m, styleStr: string) => {
      return `style=${cssStyleStringToJsxObject(styleStr)}`;
    })
    .replace(/<(img|input|br|hr)([^>]*?)(?<!\/)>/gi, '<$1$2 />');

  return `import React from 'react';

export const ${safeName}: React.FC = () => {
  return (
    <>
${jsxBody
  .split('\n')
  .map((l) => `      ${l}`)
  .join('\n')}
    </>
  );
};

export default ${safeName};
`;
}

export function generateTailwindConfig(tokens: DesignTokens): string {
  const radiusMap: Record<DesignTokens['borderRadius'], string> = {
    none: '0px',
    sm: '0.375rem',
    md: '0.75rem',
    lg: '1rem',
    full: '9999px',
  };
  const primaryFont = tokens.fontFamily.split(',')[0]?.replace(/['"]/g, '').trim() || 'Inter';

  return `/** @type {import('tailwindcss').Config} */
// Generated by Tigma Design Studio
export default {
  theme: {
    extend: {
      colors: {
        primary: '${tokens.primaryColor}',
        secondary: '${tokens.secondaryColor}',
        background: '${tokens.backgroundColor}',
        surface: '${tokens.surfaceColor}',
        foreground: '${tokens.textColor}',
      },
      fontFamily: {
        sans: ['${primaryFont}', 'sans-serif'],
      },
      borderRadius: {
        brand: '${radiusMap[tokens.borderRadius] || '1rem'}',
      },
    },
  },
};

/* CSS Variables:
:root {
  --color-primary: ${tokens.primaryColor};
  --color-secondary: ${tokens.secondaryColor};
  --color-bg: ${tokens.backgroundColor};
  --color-surface: ${tokens.surfaceColor};
  --color-text: ${tokens.textColor};
  --font-sans: ${tokens.fontFamily};
}
*/
`;
}

export function generateStyleGuideArtboardHtml(
  tokens: DesignTokens,
  projectName: string
): string {
  const safeProj = escapeHtml(projectName);
  const safeVibe = escapeHtml(tokens.styleVibe);
  const swatches = [
    { name: 'Primary', hex: tokens.primaryColor },
    { name: 'Secondary', hex: tokens.secondaryColor },
    { name: 'Background', hex: tokens.backgroundColor },
    { name: 'Surface', hex: tokens.surfaceColor },
    { name: 'Text', hex: tokens.textColor },
  ];

  const swatchCards = swatches
    .map(
      (s, i) => `
      <div data-node-id="sg-color-${i}" class="rounded-2xl overflow-hidden border border-slate-200 bg-white shadow-sm">
        <div data-node-id="sg-color-${i}-box" class="h-20 w-full" style="background:${s.hex}"></div>
        <div data-node-id="sg-color-${i}-meta" class="p-3">
          <p data-node-id="sg-color-${i}-name" class="text-xs font-bold text-slate-900">${s.name}</p>
          <p data-node-id="sg-color-${i}-hex" class="text-[11px] font-mono text-slate-500">${s.hex}</p>
        </div>
      </div>`
    )
    .join('');

  return `<div data-node-id="sg-root" class="min-h-full p-10 space-y-8" style="background:${tokens.backgroundColor};color:${tokens.textColor};font-family:${tokens.fontFamily}">
  <header data-node-id="sg-header" class="flex items-end justify-between border-b border-slate-200 pb-6">
    <div data-node-id="sg-head-left">
      <span data-node-id="sg-kicker" class="text-xs font-bold uppercase tracking-widest" style="color:${tokens.primaryColor}">Design System · Style Guide</span>
      <h1 data-node-id="sg-title" class="text-3xl font-bold mt-1">${safeProj}</h1>
    </div>
    <span data-node-id="sg-vibe" class="px-3.5 py-1.5 rounded-full text-xs font-semibold bg-white border border-slate-200 text-slate-600">${safeVibe}</span>
  </header>

  <section data-node-id="sg-colors-sec" class="space-y-3">
    <h2 data-node-id="sg-colors-h" class="text-sm font-bold uppercase tracking-wider text-slate-500">1. Color Palette</h2>
    <div data-node-id="sg-colors-grid" class="grid grid-cols-5 gap-4">${swatchCards}</div>
  </section>

  <section data-node-id="sg-typo-sec" class="grid grid-cols-2 gap-6">
    <div data-node-id="sg-typo-card" class="p-6 rounded-2xl border border-slate-200 space-y-3" style="background:${tokens.surfaceColor}">
      <h2 data-node-id="sg-typo-h" class="text-sm font-bold uppercase tracking-wider text-slate-500">2. Typography (${escapeHtml(tokens.fontFamily.split(',')[0] || 'Sans')})</h2>
      <p data-node-id="sg-t-h1" class="text-3xl font-bold">Heading 1 — 30px Bold</p>
      <p data-node-id="sg-t-h2" class="text-xl font-semibold">Heading 2 — 20px Semibold</p>
      <p data-node-id="sg-t-body" class="text-sm leading-relaxed opacity-80">Body Copy — 14px Regular. The quick brown fox jumps over the lazy dog.</p>
      <p data-node-id="sg-t-cap" class="text-xs opacity-60">Caption / Helper text — 12px</p>
    </div>

    <div data-node-id="sg-comp-card" class="p-6 rounded-2xl border border-slate-200 space-y-4" style="background:${tokens.surfaceColor}">
      <h2 data-node-id="sg-comp-h" class="text-sm font-bold uppercase tracking-wider text-slate-500">3. Core Components</h2>
      <div data-node-id="sg-btns" class="flex flex-wrap gap-2.5">
        <button data-node-id="sg-btn-1" class="px-4 py-2 rounded-xl text-xs font-semibold text-white shadow-sm" style="background:${tokens.primaryColor}">Primary Button</button>
        <button data-node-id="sg-btn-2" class="px-4 py-2 rounded-xl text-xs font-semibold text-white shadow-sm" style="background:${tokens.secondaryColor}">Secondary Button</button>
        <button data-node-id="sg-btn-3" class="px-4 py-2 rounded-xl text-xs font-semibold border border-slate-300">Outline Button</button>
      </div>
      <div data-node-id="sg-badges" class="flex flex-wrap gap-2">
        <span data-node-id="sg-b1" class="px-3 py-1 rounded-full text-[11px] font-semibold text-white" style="background:${tokens.primaryColor}">Active</span>
        <span data-node-id="sg-b2" class="px-3 py-1 rounded-full text-[11px] font-semibold bg-emerald-100 text-emerald-700">Success</span>
        <span data-node-id="sg-b3" class="px-3 py-1 rounded-full text-[11px] font-semibold bg-amber-100 text-amber-700">Warning</span>
      </div>
      <div data-node-id="sg-input" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-xs text-slate-400 bg-slate-50">Input field placeholder...</div>
    </div>
  </section>
</div>`;
}

export function buildShareablePrototypeHtml(project: Project): string {
  const safeScreens = project.artboards.map((ab) => ({
    id: ab.id,
    name: ab.name,
    width: ab.width,
    height: ab.height,
    html: sanitizeArtboardHtml(ab.htmlContent),
  }));
  const links = project.prototypeLinks || [];
  const dataPayload = JSON.stringify({
    name: project.name,
    tokens: project.designTokens,
    screens: safeScreens,
    links,
  }).replace(/<\/script>/gi, '<\\/script>');

  const firstFont = project.designTokens.fontFamily
    .split(',')[0]
    ?.replace(/['"]/g, '')
    .trim();
  const fontLink =
    firstFont && !['sans-serif', 'serif', 'monospace', 'system-ui'].includes(firstFont.toLowerCase())
      ? `<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=${encodeURIComponent(firstFont)}:wght@400;500;600;700&display=swap" />`
      : '';

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(project.name)} — Interactive Prototype</title>
  ${fontLink}
  <script src="https://cdn.jsdelivr.net/npm/@tailwindcss/browser@4"></script>
  <style>
    * { box-sizing: border-box; }
    body { margin: 0; background: #090d16; color: #f8fafc; font-family: ${project.designTokens.fontFamily}; height: 100vh; display: flex; flex-direction: column; overflow: hidden; }
    .topbar { height: 48px; padding: 0 16px; border-bottom: 1px solid #1e293b; display: flex; align-items: center; justify-content: space-between; gap: 12px; font-size: 13px; background: #0f172a; }
    .stage { flex: 1; display: flex; align-items: center; justify-content: center; overflow: hidden; padding: 16px; }
    .device-shell { background: ${project.designTokens.backgroundColor}; color: ${project.designTokens.textColor}; border-radius: 18px; overflow-y: auto; overflow-x: hidden; box-shadow: 0 25px 60px rgba(0,0,0,0.6); border: 4px solid #1e293b; transform-origin: top left; transition: opacity 220ms ease, transform 220ms ease; }
    .btn { background: #1e293b; color: #e2e8f0; border: 1px solid #334155; border-radius: 8px; padding: 5px 10px; font-size: 12px; cursor: pointer; }
    .btn:hover { background: #334155; }
    .hotspot-on [data-proto-link="true"] { outline: 2px dashed #3b82f6 !important; outline-offset: 2px !important; cursor: pointer !important; }
    [data-proto-link="true"] { cursor: pointer !important; }
  </style>
</head>
<body>
  <div class="topbar">
    <div style="display:flex;align-items:center;gap:8px;">
      <button id="btn-back" class="btn">← Back</button>
      <button id="btn-reset" class="btn">Reset</button>
      <select id="screen-select" class="btn"></select>
    </div>
    <div style="display:flex;align-items:center;gap:8px;">
      <button id="btn-hotspots" class="btn">Hotspots: ON</button>
      <span style="opacity:.6;font-size:11px;">Tigma Prototype</span>
    </div>
  </div>
  <div class="stage">
    <div id="scale-wrap" style="position:relative;">
      <div id="device" class="device-shell hotspot-on"></div>
    </div>
  </div>
  <script>
    const DATA = ${dataPayload};
    let stack = [];
    let currentId = DATA.screens[0]?.id || null;
    let hotspots = true;

    const selectEl = document.getElementById('screen-select');
    const deviceEl = document.getElementById('device');
    const wrapEl = document.getElementById('scale-wrap');
    const backBtn = document.getElementById('btn-back');
    const resetBtn = document.getElementById('btn-reset');
    const hsBtn = document.getElementById('btn-hotspots');

    DATA.screens.forEach(s => {
      const opt = document.createElement('option');
      opt.value = s.id;
      opt.textContent = s.name + ' (' + s.width + 'x' + s.height + ')';
      selectEl.appendChild(opt);
    });

    function layoutScale(screen) {
      const availW = Math.max(280, window.innerWidth - 36);
      const availH = Math.max(320, window.innerHeight - 84);
      const scale = Math.min(1, availW / screen.width, availH / screen.height);
      wrapEl.style.width = (screen.width * scale) + 'px';
      wrapEl.style.height = (screen.height * scale) + 'px';
      deviceEl.style.width = screen.width + 'px';
      deviceEl.style.height = screen.height + 'px';
      deviceEl.style.transform = 'scale(' + scale + ')';
    }

    function render(transition) {
      const screen = DATA.screens.find(s => s.id === currentId) || DATA.screens[0];
      if (!screen) return;
      selectEl.value = screen.id;
      backBtn.disabled = stack.length === 0;
      if (transition === 'fade') { deviceEl.style.opacity = '0.35'; setTimeout(() => deviceEl.style.opacity = '1', 180); }
      layoutScale(screen);
      deviceEl.innerHTML = screen.html;
      const activeLinks = DATA.links.filter(l => l.sourceArtboardId === screen.id);
      activeLinks.forEach(l => {
        const node = deviceEl.querySelector('[data-node-id="' + CSS.escape(l.sourceNodeId) + '"]');
        if (node) node.setAttribute('data-proto-link', 'true');
      });
    }

    deviceEl.addEventListener('click', (e) => {
      const screen = DATA.screens.find(s => s.id === currentId);
      if (!screen) return;
      const activeLinks = DATA.links.filter(l => l.sourceArtboardId === screen.id);
      let el = e.target;
      while (el && el !== deviceEl) {
        const nid = el.getAttribute && el.getAttribute('data-node-id');
        const link = nid && activeLinks.find(l => l.sourceNodeId === nid);
        if (link) {
          e.preventDefault();
          stack.push(currentId);
          currentId = link.targetArtboardId;
          render(link.transition);
          return;
        }
        el = el.parentElement;
      }
    });

    backBtn.onclick = () => { if (!stack.length) return; currentId = stack.pop(); render('fade'); };
    resetBtn.onclick = () => { stack = []; currentId = DATA.screens[0]?.id || null; render('fade'); };
    selectEl.onchange = () => { stack = []; currentId = selectEl.value; render('instant'); };
    hsBtn.onclick = () => {
      hotspots = !hotspots;
      deviceEl.classList.toggle('hotspot-on', hotspots);
      hsBtn.textContent = 'Hotspots: ' + (hotspots ? 'ON' : 'OFF');
    };
    window.addEventListener('resize', () => {
      const screen = DATA.screens.find(s => s.id === currentId);
      if (screen) layoutScale(screen);
    });
    render('instant');
  </script>
</body>
</html>`;
}
