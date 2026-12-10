# Tigma — AI-First UI/UX Design Canvas

**Tigma** adalah aplikasi web desain UI/UX *local-first* yang menggabungkan kenyamanan **Figma Lite** dengan **Multi-Agent Live Canvas** ala `pen.dev` menggunakan pendekatan **HTML + Tailwind CSS di atas Infinite Canvas**.

Seluruh proyek, komponen, checkpoint, dan API Key (BYOK) disimpan **100% lokal di IndexedDB browser** (Dexie.js), dilengkapi local Express proxy server anti-CORS untuk komunikasi ke **Google Gemini**, **OpenRouter**, dan **OpenAI-compatible** API.

---

## Fitur Utama

### 1. Infinite Canvas & Direct Editing (All Device)
* **Pan & Zoom (`10%–300%`):** Scroll/Ctrl+Scroll zoom, `Space + Drag`, klik tengah/kanan, serta dukungan sentuh HP/tablet (*2-finger pinch-to-zoom* & *pan*).
* **Sandboxed `<iframe>` Artboard:** Render HTML + Tailwind CSS dinamis secara terisolasi tanpa merusak UI Tigma, update in-place tanpa flicker, dan Google Fonts dinamis.
* **Direct Editing:** Double-click teks untuk inline edit, *drag-to-move* elemen mode **Free (Absolute)**, **Smart Alignment Snap Guides**, dan *corner resize handle* pada Artboard.
* **Toolbar Figma (`V, H, C, F, R, T, I, A`):** Select, Hand, Comment Pin, Add Frame (Mobile/Tablet/Desktop), Box, Text, Image Placeholder, AI Revise, Undo/Redo (50 langkah), Mini-Map, dan 60 FPS Performance Mode.

### 2. AI Squad (BYOK) & Multi-Agent Live Canvas
* **AI Squad Manager:** Tambah, edit, hapus, aktifkan/nonaktifkan multi API Key (Gemini, OpenRouter, Groq/Ollama/OpenAI-compatible) dengan nama kustom, warna kursor, role, vision flag, prioritas, dan tombol **Test Connection**.
* **Demo / Mock Squad Mode:** Uji seluruh alur Plan Card, parallel build, live cursors, dan simulasi *Auto-Fallback 429* tanpa menghabiskan kuota API Key asli.
* **Workflow AI:** Prompt + upload 1–3 gambar referensi → **Plan Card** interaktif → **Parallel Build (`Promise.all`)** dengan **Live Cursors** (`getBoundingClientRect`) + **Live Squad Follow Bar** + **Auto-Fallback `429`/`503`/`504`**.
* **AI Power Tools:** Contextual Node Revision (`A`), 1-Click Screenshot-to-UI Cloner, Responsive Clone (`Mobile ↔ Desktop`), Generate State Variants (`Dark`, `Skeleton`, `Empty`, `Error`), AI Audit & Auto-Fix, serta Canvas Comments dengan **Resolve with AI**.

### 3. Prototype Flow, Design System & Export
* **Prototype Flow & Play Mode:** Hubungkan elemen (`data-node-id`) antar Artboard dengan panah SVG, uji alur interaktif di fullscreen player (*Fade/Slide/Instant* + Hotspots).
* **Design System Tools:** Design Tokens Live Editor, Auto Style Guide Artboard Generator, Layers Tree, Reusable Component Library, Live HTML/Tailwind Code Editor, Command Palette (`Ctrl+K`), dan Project Checkpoints.
* **Export & Backup:** Export **PNG (1x/2x/3x)**, **SVG**, **HTML**, **React JSX**, **`tailwind.config.js`**, **Offline Interactive Prototype (`.html`)**, serta backup/restore proyek **`.tigma.json`** (tanpa API Key).

---

## Struktur Proyek

```text
Tigma/
├── doc/
│   └── Tigma - Product Requirements Document (PRD).md
└── tigma/
    ├── server/
    │   └── proxy.ts             # Express local proxy anti-CORS + SSE streaming + static server
    ├── scripts/                 # Helper kompatibilitas Android/Linux untuk esbuild & Rollup
    ├── src/
    │   ├── components/
    │   │   ├── ai/              # CommandPanel, PlanCard, AgentSquadModal, ContextualPrompt
    │   │   ├── canvas/          # InfiniteCanvas, ArtboardFrame, LiveCursorLayer, PrototypeFlowLayer, CommentPinLayer, QuickActionPill, CanvasMiniMap
    │   │   ├── code/            # CodeEditorModal (Live HTML/Tailwind Editor)
    │   │   ├── export/          # ExportModal (PNG, SVG, HTML, JSX, tailwind.config.js, Offline Prototype, .tigma.json)
    │   │   ├── inspector/       # VisualInspector (Manual Polish, Tokens, Layers, Audit, Variants, Checkpoints)
    │   │   └── prototype/       # PrototypePlayerModal
    │   ├── i18n/                # Bahasa Indonesia & English
    │   ├── services/            # db.ts (Dexie), domEditor.ts, llmClient.ts, orchestrator.ts, prompts.ts
    │   ├── store/               # useCanvasStore.ts, useAgentStore.ts
    │   └── types/               # Data Models TypeScript
    └── package.json
```

---

## Cara Menjalankan

```bash
cd tigma
npm install

# Mode Development (Express Proxy :3001 + Vite :5173):
npm run dev

# Mode Production (Build + 1 Server Express di http://127.0.0.1:3001):
npm run build
npm start
```

> **Catatan Android / Termux (`/storage/emulated/0`):** Jika menjalankan `npm install` di shared storage Android yang tidak mendukung symlink, gunakan `npm install --no-bin-links --ignore-scripts`.
