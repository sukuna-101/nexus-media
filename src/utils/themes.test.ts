import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BLUE_OCEAN_ASSETS,
  decodeThemeShareCode,
  encodeThemeShareCode,
  getContrastRatio,
  PRESET_THEMES,
  resolveThemeTokens,
  validateCustomThemeImport,
} from './themes';
import { CustomThemeDefinition } from '../types/media';

test('all 15 preset themes resolve with WCAG-readable primary foreground contrast', () => {
  assert.equal(PRESET_THEMES.length, 15);
  for (const preset of PRESET_THEMES) {
    const res = resolveThemeTokens(preset.id);
    const bgContrast = getContrastRatio(res.cssVars['--nm-text'], res.cssVars['--nm-bg']);
    const surfaceContrast = getContrastRatio(res.cssVars['--nm-text'], res.cssVars['--nm-surface']);
    const btnContrast = getContrastRatio(res.cssVars['--nm-accent-btn-text'], res.cssVars['--nm-accent']);

    assert.ok(bgContrast >= 4.5, `${preset.id} bg contrast too low: ${bgContrast}`);
    assert.ok(surfaceContrast >= 4.5, `${preset.id} surface contrast too low: ${surfaceContrast}`);
    assert.ok(btnContrast >= 3.0, `${preset.id} button contrast too low: ${btnContrast}`);
    assert.equal(res.isDark, preset.isDark);
  }
});

test('nxtheme share code roundtrips unicode theme names and hex tokens safely', () => {
  const custom: CustomThemeDefinition = {
    id: 'custom-share-1',
    name: 'Noite Carmesim São Paulo',
    baseMode: 'dark',
    bg: '#08090F',
    surface: '#121420',
    surfaceElevated: '#1C2032',
    accent: '#B00020',
    accentBright: '#FF2E4C',
    accentDeep: '#680012',
    createdAt: 1,
    updatedAt: 1,
  };
  const code = encodeThemeShareCode(custom);
  assert.ok(code.startsWith('nxtheme:'));
  const decoded = decodeThemeShareCode(code);
  assert.ok(decoded);
  assert.equal(decoded.name, custom.name);
  assert.equal(decoded.bg, custom.bg);
  assert.equal(decoded.accent, custom.accent);
  assert.equal(decodeThemeShareCode('invalid-code'), null);
});

test('BLUE — OCEANO resolves Gojo artwork and switches cleanly between blue and purple predominance', () => {
  const blueRes = resolveThemeTokens('blue-oceano', undefined, [], {
    showArtwork: true,
    artworkVariant: 'hollow-purple',
    predominance: 'blue',
  });
  assert.equal(blueRes.blueOceanActive, true);
  assert.equal(blueRes.blueOceanArtworkUrl, BLUE_OCEAN_ASSETS['hollow-purple']);
  assert.equal(blueRes.cssVars['--nm-accent'], '#075B9A');
  assert.equal(blueRes.cssVars['--nm-accent-bright'], '#28A9FF');

  const purpleRes = resolveThemeTokens('blue-oceano', undefined, [], {
    showArtwork: true,
    artworkVariant: 'lightning',
    predominance: 'purple',
  });
  assert.equal(purpleRes.blueOceanArtworkUrl, BLUE_OCEAN_ASSETS.lightning);
  assert.equal(purpleRes.cssVars['--nm-accent'], '#7046D9');
  assert.equal(purpleRes.cssVars['--nm-accent-bright'], '#A855F7');

  const noArt = resolveThemeTokens('blue-oceano', undefined, [], {
    showArtwork: false,
  });
  assert.equal(noArt.blueOceanArtworkUrl, undefined);
});

test('custom theme resolution & import validation handle dark, light, and malformed payloads safely', () => {
  const custom: CustomThemeDefinition = {
    id: 'custom-test-1',
    name: 'Meu Tema Cobalto',
    baseMode: 'dark',
    bg: '#080C18',
    surface: '#10182B',
    surfaceElevated: '#18243F',
    accent: '#075B9A',
    accentBright: '#28A9FF',
    accentDeep: '#071A3D',
    createdAt: 1,
    updatedAt: 1,
  };

  const resolved = resolveThemeTokens('custom-test-1', { borderRadius: 'pill' }, [custom]);
  assert.equal(resolved.isCustom, true);
  assert.equal(resolved.name, 'Meu Tema Cobalto');
  assert.equal(resolved.cssVars['--nm-radius-lg'], '1.5rem');

  const imported = validateCustomThemeImport(JSON.stringify(custom));
  assert.equal(imported.valid, true);
  assert.equal(imported.themes.length, 1);
  assert.equal(imported.themes[0].name, 'Meu Tema Cobalto');

  const badImport = validateCustomThemeImport('{not-json');
  assert.equal(badImport.valid, false);

  const emptyImport = validateCustomThemeImport('[]');
  assert.equal(emptyImport.valid, false);
});

test('auto theme dynamically resolves Dark Romance or Johan Liebert by system preference or schedule', () => {
  const sysDark = resolveThemeTokens('auto', undefined, [], undefined, 'comfortable', true, {
    systemPrefersDark: true,
    autoStrategy: 'system',
  });
  assert.equal(sysDark.isAuto, true);
  assert.equal(sysDark.resolvedPresetId, 'dark-romance');
  assert.equal(sysDark.isDark, true);

  const sysLight = resolveThemeTokens('auto', undefined, [], undefined, 'comfortable', true, {
    systemPrefersDark: false,
    autoStrategy: 'system',
  });
  assert.equal(sysLight.isAuto, true);
  assert.equal(sysLight.resolvedPresetId, 'johan-liebert');
  assert.equal(sysLight.isDark, false);

  const schedDay = resolveThemeTokens('auto', undefined, [], undefined, 'comfortable', true, {
    autoStrategy: 'schedule',
    hour: 11,
  });
  assert.equal(schedDay.resolvedPresetId, 'johan-liebert');
  assert.equal(schedDay.isDark, false);

  const schedNight = resolveThemeTokens('auto', undefined, [], undefined, 'comfortable', true, {
    autoStrategy: 'schedule',
    hour: 22,
  });
  assert.equal(schedNight.resolvedPresetId, 'dark-romance');
  assert.equal(schedNight.isDark, true);
});

