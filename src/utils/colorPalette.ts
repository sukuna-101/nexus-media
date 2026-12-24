export interface CoverPalette {
  dominantHex: string;
  accentHex: string;
  glowRgba: string;
  contrastText: '#FFFFFF' | '#171614';
}

function rgbToHex(r: number, g: number, b: number): string {
  return (
    '#' +
    [r, g, b]
      .map((x) => Math.max(0, Math.min(255, Math.round(x))).toString(16).padStart(2, '0'))
      .join('')
  );
}

export async function extractCoverPalette(imageUrl: string): Promise<CoverPalette | null> {
  if (typeof document === 'undefined' || !imageUrl) return null;

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        const size = 24;
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.drawImage(img, 0, 0, size, size);
        const data = ctx.getImageData(0, 0, size, size).data;

        let rSum = 0;
        let gSum = 0;
        let bSum = 0;
        let count = 0;

        let bestSat = -1;
        let accR = 176;
        let accG = 0;
        let accB = 32;

        for (let i = 0; i < data.length; i += 4) {
          const a = data[i + 3];
          if (a < 128) continue;
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          rSum += r;
          gSum += g;
          bSum += b;
          count += 1;

          const maxC = Math.max(r, g, b);
          const minC = Math.min(r, g, b);
          const lum = (maxC + minC) / 510;
          const sat = maxC === minC ? 0 : (maxC - minC) / 255;
          if (sat > bestSat && lum > 0.14 && lum < 0.85) {
            bestSat = sat;
            accR = r;
            accG = g;
            accB = b;
          }
        }

        if (count === 0) {
          resolve(null);
          return;
        }

        const domR = rSum / count;
        const domG = gSum / count;
        const domB = bSum / count;
        const relLum = (0.299 * domR + 0.587 * domG + 0.114 * domB) / 255;

        resolve({
          dominantHex: rgbToHex(domR, domG, domB),
          accentHex: rgbToHex(accR, accG, accB),
          glowRgba: `rgba(${Math.round(accR)}, ${Math.round(accG)}, ${Math.round(accB)}, 0.34)`,
          contrastText: relLum > 0.58 ? '#171614' : '#FFFFFF',
        });
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = imageUrl;
  });
}
