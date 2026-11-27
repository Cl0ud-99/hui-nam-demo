import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { GradeShader } from '../src/core/gradeShader.js';

test('GradeShader maintains low-key horror film contrast and suppresses milky black lift', () => {
  const u = GradeShader.uniforms;
  assert.ok(u.uSat.value <= 0.80, `saturation keeps desaturated mood (${u.uSat.value})`);
  for (const ch of u.uShadowTint.value) {
    assert.ok(ch <= 0.01, `shadow tint channel (${ch}) stays deep rather than washing out shadows`);
  }
  const lift = GradeShader.fragmentShader.match(/col\s*=\s*col\s*\*\s*[0-9.]+\s*\+\s*([0-9.]+)/);
  assert.ok(lift && Number(lift[1]) <= 0.002, `black lift (${lift?.[1]}) remains below 0.002`);
  const vig = GradeShader.fragmentShader.match(/col\s*\*=\s*mix\(\s*([0-9.]+)\s*,\s*1\.0\s*,\s*vig\s*\)/);
  assert.ok(vig && Number(vig[1]) <= 0.30, `vignette dark corner factor (${vig?.[1]}) encloses edges`);
});

test('main scene environment, fog, ambient fill and base exposure enforce nocturnal horror lighting', async () => {
  const mainSrc = await fs.readFile(new URL('../src/main.js', import.meta.url), 'utf8');
  const engineSrc = await fs.readFile(new URL('../src/core/engine.js', import.meta.url), 'utf8');

  const fog = mainSrc.match(/FogExp2\(\s*0x[0-9a-f]+\s*,\s*([0-9.]+)\s*\)/i);
  assert.ok(fog && Number(fog[1]) >= 0.05, `fog density (${fog?.[1]}) thickens interior darkness`);

  const env = mainSrc.match(/scene\.environmentIntensity\s*=\s*([0-9.]+)/);
  assert.ok(env && Number(env[1]) <= 0.15, `environmentIntensity (${env?.[1]}) stays subdued`);

  const hemi = mainSrc.match(/HemisphereLight\([^,]+,[^,]+,\s*([0-9.]+)\s*\)/);
  assert.ok(hemi && Number(hemi[1]) <= 0.15, `HemisphereLight (${hemi?.[1]}) avoids flat sky fill`);

  const amb = mainSrc.match(/AmbientLight\([^,]+,\s*([0-9.]+)\s*\)/);
  assert.ok(amb && Number(amb[1]) <= 0.12, `AmbientLight (${amb?.[1]}) avoids lifting dark corners`);

  const exp = engineSrc.match(/uExposure\.value\s*=\s*([0-9.]+)/);
  assert.ok(exp && Number(exp[1]) <= 0.70, `base uExposure (${exp?.[1]}) targets dark horror contrast`);
});
