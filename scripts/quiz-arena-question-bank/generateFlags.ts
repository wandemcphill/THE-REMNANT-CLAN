import fs from 'node:fs';
import path from 'node:path';
import type { CountryRegistryRecord } from '../../src/trc-quiz-arena/data/countrySubtopics';
import { COUNTRIES_195 } from './data/countries195';

function renderStar(cx: number, cy: number, r: number, fill: string): string {
  const pts: string[] = [];
  for (let i = 0; i < 10; i++) {
    const angle = (Math.PI / 5) * i - Math.PI / 2;
    const rad = i % 2 === 0 ? r : r * 0.42;
    pts.push(`${(cx + rad * Math.cos(angle)).toFixed(1)},${(cy + rad * Math.sin(angle)).toFixed(1)}`);
  }
  return `<polygon points="${pts.join(' ')}" fill="${fill}" />`;
}

function renderFlagBody(c: CountryRegistryRecord): string {
  const [c0 = '#002395', c1 = '#FFFFFF', c2 = '#CE1126', c3 = '#FCD116'] = c.flagColors;

  // High-recognisability bespoke vector flags for iconic geometries
  switch (c.iso2) {
    case 'NG':
      return `<rect width="40" height="80" fill="#008751"/><rect x="40" width="40" height="80" fill="#FFFFFF"/><rect x="80" width="40" height="80" fill="#008751"/>`;
    case 'JP':
      return `<rect width="120" height="80" fill="#FFFFFF"/><circle cx="60" cy="40" r="22" fill="#BC002D"/>`;
    case 'BD':
      return `<rect width="120" height="80" fill="#006A4E"/><circle cx="54" cy="40" r="22" fill="#F42A41"/>`;
    case 'PW':
      return `<rect width="120" height="80" fill="#0085CA"/><circle cx="52" cy="40" r="21" fill="#FFDE00"/>`;
    case 'CH':
      return `<rect width="120" height="80" fill="#FF0000"/><rect x="52" y="16" width="16" height="48" fill="#FFFFFF"/><rect x="36" y="32" width="48" height="16" fill="#FFFFFF"/>`;
    case 'GB':
      return `<rect width="120" height="80" fill="#012169"/><path d="M0,0 L120,80 M120,0 L0,80" stroke="#FFFFFF" stroke-width="14"/><path d="M0,0 L120,80 M120,0 L0,80" stroke="#C8102E" stroke-width="6"/><rect x="49" width="22" height="80" fill="#FFFFFF"/><rect y="29" width="120" height="22" fill="#FFFFFF"/><rect x="53" width="14" height="80" fill="#C8102E"/><rect y="33" width="120" height="14" fill="#C8102E"/>`;
    case 'US': {
      const stripes = Array.from({ length: 13 }, (_, i) =>
        `<rect y="${((80 / 13) * i).toFixed(2)}" width="120" height="${(80 / 13 + 0.3).toFixed(2)}" fill="${i % 2 === 0 ? '#B22234' : '#FFFFFF'}"/>`
      ).join('');
      const stars = Array.from({ length: 15 }, (_, idx) => {
        const col = idx % 5;
        const row = Math.floor(idx / 5);
        return `<circle cx="${8 + col * 9}" cy="${8 + row * 12}" r="2.2" fill="#FFFFFF"/>`;
      }).join('');
      return `${stripes}<rect width="52" height="43" fill="#3C3B6E"/>${stars}`;
    }
    case 'BR':
      return `<rect width="120" height="80" fill="#009C3B"/><polygon points="60,10 108,40 60,70 12,40" fill="#FFDF00"/><circle cx="60" cy="40" r="16" fill="#002776"/><path d="M44,37 Q60,31 76,43" stroke="#FFFFFF" stroke-width="3" fill="none"/>`;
    case 'ZA':
      return `<rect width="120" height="40" fill="#E03C31"/><rect y="40" width="120" height="40" fill="#001489"/><path d="M0,0 L48,40 L0,80" fill="#000000" stroke="#FFB81C" stroke-width="6"/><path d="M0,0 L50,33 L120,33 L120,47 L50,47 L0,80 L0,68 L42,40 L0,12 Z" fill="#007749" stroke="#FFFFFF" stroke-width="3"/>`;
    case 'JM':
      return `<rect width="120" height="80" fill="#009B3A"/><polygon points="0,0 50,40 0,80" fill="#000000"/><polygon points="120,0 70,40 120,80" fill="#000000"/><path d="M0,0 L120,80 M120,0 L0,80" stroke="#FED100" stroke-width="13"/>`;
    case 'CA':
      return `<rect width="30" height="80" fill="#FF0000"/><rect x="30" width="60" height="80" fill="#FFFFFF"/><rect x="90" width="30" height="80" fill="#FF0000"/><polygon points="60,16 65,30 76,27 71,39 80,43 68,51 70,58 62,56 62,67 58,67 58,56 50,58 52,51 40,43 49,39 44,27 55,30" fill="#FF0000"/>`;
    case 'TR':
      return `<rect width="120" height="80" fill="#E30A17"/><circle cx="48" cy="40" r="19" fill="#FFFFFF"/><circle cx="53" cy="40" r="15" fill="#E30A17"/>${renderStar(72, 40, 9, '#FFFFFF')}`;
    case 'CN':
      return `<rect width="120" height="80" fill="#DE2910"/>${renderStar(22, 22, 11, '#FFDE00')}${renderStar(40, 11, 3.6, '#FFDE00')}${renderStar(46, 19, 3.6, '#FFDE00')}${renderStar(46, 29, 3.6, '#FFDE00')}${renderStar(40, 36, 3.6, '#FFDE00')}`;
    case 'IN':
      return `<rect width="120" height="26.7" fill="#FF9933"/><rect y="26.7" width="120" height="26.6" fill="#FFFFFF"/><rect y="53.3" width="120" height="26.7" fill="#138808"/><circle cx="60" cy="40" r="10.5" fill="none" stroke="#000080" stroke-width="2"/><circle cx="60" cy="40" r="2.2" fill="#000080"/>`;
    case 'GH':
      return `<rect width="120" height="26.7" fill="#CF0921"/><rect y="26.7" width="120" height="26.6" fill="#FCD20F"/><rect y="53.3" width="120" height="26.7" fill="#006B3D"/>${renderStar(60, 40, 10.5, '#000000')}`;
    case 'KE':
      return `<rect width="120" height="24" fill="#000000"/><rect y="24" width="120" height="4" fill="#FFFFFF"/><rect y="28" width="120" height="24" fill="#BB0000"/><rect y="52" width="120" height="4" fill="#FFFFFF"/><rect y="56" width="120" height="24" fill="#006600"/><ellipse cx="60" cy="40" rx="11" ry="18" fill="#BB0000" stroke="#FFFFFF" stroke-width="2"/>`;
    case 'KR':
      return `<rect width="120" height="80" fill="#FFFFFF"/><circle cx="60" cy="40" r="18" fill="#CD2E3A"/><path d="M42,40 A18,18 0 0,0 78,40 A9,9 0 0,0 60,40 A9,9 0 0,1 42,40 Z" fill="#0047A0"/><rect x="20" y="14" width="18" height="3" transform="rotate(-35 29 15)" fill="#000000"/><rect x="82" y="14" width="18" height="3" transform="rotate(35 91 15)" fill="#000000"/><rect x="20" y="62" width="18" height="3" transform="rotate(35 29 63)" fill="#000000"/><rect x="82" y="62" width="18" height="3" transform="rotate(-35 91 63)" fill="#000000"/>`;
    case 'NP':
      return `<rect width="120" height="80" fill="#0B1330"/><polygon points="24,6 92,42 46,42 96,74 24,74" fill="#DC143C" stroke="#003893" stroke-width="4"/><circle cx="44" cy="28" r="6" fill="#FFFFFF"/>${renderStar(46, 58, 8, '#FFFFFF')}`;
    case 'GR': {
      const stripes = Array.from({ length: 9 }, (_, i) =>
        `<rect y="${((80 / 9) * i).toFixed(2)}" width="120" height="${(80 / 9 + 0.3).toFixed(2)}" fill="${i % 2 === 0 ? '#0D5EAF' : '#FFFFFF'}"/>`
      ).join('');
      return `${stripes}<rect width="44" height="44.4" fill="#0D5EAF"/><rect x="18" width="8" height="44.4" fill="#FFFFFF"/><rect y="18" width="44" height="8" fill="#FFFFFF"/>`;
    }
    case 'IL':
      return `<rect width="120" height="80" fill="#FFFFFF"/><rect y="9" width="120" height="10" fill="#0038B8"/><rect y="61" width="120" height="10" fill="#0038B8"/><polygon points="60,25 73,47 47,47" fill="none" stroke="#0038B8" stroke-width="2.5"/><polygon points="60,55 73,33 47,33" fill="none" stroke="#0038B8" stroke-width="2.5"/>`;
    case 'VN':
      return `<rect width="120" height="80" fill="#DA251D"/>${renderStar(60, 40, 18, '#FFFF00')}`;
    case 'MA':
      return `<rect width="120" height="80" fill="#C1272D"/>${renderStar(60, 40, 16, '#006233')}`;
    case 'SO':
      return `<rect width="120" height="80" fill="#4189DD"/>${renderStar(60, 40, 16, '#FFFFFF')}`;
    case 'SA':
      return `<rect width="120" height="80" fill="#006C35"/><rect x="28" y="30" width="64" height="7" rx="3" fill="#FFFFFF"/><rect x="30" y="48" width="60" height="4" rx="2" fill="#FFFFFF"/>`;
    default:
      break;
  }

  switch (c.flagLayout) {
    case 'h3': {
      const hasStarOrEmblem = /star|sun|cedar|eagle|shield|crescent|crown|chakra|crane|coat/i.test(
        c.flagEmblem
      );
      const emblem = hasStarOrEmblem
        ? renderStar(60, 40, 9.5, c3 || (c1 === '#FFFFFF' ? c0 : '#FFFFFF'))
        : '';
      return `<rect width="120" height="26.7" fill="${c0}"/><rect y="26.7" width="120" height="26.6" fill="${c1}"/><rect y="53.3" width="120" height="26.7" fill="${c2}"/>${emblem}`;
    }
    case 'v3': {
      const hasEmblem = /star|leaf|eagle|coat|arms|emblem|bird|diamond/i.test(c.flagEmblem);
      const emblem = hasEmblem
        ? renderStar(60, 40, 9, c3 || c2)
        : '';
      return `<rect width="40" height="80" fill="${c0}"/><rect x="40" width="40" height="80" fill="${c1}"/><rect x="80" width="40" height="80" fill="${c2}"/>${emblem}`;
    }
    case 'h2': {
      const hasEmblem = /star|crescent|crown|cogwheel|bird|arms/i.test(c.flagEmblem);
      const emblem = hasEmblem
        ? renderStar(34, 24, 9, c2 || '#FCD116')
        : '';
      return `<rect width="120" height="40" fill="${c0}"/><rect y="40" width="120" height="40" fill="${c1}"/>${emblem}`;
    }
    case 'v2': {
      const hasThird = c.flagColors.length >= 3;
      if (hasThird) {
        return `<rect width="44" height="80" fill="${c0}"/><rect x="44" width="76" height="40" fill="${c1}"/><rect x="44" y="40" width="76" height="40" fill="${c2}"/>`;
      }
      const hasEmblem = /crescent|star|keys|cross|lion/i.test(c.flagEmblem);
      const emblem = hasEmblem ? renderStar(76, 40, 10, c0 === '#FFFFFF' ? '#FFFFFF' : c1) : '';
      return `<rect width="42" height="80" fill="${c0}"/><rect x="42" width="78" height="80" fill="${c1}"/>${emblem}`;
    }
    case 'nordic': {
      const hasOutline = c.flagColors.length >= 3;
      return `<rect width="120" height="80" fill="${c0}"/>${
        hasOutline
          ? `<rect x="33" width="18" height="80" fill="${c1}"/><rect y="31" width="120" height="18" fill="${c1}"/><rect x="37" width="10" height="80" fill="${c2}"/><rect y="35" width="120" height="10" fill="${c2}"/>`
          : `<rect x="36" width="14" height="80" fill="${c1}"/><rect y="33" width="120" height="14" fill="${c1}"/>`
      }`;
    }
    case 'cross':
      return `<rect width="120" height="80" fill="${c0}"/><rect x="52" width="16" height="80" fill="${c1}"/><rect y="32" width="120" height="16" fill="${c1}"/><circle cx="60" cy="40" r="9" fill="${c2}"/>`;
    case 'canton':
      return `<rect width="120" height="80" fill="${c0}"/><rect width="54" height="42" fill="${c1}"/>${renderStar(27, 21, 10, c2)}${renderStar(88, 28, 6, c2)}${renderStar(88, 54, 6, c2)}`;
    case 'disc':
      return `<rect width="120" height="80" fill="${c0}"/><circle cx="60" cy="40" r="19" fill="${c1}"/>${c.flagColors.length >= 3 ? renderStar(60, 40, 10, c2) : ''}`;
    case 'triangle':
      return `<rect width="120" height="26.7" fill="${c0}"/><rect y="26.7" width="120" height="26.6" fill="${c1}"/><rect y="53.3" width="120" height="26.7" fill="${c2}"/><polygon points="0,0 50,40 0,80" fill="${c3 || c0}"/>${renderStar(19, 40, 8, '#FFFFFF')}`;
    case 'diagonal':
      return `<rect width="120" height="80" fill="${c0}"/><polygon points="0,80 120,0 120,80" fill="${c2}"/><path d="M0,80 L120,0" stroke="${c1}" stroke-width="18"/>${renderStar(26, 22, 9, c3 || '#FFFFFF')}`;
  }
}

export function generateAllCountryFlags(outDir: string): { generatedCount: number; files: string[] } {
  fs.mkdirSync(outDir, { recursive: true });
  const files: string[] = [];

  for (const country of COUNTRIES_195) {
    const fileName = `${country.iso2.toLowerCase()}.svg`;
    const filePath = path.join(outDir, fileName);
    const svg = `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 80" role="img" aria-label="National flag of ${country.commonName.replace(/"/g, '&quot;')}">${renderFlagBody(country)}<rect x="0.5" y="0.5" width="119" height="79" fill="none" stroke="rgba(255,255,255,0.16)" stroke-width="1"/></svg>\n`;
    fs.writeFileSync(filePath, svg, 'utf8');
    files.push(fileName);
  }

  return { generatedCount: files.length, files };
}
