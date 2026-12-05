// A keepsake drawn on cream paper.
import type { JournalEntry } from '../save/save';
import { THEMES } from '../world/themes';
import { formatDate } from './dom';

const W = 1500;
const H = 1040;
const INK = '#4c3a55';
const SOFT = '#8b7590';
const SERIF = 'Fraunces, Georgia, serif';
const SANS = 'Nunito, system-ui, sans-serif';

const load = (src: string) =>
  new Promise<HTMLImageElement | null>((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });

function rounded(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

function paper(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, fill: string, tilt: number, shadow = 0.22) {
  ctx.save();
  ctx.translate(x + w / 2, y + h / 2);
  ctx.rotate(tilt);
  ctx.shadowColor = `rgba(52, 34, 78, ${shadow})`;
  ctx.shadowBlur = 36;
  ctx.shadowOffsetY = 14;
  ctx.fillStyle = fill;
  rounded(ctx, -w / 2, -h / 2, w, h, 14);
  ctx.fill();
  ctx.restore();
}

function grain(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  let s = 11;
  const rnd = () => ((s = (s * 48271) % 2147483647) / 2147483647);
  for (let i = 0; i < 5200; i++) {
    ctx.fillStyle = rnd() < 0.5 ? 'rgba(150, 110, 80, 0.07)' : 'rgba(255, 255, 255, 0.35)';
    ctx.fillRect(x + rnd() * w, y + rnd() * h, 1 + rnd() * 2, 1 + rnd() * 2);
  }
}

/** A sprig of tiny trefoils, drawn leaf by leaf. */
function sprig(ctx: CanvasRenderingContext2D, x: number, y: number, angle: number, size: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.strokeStyle = '#8a9a52';
  ctx.lineWidth = size * 0.045;
  ctx.lineCap = 'round';
  const heads: [number, number, number][] = [[0, -size * 1.5, 1], [-size * 0.55, -size * 0.9, 0.72], [size * 0.5, -size * 0.7, 0.62]];
  for (const [hx, hy, s] of heads) {
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(hx * 0.15, hy * 0.6, hx, hy);
    ctx.stroke();
    ctx.save();
    ctx.translate(hx, hy);
    for (let i = 0; i < 3; i++) {
      ctx.save();
      ctx.rotate((i * Math.PI * 2) / 3 + hx * 0.01);
      const r = size * 0.36 * s;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.bezierCurveTo(-r * 0.9, -r * 0.35, -r * 0.8, -r * 1.35, 0, -r * 0.95);
      ctx.bezierCurveTo(r * 0.8, -r * 1.35, r * 0.9, -r * 0.35, 0, 0);
      ctx.fillStyle = i === 0 ? '#9db35c' : i === 1 ? '#88a252' : '#7a9650';
      ctx.fill();
      ctx.strokeStyle = 'rgba(240, 244, 200, 0.7)';
      ctx.lineWidth = size * 0.018;
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.12);
      ctx.lineTo(0, -r * 0.75);
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  }
  ctx.restore();
}

function wrap(ctx: CanvasRenderingContext2D, text: string, width: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(' ')) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width > width && line) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

export const foundMessage = (kind: JournalEntry['kind']) =>
  kind === 'daily' ? 'You found today’s little piece of luck.' : 'You found a little piece of luck.';

