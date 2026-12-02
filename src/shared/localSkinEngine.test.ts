import assert from 'node:assert/strict';
import test from 'node:test';
import { editLocalMinecraftSkin, generateLocalMinecraftSkin } from './localSkinEngine';

test('generateLocalMinecraftSkin builds valid 64x64 classic and slim UV skins without external API keys', () => {
  const result = generateLocalMinecraftSkin({
    features: {
      width: 1024,
      height: 1024,
      fileName: 'storm-mage.jpg',
      hairHex: '#E2E8F0',
      hairShadowHex: '#94A3B8',
      skinHex: '#F3C6A5',
      skinShadowHex: '#D19B77',
      eyeHex: '#38BDF8',
      torsoPrimaryHex: '#1E3A8A',
      torsoSecondaryHex: '#312E81',
      torsoTrimHex: '#F59E0B',
      legsHex: '#1E293B',
      bootsHex: '#0F172A',
      accentHex: '#60A5FA',
    },
    modelType: 'slim',
    skinStyle: 'anime',
    detailLevel: 2,
    preserveColors: true,
    preserveOutfit: true,
    preserveAccessories: true,
  });

  assert.equal(result.validation.valid, true);
  assert.equal(result.validation.javaCompatible, true);
  assert.equal(result.validation.bedrockCompatible, true);
  assert.equal(result.blueprint.palette.length, 15);
  assert.equal(result.rgba.length, 64 * 64 * 4);
  assert.equal(result.blueprint.analysis.characterName, 'Storm Mage');
});

test('editLocalMinecraftSkin applies text commands and preserves valid 64x64 UV layout', () => {
  const initial = generateLocalMinecraftSkin({
    features: {
      width: 512,
      height: 512,
      fileName: 'hero.png',
      hairHex: '#2B2B38',
      hairShadowHex: '#181822',
      skinHex: '#E8B896',
      skinShadowHex: '#C79370',
      eyeHex: '#3B82F6',
      torsoPrimaryHex: '#2563EB',
      torsoSecondaryHex: '#1E293B',
      torsoTrimHex: '#F59E0B',
      legsHex: '#1F2937',
      bootsHex: '#111827',
      accentHex: '#60A5FA',
    },
    modelType: 'classic',
    skinStyle: 'original',
    detailLevel: 2,
    preserveColors: true,
    preserveOutfit: true,
    preserveAccessories: true,
  });

  const edited = editLocalMinecraftSkin({
    blueprint: initial.blueprint,
    editPrompt: 'Change clothes to black armor and add red glowing eyes',
    modelType: 'classic',
    skinStyle: 'original',
    detailLevel: 2,
  });

  assert.equal(edited.validation.valid, true);
  assert.equal(edited.blueprint.palette[6], '#18181B');
  assert.equal(edited.blueprint.palette[4], '#DC2626');
});

test('generateLocalMinecraftSkin projects directPixels accurately onto 64x64 Minecraft UV coordinates', () => {
  const redCapeRow = ['#DC2626', '#DC2626', '#991B1B', '#991B1B'];
  const silverArmRow = ['#CBD5E1', '#94A3B8', '#CBD5E1', '#64748B'];
  const result = generateLocalMinecraftSkin({
    features: {
      width: 512,
      height: 512,
      fileName: 'paladin.png',
      hairHex: '#9A3412',
      hairShadowHex: '#7C2D12',
      skinHex: '#F3C6A5',
      skinShadowHex: '#D19B77',
      eyeHex: '#15803D',
      torsoPrimaryHex: '#94A3B8',
      torsoSecondaryHex: '#DC2626',
      torsoTrimHex: '#F59E0B',
      legsHex: '#475569',
      bootsHex: '#1E293B',
      accentHex: '#DC2626',
      directPixels: {
        headFront: Array.from({ length: 8 }, (_, y) =>
          Array.from({ length: 8 }, () => (y <= 1 ? '#9A3412' : '#F3C6A5'))
        ),
        headOverlayFront: Array.from({ length: 8 }, () => Array.from({ length: 8 }, () => null)),
        hasSkinFace: true,
        torsoFront: Array.from({ length: 12 }, () => Array.from({ length: 8 }, () => '#CBD5E1')),
        torsoBack: Array.from({ length: 12 }, () => Array.from({ length: 8 }, () => '#991B1B')),
        torsoOverlayFront: Array.from({ length: 12 }, () => Array.from({ length: 8 }, () => null)),
        rightArmFront: Array.from({ length: 12 }, () => [...redCapeRow]),
        leftArmFront: Array.from({ length: 12 }, () => [...silverArmRow]),
        rightLegFront: Array.from({ length: 12 }, () => Array.from({ length: 4 }, () => '#475569')),
        leftLegFront: Array.from({ length: 12 }, () => Array.from({ length: 4 }, () => '#475569')),
        crownHex: '#9A3412',
        leftSideHairHex: '#9A3412',
        rightSideHairHex: '#9A3412',
        backHairHex: '#7C2D12',
      },
    },
    modelType: 'classic',
    skinStyle: 'fantasy',
    detailLevel: 2,
    preserveColors: true,
    preserveOutfit: true,
    preserveAccessories: true,
  });

  assert.equal(result.validation.valid, true);
  // Check Head Front (x=9, y=8) top hair pixel is auburn (#9A3412 -> r=154, g=52, b=18)
  const headHairIdx = (8 * 64 + 9) * 4;
  assert.ok(result.rgba[headHairIdx] > 130 && result.rgba[headHairIdx + 2] < 40);

  // Check Right Arm Front (x=44, y=20) preserves crimson cape (#DC2626 -> r>190, g<60)
  const rightArmIdx = (20 * 64 + 44) * 4;
  assert.ok(result.rgba[rightArmIdx] > 190 && result.rgba[rightArmIdx + 1] < 60);

  // Check Left Arm Front (x=36, y=52) preserves silver armor (#CBD5E1 -> balanced bright metallic)
  const leftArmIdx = (52 * 64 + 36) * 4;
  assert.ok(result.rgba[leftArmIdx] > 180 && result.rgba[leftArmIdx + 2] > 180);

  // Editing armor with currentRgba keeps original auburn hair intact while darkening torso
  const edited = editLocalMinecraftSkin({
    blueprint: result.blueprint,
    currentRgba: result.rgba,
    editPrompt: 'Change clothes to black armor',
    modelType: 'classic',
    skinStyle: 'fantasy',
    detailLevel: 2,
  });
  assert.equal(edited.validation.valid, true);
  assert.equal(edited.rgba[headHairIdx], result.rgba[headHairIdx]);
  const torsoFrontIdx = (20 * 64 + 20) * 4;
  assert.ok(edited.rgba[torsoFrontIdx] < 80);
});
