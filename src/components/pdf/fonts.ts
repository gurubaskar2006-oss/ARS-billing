import path from 'path';
import { Font } from '@react-pdf/renderer';

let registered = false;

export function ensurePdfFontsRegistered() {
  if (registered) return;
  const fontPath = path.join(process.cwd(), 'public', 'fonts', 'NotoSans.ttf');
  Font.register({
    family: 'NotoSans',
    src: fontPath,
  });
  registered = true;
}