export async function drawPostcard(entry: JournalEntry): Promise<HTMLCanvasElement> {
  try {
    await Promise.all([
      document.fonts.load(`italic 600 60px Fraunces`),
      document.fonts.load(`600 30px Nunito`),
      document.fonts.load(`40px "Patrick Hand"`),
    ]);
  } catch {
    /* fall back to system fonts */
  }
  const [photo, specimen, stamp] = await Promise.all([
    entry.photo ? load(entry.photo) : Promise.resolve(null),
    load(entry.image),
    entry.stamp ? load(entry.stamp) : Promise.resolve(null),
  ]);
  const theme = THEMES.find((t) => t.id === entry.theme) ?? THEMES[0];
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;

  // The sky it came from, behind a little stack of papers.
  const back = ctx.createLinearGradient(0, 0, W * 0.35, H);
  back.addColorStop(0, theme.sky.mid);
  back.addColorStop(1, theme.sky.horizon);
  ctx.fillStyle = back;
  ctx.fillRect(0, 0, W, H);
  paper(ctx, 74, 78, W - 148, H - 150, '#e7d3c4', -0.021);
  paper(ctx, 68, 66, W - 136, H - 140, '#efe3cd', 0.016);
  paper(ctx, 60, 60, W - 120, H - 124, '#fbf3e1', -0.002, 0.14);
  grain(ctx, 64, 64, W - 128, H - 132);

  // The photograph.
  ctx.save();
  ctx.translate(430, 505);
  ctx.rotate(-0.045);
  ctx.shadowColor = 'rgba(70, 45, 80, 0.28)';
  ctx.shadowBlur = 28;
  ctx.shadowOffsetY = 10;
  ctx.fillStyle = '#fffdf7';
  rounded(ctx, -300, -360, 600, 720, 6);
  ctx.fill();
  ctx.shadowColor = 'transparent';
  const g = ctx.createLinearGradient(0, -330, 0, 240);
  g.addColorStop(0, theme.sky.mid);
  g.addColorStop(1, theme.sky.horizon);
  ctx.fillStyle = g;
  ctx.fillRect(-270, -330, 540, 580);
  if (photo) {
    const side = Math.min(photo.width, photo.height);
    const sh = side, sw = side * (540 / 580);
    ctx.drawImage(photo, (photo.width - sw) / 2, (photo.height - sh) / 2, sw, sh, -270, -330, 540, 580);
  } else if (specimen) ctx.drawImage(specimen, -250, -290, 500, 500);
  ctx.fillStyle = INK;
  ctx.textAlign = 'center';
  ctx.font = `46px "Patrick Hand", cursive`;
  ctx.fillText(entry.planet, 0, 318);
  // tape
  ctx.fillStyle = 'rgba(255, 226, 170, 0.72)';
  ctx.rotate(0.04);
  ctx.fillRect(-95, -388, 190, 54);
  ctx.restore();

  // Stamp with perforations.
  ctx.save();
  ctx.translate(1256, 210);
  ctx.rotate(0.045);
  ctx.shadowColor = 'rgba(70, 45, 80, 0.2)';
  ctx.shadowBlur = 14;
  ctx.shadowOffsetY = 5;
  ctx.fillStyle = '#fffdf7';
  ctx.fillRect(-95, -112, 190, 224);
  ctx.shadowColor = 'transparent';
  ctx.fillStyle = '#fbf3e1';
  for (let x = -95; x <= 95; x += 19) for (const y of [-112, 112]) { ctx.beginPath(); ctx.arc(x, y, 6, 0, 7); ctx.fill(); }
  for (let y = -112; y <= 112; y += 18.6) for (const x of [-95, 95]) { ctx.beginPath(); ctx.arc(x, y, 6, 0, 7); ctx.fill(); }
  ctx.fillStyle = theme.sky.mid;
  ctx.fillRect(-78, -95, 156, 190);
  if (stamp) ctx.drawImage(stamp, 0, 0, stamp.width, stamp.height, -78, -78, 156, 156);
  else if (specimen) ctx.drawImage(specimen, -70, -70, 140, 140);
  ctx.restore();

  // Postmark.
  ctx.save();
  ctx.translate(1135, 258);
  ctx.rotate(-0.22);
  ctx.strokeStyle = 'rgba(112, 84, 130, 0.6)';
  ctx.fillStyle = 'rgba(112, 84, 130, 0.8)';
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(0, 0, 76, 0, 7); ctx.stroke();
  ctx.beginPath(); ctx.arc(0, 0, 62, 0, 7); ctx.stroke();
  ctx.textAlign = 'center';
  ctx.font = `700 19px ${SANS}`;
  const date = new Date(entry.foundAt);
  ctx.fillText(date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }).toUpperCase(), 0, 2);
  ctx.fillText(String(date.getFullYear()), 0, 28);
  ctx.font = `700 14px ${SANS}`;
  ctx.fillText('ONE LUCKY', 0, -28);
  for (let i = 0; i < 4; i++) {
    ctx.beginPath();
    for (let x = 80; x <= 220; x += 4) ctx.lineTo(x, -34 + i * 22 + Math.sin(x * 0.11) * 5);
    ctx.stroke();
  }
  ctx.restore();

  // Words.
  ctx.textAlign = 'left';
  ctx.fillStyle = INK;
  ctx.font = `italic 600 62px ${SERIF}`;
  let y = 458;
  for (const line of wrap(ctx, foundMessage(entry.kind), 540)) {
    ctx.fillText(line, 812, y);
    y += 76;
  }
  ctx.strokeStyle = 'rgba(139, 117, 144, 0.4)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(814, y - 22);
  ctx.lineTo(1000, y - 22);
  ctx.stroke();
  ctx.fillStyle = INK;
  ctx.font = `700 31px ${SANS}`;
  y += 34;
  ctx.fillText(entry.kind === 'daily' ? 'Daily Planet' : entry.kind === 'random' ? 'Wandering Planet' : 'Seeded Planet', 814, y);
  ctx.font = `400 29px ${SANS}`;
  ctx.fillStyle = SOFT;
  ctx.fillText(formatDate(entry.date ?? entry.foundAt), 814, y + 44);
  ctx.fillText(`Seed: ${entry.seed}`, 814, y + 88);
  ctx.fillText(theme.name, 814, y + 132);

  if (specimen) {
    ctx.save();
    ctx.translate(1262, 800);
    ctx.rotate(0.2);
    ctx.shadowColor = 'rgba(70, 60, 40, 0.28)';
    ctx.shadowBlur = 10;
    ctx.shadowOffsetY = 5;
    ctx.drawImage(specimen, -135, -135, 270, 270);
    ctx.restore();
  }

  sprig(ctx, 128, 950, 0.5, 74);
  sprig(ctx, 168, 962, 1.15, 52);
  sprig(ctx, 1400, 960, -0.75, 56);
  sprig(ctx, 755, 128, 1.9, 40);

  ctx.fillStyle = SOFT;
  ctx.textAlign = 'center';
  ctx.font = `italic 600 28px ${SERIF}`;
  ctx.fillText('One Lucky Planet', 1020, 940);
  return canvas;
}
