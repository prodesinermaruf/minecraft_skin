import test from 'node:test';
import assert from 'node:assert/strict';
import {
  compileBlueprintToRgba,
  convertSkinModelRgba,
  getSkinUvParts,
  validateMinecraftSkinRgba,
  type SkinBlueprint,
} from './minecraftSkin';

function createSampleBlueprint(): SkinBlueprint {
  const row8 = '11222211';
  const row8Back = '33333333';
  const row8Overlay = '........';
  const row12Torso = '77788777';
  const row12Overlay = '........';
  const row4Arm = '7711';
  const row4Overlay = '....';
  const row4Leg = 'AAAA';

  return {
    analysis: {
      characterName: 'Test Knight',
      characterType: 'fantasy',
      hairDescription: 'Short dark hair',
      faceDescription: 'Blue eyes, fair skin',
      outfitDescription: 'Slate tunic with amber belt',
      accessoriesDescription: 'Silver visor',
      summary: 'A fantasy knight in dark slate tunic.',
    },
    palette: [
      '#F1C27D', '#E0AC69', '#2B2B38', '#3F3F52', '#3B82F6',
      '#FFFFFF', '#334155', '#475569', '#F59E0B', '#1E293B',
      '#0F172A', '#94A3B8', '#CBD5E1', '#64748B', '#111827',
    ],
    grids: {
      headFront: Array.from({ length: 8 }, () => row8),
      headBack: Array.from({ length: 8 }, () => row8Back),
      headSide: Array.from({ length: 8 }, () => row8Back),
      headTop: Array.from({ length: 8 }, () => row8Back),
      headBottom: Array.from({ length: 8 }, () => row8),
      headOverlayFront: ['33333333', ...Array.from({ length: 7 }, () => row8Overlay)],
      headOverlayTop: Array.from({ length: 8 }, () => row8Overlay),
      headOverlaySide: Array.from({ length: 8 }, () => row8Overlay),
      headOverlayBack: Array.from({ length: 8 }, () => row8Overlay),
      torsoFront: Array.from({ length: 12 }, () => row12Torso),
      torsoBack: Array.from({ length: 12 }, () => row12Torso),
      torsoOverlayFront: Array.from({ length: 12 }, () => row12Overlay),
      torsoOverlayBack: Array.from({ length: 12 }, () => row12Overlay),
      armFront: Array.from({ length: 12 }, () => row4Arm),
      armOverlayFront: Array.from({ length: 12 }, () => row4Overlay),
      legFront: Array.from({ length: 12 }, () => row4Leg),
      legOverlayFront: Array.from({ length: 12 }, () => row4Overlay),
    },
  };
}

test('getSkinUvParts defines exact 12 Minecraft 64x64 regions with 4px classic and 3px slim arms', () => {
  const classic = getSkinUvParts('classic');
  const slim = getSkinUvParts('slim');
  assert.equal(classic.length, 12);
  assert.equal(slim.length, 12);

  const classicRightArm = classic.find((p) => p.id === 'rightArm')!;
  const slimRightArm = slim.find((p) => p.id === 'rightArm')!;
  assert.equal(classicRightArm.faces.front.w, 4);
  assert.equal(slimRightArm.faces.front.w, 3);
  assert.deepEqual(classic.find((p) => p.id === 'head')!.faces.front, { x: 8, y: 8, w: 8, h: 8 });
  assert.deepEqual(classic.find((p) => p.id === 'torso')!.faces.front, { x: 20, y: 20, w: 8, h: 12 });
});

test('compileBlueprintToRgba generates valid 64x64 classic and slim skins', () => {
  const bp = createSampleBlueprint();
  const classicRgba = compileBlueprintToRgba(bp, 'classic', 2);
  const classicValidation = validateMinecraftSkinRgba(classicRgba, 'classic');
  assert.equal(classicValidation.valid, true);
  assert.equal(classicValidation.javaCompatible, true);
  assert.equal(classicValidation.bedrockCompatible, true);
  assert.equal(classicValidation.stats.baseOpaquePercent, 100);
  assert.equal(classicValidation.stats.unusedCleanPercent, 100);

  const slimRgba = compileBlueprintToRgba(bp, 'slim', 2);
  const slimValidation = validateMinecraftSkinRgba(slimRgba, 'slim');
  assert.equal(slimValidation.valid, true);
  assert.equal(slimValidation.stats.baseOpaquePercent, 100);
  assert.equal(slimValidation.stats.unusedCleanPercent, 100);
});

test('convertSkinModelRgba converts classic 4px arm skin to valid slim 3px arm skin and back', () => {
  const bp = createSampleBlueprint();
  const classicRgba = compileBlueprintToRgba(bp, 'classic', 2);
  const convertedSlim = convertSkinModelRgba(classicRgba, 'classic', 'slim');
  const slimValidation = validateMinecraftSkinRgba(convertedSlim, 'slim');
  assert.equal(slimValidation.valid, true);
  assert.equal(slimValidation.stats.baseOpaquePercent, 100);

  // Verify slim unused column x=54 (back right edge of 4px right arm) is transparent in slim layout
  const idx = (20 * 64 + 54) * 4;
  assert.equal(convertedSlim[idx + 3], 0);

  const convertedBack = convertSkinModelRgba(convertedSlim, 'slim', 'classic');
  const classicValidation = validateMinecraftSkinRgba(convertedBack, 'classic');
  assert.equal(classicValidation.valid, true);
});

test('validateMinecraftSkinRgba rejects transparent base UV holes and wrong dimensions', () => {
  const bp = createSampleBlueprint();
  const rgba = compileBlueprintToRgba(bp, 'classic', 1);
  // Poke a transparent pixel in Head Front (8, 8)
  rgba[(8 * 64 + 8) * 4 + 3] = 0;
  const result = validateMinecraftSkinRgba(rgba, 'classic');
  assert.equal(result.valid, false);
  assert.ok(result.errors.length > 0);

  const badDim = validateMinecraftSkinRgba(rgba, 'classic', 32, 32);
  assert.equal(badDim.valid, false);
});
