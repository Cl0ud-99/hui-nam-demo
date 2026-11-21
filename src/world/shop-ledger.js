import * as THREE from 'three';
import { M } from '../core/materials.js';
import { T } from '../core/textures.js';

export function createShopLedger() {
  const root = new THREE.Group();root.name='shop-ledger';
  const cover = new THREE.Mesh(new THREE.BoxGeometry(.54,.012,.40),M.woodDark);
  cover.rotation.y=-.12;cover.position.y=.006;root.add(cover);
  const pages = new THREE.Mesh(new THREE.BoxGeometry(.52,.008,.38),new THREE.MeshStandardMaterial({color:0xbeb294,roughness:1}));
  pages.rotation.y=-.12;pages.position.y=.016;root.add(pages);
  // Keep the ink legible under the bright counter lights, like the other authored story cards.
  const print = new THREE.Mesh(new THREE.PlaneGeometry(.515,.375),new THREE.MeshBasicMaterial({
    map:T.art.shop_ledger,color:0xc4b493,toneMapped:false,
  }));
  print.name='ledger-print';print.userData.dynamic=true;
  print.rotation.x=-Math.PI/2;print.rotateZ(-.12);print.position.y=.0205;root.add(print);
  let page=0;
  const setPage = value => {
    page=value===1?1:0;
    const uv=print.geometry.getAttribute('uv'),left=page*.5+.5/1200,right=(page+1)*.5-.5/1200;
    uv.setXY(0,left,1);uv.setXY(1,right,1);uv.setXY(2,left,0);uv.setXY(3,right,0);uv.needsUpdate=true;
  };
  setPage(0);
  return {root,print,setPage,get page(){return page;}};
}
