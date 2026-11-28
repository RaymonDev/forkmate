import type { Color, PieceKind } from '../engine/types';

// Crisp minimalist vector chess piece sprites (cburnett/Lichess-inspired clean silhouettes)
// plus distinct icons for Unicorn, Dragon, Princess, and Brawn.
function buildPieceSvg(kind: PieceKind, color: Color): string {
  const fill = color === 'White' ? '#ffffff' : '#1b1a18';
  const stroke = color === 'White' ? '#1a1917' : '#e6e1d6';
  const detail = color === 'White' ? '#1a1917' : '#d6cfc2';
  const accent = color === 'White' ? '#e7e2d8' : '#2f2d29';

  let body = '';
  switch (kind) {
    case 'King':
      body = `
        <path d="M22.5 11.6V6M20 8h5" fill="none" stroke="${stroke}" stroke-width="2" stroke-linecap="round"/>
        <path d="M22.5 25s4.5-7.5 3-10.5c0 0-1-2.5-3-2.5s-3 2.5-3 2.5c-1.5 3 3 10.5 3 10.5" fill="${fill}" stroke="${stroke}" stroke-width="1.6" stroke-linejoin="round"/>
        <path d="M11.5 37c5.5 3.5 15.5 3.5 21 0v-7s9-4.5 6-10.5c-4-6.5-13.5-3.5-16 4V27v-3.5c-3.5-7.5-13-10.5-16-4-3 6 5 10 5 10V37z" fill="${fill}" stroke="${stroke}" stroke-width="1.6" stroke-linejoin="round"/>
        <path d="M11.5 30c5.5-3 15.5-3 21 0M11.5 33.5c5.5-3 15.5-3 21 0M11.5 37c5.5-3 15.5-3 21 0" fill="none" stroke="${detail}" stroke-width="1.3"/>
      `;
      break;
    case 'Queen':
      body = `
        <g fill="${fill}" stroke="${stroke}" stroke-width="1.6" stroke-linejoin="round">
          <circle cx="6" cy="12" r="2.5"/>
          <circle cx="14" cy="9" r="2.5"/>
          <circle cx="22.5" cy="8" r="2.5"/>
          <circle cx="31" cy="9" r="2.5"/>
          <circle cx="39" cy="12" r="2.5"/>
          <path d="M9 26c8.5-1.5 21-1.5 27 0l2.5-12.5L31 25l-.3-14.1-5.2 13.6-3-14.5-3 14.5-5.2-13.6L14 25 6.5 13.5 9 26z"/>
          <path d="M9 26c0 2 1.5 2 2.5 4 1 1.5 1 1 .5 3.5-1.5 1-1.5 2.5-1.5 2.5-1.5 1.5.5 2.5.5 2.5 6.5 1 16.5 1 23 0 0 0 1.5-1 0-2.5 0 0 .5-1.5-1-2.5-.5-2.5-.5-2 .5-3.5 1-2 2.5-2 2.5-4-8.5-1.5-18.5-1.5-27 0z"/>
        </g>
        <path d="M11.5 30c3.5-1 18.5-1 22 0M12 33.5c6-1 15-1 21 0" fill="none" stroke="${detail}" stroke-width="1.3"/>
      `;
      break;
    case 'Rook':
      body = `
        <g fill="${fill}" stroke="${stroke}" stroke-width="1.6" stroke-linejoin="round">
          <path d="M9 39h27v-3H9v3zM12 36v-4h21v4H12zM11 14V9h4v2h5V9h5v2h5V9h4v5"/>
          <path d="M34 14l-3 3H14l-3-3"/>
          <path d="M31 17v12.5H14V17"/>
          <path d="M31 29.5l1.5 2.5h-20l1.5-2.5"/>
        </g>
        <path d="M11 14h23" fill="none" stroke="${detail}" stroke-width="1.3"/>
      `;
      break;
    case 'Bishop':
      body = `
        <g fill="${fill}" stroke="${stroke}" stroke-width="1.6" stroke-linejoin="round">
          <path d="M9 36c3.39-.97 10.11.43 13.5-2 3.39 2.43 10.11 1.03 13.5 2 0 0 1.65.54 3 2-.68.97-1.65.99-3 .5-3.39-.97-10.11.46-13.5-1-3.39 1.46-10.11.03-13.5 1-1.35.49-2.32.47-3-.5 1.35-1.46 3-2 3-2z"/>
          <path d="M15 32c2.5 2.5 12.5 2.5 15 0 .5-1.5 0-2 0-2 0-2.5-2.5-4-2.5-4 5.5-1.5 6-11.5-5-15.5-11 4-10.5 14-5 15.5 0 0-2.5 1.5-2.5 4 0 0-.5.5 0 2z"/>
          <circle cx="22.5" cy="8" r="2.5"/>
        </g>
        <path d="M17.5 26h10M15 30h15M22.5 15.5v5M20 18h5" fill="none" stroke="${detail}" stroke-width="1.4" stroke-linecap="round"/>
      `;
      break;
    case 'Knight':
      body = `
        <g fill="${fill}" stroke="${stroke}" stroke-width="1.6" stroke-linejoin="round">
          <path d="M22 10c10.5 1 16.5 8 16 29H15c0-9 10-6.5 8-21"/>
          <path d="M24 18c.38 2.91-5.55 7.37-8 9-3 2-2.82 4.34-5 4-1.04-.94 1.41-3.04 0-3-1 0 .19 1.23-1 2-1 0-4 1-4-4 0-2 6-12 6-12s1.89-1.9 2-3.5c-.73-.99-.5-2-.5-3 1-1 3 2.5 3 2.5h2s.78-1.99 2.5-3c1 0 1 3 1 3"/>
        </g>
        <circle cx="15" cy="15.5" r="1.2" fill="${detail}"/>
      `;
      break;
    case 'Pawn':
      body = `
        <path d="M22.5 9c-2.21 0-4 1.79-4 4 0 .89.29 1.71.78 2.38C17.33 16.5 16 18.59 16 21c0 2.03.94 3.84 2.41 5.03-3 1.06-7.41 5.55-7.41 13.47h23c0-7.92-4.41-12.41-7.41-13.47 1.47-1.19 2.41-3 2.41-5.03 0-2.41-1.33-4.5-3.28-5.62.49-.67.78-1.49.78-2.38 0-2.21-1.79-4-4-4z" fill="${fill}" stroke="${stroke}" stroke-width="1.7" stroke-linecap="round"/>
      `;
      break;
    case 'Unicorn':
      body = `
        <path d="M10 8l7 7" stroke="#a855f7" stroke-width="2.6" stroke-linecap="round"/>
        <g fill="${fill}" stroke="${stroke}" stroke-width="1.6" stroke-linejoin="round">
          <path d="M22 11c10 1 16 8 15.5 28H15c0-9 9.5-6.5 7.5-20.5"/>
          <path d="M24 18.5c.3 2.8-5.5 7-8 8.8-2.8 1.9-2.8 4-5 3.7-1-.9 1.3-2.9 0-2.9-1 0 .2 1.2-1 2-1 0-4 1-4-4 0-2 6-11.5 6-11.5s2-2 2-3.5l3 2.5h2.5l2-2.5 1.5 2.5"/>
        </g>
        <circle cx="15.5" cy="16" r="1.2" fill="#a855f7"/>
      `;
      break;
    case 'Dragon':
      body = `
        <g fill="${fill}" stroke="${stroke}" stroke-width="1.6" stroke-linejoin="round">
          <path d="M10 38h25l-2-6c3-4 5-10 4-16l-6 4-3-8-5.5 6L17 12l-3 8-6-4c-1 6 1 12 4 16l-2 6z"/>
          <path d="M16 32h13" stroke="${accent}" stroke-width="1.5"/>
        </g>
        <circle cx="18" cy="23" r="1.5" fill="#ef4444"/>
        <circle cx="27" cy="23" r="1.5" fill="#ef4444"/>
      `;
      break;
    case 'Princess':
      body = `
        <g fill="${fill}" stroke="${stroke}" stroke-width="1.6" stroke-linejoin="round">
          <path d="M10 38h25v-3.5H10V38z"/>
          <path d="M13 34.5L15 19l-5-7 7.5 4.5L22.5 9l5 7.5L35 12l-5 7 2 15.5H13z"/>
          <circle cx="22.5" cy="7.5" r="2.2" fill="#d4a359"/>
        </g>
        <path d="M15 28h15" fill="none" stroke="${detail}" stroke-width="1.4"/>
      `;
      break;
    case 'Brawn':
      body = `
        <g fill="${fill}" stroke="${stroke}" stroke-width="1.6" stroke-linejoin="round">
          <path d="M11 39h23l-2-10-4-4 2-7-7.5-6L15 18l2 7-4 4-2 10z"/>
          <path d="M16 25h13" stroke="${detail}" stroke-width="1.4"/>
        </g>
      `;
      break;
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 45 45" width="90" height="90">${body}</svg>`;
}

const spriteCache = new Map<string, HTMLImageElement>();

export function getPieceSprite(kind: PieceKind, color: Color): HTMLImageElement {
  const key = `${color}_${kind}`;
  const existing = spriteCache.get(key);
  if (existing) return existing;

  const img = new Image();
  const svg = buildPieceSvg(kind, color);
  img.src = `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
  spriteCache.set(key, img);
  return img;
}

export function preloadAllSprites(onReady: () => void): void {
  const kinds: PieceKind[] = [
    'King',
    'Queen',
    'Rook',
    'Bishop',
    'Knight',
    'Pawn',
    'Unicorn',
    'Dragon',
    'Princess',
    'Brawn',
  ];
  const colors: Color[] = ['White', 'Black'];
  let remaining = kinds.length * colors.length;
  for (const c of colors) {
    for (const k of kinds) {
      const img = getPieceSprite(k, c);
      if (img.complete) {
        remaining--;
      } else {
        img.onload = () => {
          remaining--;
          if (remaining <= 0) onReady();
        };
      }
    }
  }
  if (remaining <= 0) onReady();
}
