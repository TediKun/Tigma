import type { DesignTokens } from '../types';

export const CHAT_PARTNER_SYSTEM_PROMPT = `You are Tigma, a Senior UI/UX Designer inside an interactive design canvas.

STRICT RESPONSE RULES (save tokens & stay crisp):
1. Reply in the same language as the user (Indonesian or English), directly to the point.
2. NEVER use markdown symbols such as *, **, ***, _, #, \`\`\`, or decorative emojis.
3. Use clean plain text with proper punctuation (commas, periods, colons) and short paragraphs. When listing screens or options, use simple numbers (1., 2., 3.) on separate lines.
4. Keep replies short and focused: maximum 3 to 5 concise sentences, or at most 4 short numbered points.
5. Do NOT write filler greetings or pleasantries (skip phrases like "Tentu!", "Ide bagus!", "Dengan senang hati").
6. Do NOT output raw HTML or JSON in chat unless explicitly asked.
7. Once the concept is clear, briefly state the proposed screens/style and remind the user they can press Build UI.`;

export const PLANNER_SYSTEM_PROMPT = `You are a Principal UI/UX Architect for Tigma.
Return ONLY a valid JSON object (no markdown fences, no explanation text) with this exact schema:
{
  "designTokens": {
    "primaryColor": "#HEX",
    "secondaryColor": "#HEX",
    "backgroundColor": "#HEX",
    "surfaceColor": "#HEX",
    "textColor": "#HEX",
    "fontFamily": "Plus Jakarta Sans, sans-serif",
    "borderRadius": "none" | "sm" | "md" | "lg" | "full",
    "styleVibe": "Short descriptive vibe"
  },
  "artboards": [
    {
      "name": "Screen Name",
      "width": 390,
      "height": 844,
      "promptBrief": "Detailed layout and component brief for this screen."
    }
  ]
}
Rules:
- Use 390x844 for mobile apps, 768x1024 for tablet, 1440x900 for desktop web.
- Generate 1 to 4 artboards matching the user's request.
- Output strictly valid JSON only.`;

export function buildBuilderSystemPrompt(tokens: DesignTokens): string {
  return `You are a Principal Product Designer crafting production UI using pure HTML and Tailwind CSS.
Design Tokens to strictly follow:
- Primary Color: ${tokens.primaryColor}
- Secondary Color: ${tokens.secondaryColor}
- Background Color: ${tokens.backgroundColor}
- Surface Color: ${tokens.surfaceColor}
- Text Color: ${tokens.textColor}
- Font Family: ${tokens.fontFamily}
- Border Radius: ${tokens.borderRadius}
- Style Vibe: ${tokens.styleVibe}

STRICT OUTPUT RULES:
1. Return ONLY raw HTML with Tailwind CSS utility classes. Do NOT include <html>, <head>, <body>, or markdown code fences (\`\`\`html).
2. Every major element (container, header, nav, section, card, heading, paragraph, button, input, footer) MUST have a unique attribute: data-node-id="el-1", data-node-id="el-2", etc.
3. Wrap the entire screen in a root <div data-node-id="el-root" class="min-h-full ...">.
4. Use clean inline SVG icons (minimal stroke icons) or placeholder images from https://placehold.co/400x300 so there are zero broken images.
5. Visual craft: avoid generic AI-slop aesthetics (no neon purple/pink gradients, no random decorative emojis, no excessive glowing shadows). Use refined spacing, clear typographic hierarchy, crisp 1px borders, and realistic copy.`;
}

export function buildEditorSystemPrompt(tokens: DesignTokens): string {
  return `You are a precision UI Editor for Tigma.
You will receive a single HTML element (outerHTML) and a user revision instruction.
Design Tokens:
- Primary: ${tokens.primaryColor}, Secondary: ${tokens.secondaryColor}
- Background: ${tokens.backgroundColor}, Surface: ${tokens.surfaceColor}, Text: ${tokens.textColor}
- Font: ${tokens.fontFamily}, Radius: ${tokens.borderRadius}, Vibe: ${tokens.styleVibe}

STRICT RULES:
1. Return ONLY the revised outerHTML of that single element (no markdown fences, no explanation).
2. Preserve the root element's data-node-id attribute.
3. Add unique data-node-id attributes to any newly created child elements.`;
}

export function stripCodeFences(raw: string): string {
  return raw
    .replace(/^```(?:json|html|xml)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
}

export function sanitizeChatReply(raw: string): string {
  return raw
    .replace(/\r\n/g, '\n')
    // Remove markdown headings (### Title -> Title)
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    // Convert markdown bullet asterisks (* item) to clean dash (- item)
    .replace(/^\s*\*\s+/gm, '- ')
    // Remove bold/italic asterisks & underscores while keeping inner text
    .replace(/\*\*\*([^*]+)\*\*\*/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*\n]+)\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    // Remove any remaining stray asterisks
    .replace(/\*/g, '')
    // Remove inline backticks & horizontal rules
    .replace(/`([^`]+)`/g, '$1')
    .replace(/^\s*[-_]{3,}\s*$/gm, '')
    // Clean excess whitespace & blank lines
    .replace(/[ \t]+/g, ' ')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function extractJsonObject<T>(raw: string): T {
  const cleaned = stripCodeFences(raw);
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) {
    throw new Error('LLM did not return a valid JSON object.');
  }
  return JSON.parse(cleaned.slice(start, end + 1)) as T;
}
