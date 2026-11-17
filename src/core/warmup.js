/** Upload only textures actually referenced by the completed scene. */
export function initSceneTextures(renderer, scene) {
  const textures = new Set();
  const add = (value) => {
    if (value?.isTexture && !value.isRenderTargetTexture) textures.add(value);
    else if (Array.isArray(value)) value.forEach(add);
  };
  add(scene.environment);
  scene.traverse((object) => {
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
      if (!material) continue;
      for (const value of Object.values(material)) add(value);
      for (const uniform of Object.values(material.uniforms || {})) add(uniform?.value);
      for (const uniform of Object.values(material.userData?.wet || {})) add(uniform?.value);
    }
  });
  for (const texture of textures) renderer.initTexture(texture);
  return textures.size;
}
