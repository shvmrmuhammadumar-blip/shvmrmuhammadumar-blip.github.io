function escapeAttribute(value: string) {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function buildObjViewerHtml(modelUrl: string, backgroundColor: string, colorScheme: 'light' | 'dark') {
  const src = escapeAttribute(modelUrl);
  const background = escapeAttribute(backgroundColor);
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no" />
  <meta name="color-scheme" content="${colorScheme}" />
  <style>
    html, body, #stage { width: 100%; height: 100%; margin: 0; padding: 0; overflow: hidden; background: ${background}; }
    body { touch-action: pan-y; }
    canvas { display: block; width: 100%; height: 100%; outline: none; touch-action: none; }
    #hint { position: absolute; inset: 0; display: grid; place-items: center; color: rgba(255,255,255,.68); font: 12px -apple-system, BlinkMacSystemFont, sans-serif; pointer-events: none; }
  </style>
  <script type="importmap">
    {
      "imports": {
        "three": "https://unpkg.com/three@0.160.0/build/three.module.js",
        "three/addons/": "https://unpkg.com/three@0.160.0/examples/jsm/"
      }
    }
  </script>
</head>
<body data-model-url="${src}">
  <div id="stage"></div>
  <div id="hint">Loading 3D model…</div>
  <script type="module">
    import * as THREE from "three";
    import { OBJLoader } from "three/addons/loaders/OBJLoader.js";
    import { MTLLoader } from "three/addons/loaders/MTLLoader.js";
    import { OrbitControls } from "three/addons/controls/OrbitControls.js";

    const modelUrl = document.body.dataset.modelUrl;
    const stage = document.getElementById("stage");
    const hint = document.getElementById("hint");
    const scene = new THREE.Scene();
    scene.background = new THREE.Color("${background}");

    const camera = new THREE.PerspectiveCamera(34, 1, 0.01, 1000);
    camera.position.set(0, 0.25, 3.8);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.setClearColor("${background}", 1);
    stage.appendChild(renderer.domElement);

    scene.add(new THREE.HemisphereLight(0xffffff, 0x777777, 1.65));
    const keyLight = new THREE.DirectionalLight(0xffffff, 2.1);
    keyLight.position.set(4, 6, 5);
    scene.add(keyLight);
    const fillLight = new THREE.DirectionalLight(0xffffff, 0.75);
    fillLight.position.set(-4, 1, -3);
    scene.add(fillLight);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.enablePan = false;
    controls.enableZoom = false;
    controls.enableRotate = true;
    controls.minPolarAngle = Math.PI / 2;
    controls.maxPolarAngle = Math.PI / 2;
    controls.target.set(0, 0, 0);

    function resize() {
      const width = Math.max(stage.clientWidth, 1);
      const height = Math.max(stage.clientHeight, 1);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height, false);
    }
    window.addEventListener("resize", resize);
    resize();

    async function loadModel() {
      const response = await fetch(modelUrl);
      if (!response.ok) throw new Error("OBJ file could not be downloaded.");
      const objText = await response.text();
      const loader = new OBJLoader();
      const materialMatch = objText.match(/^\\s*mtllib\\s+(.+)$/im);

      if (materialMatch?.[1]) {
        const materialName = materialMatch[1].trim().replace(/^["']|["']$/g, "");
        try {
          const materialUrl = new URL(materialName, modelUrl).href;
          const materialLoader = new MTLLoader();
          const materials = await new Promise((resolve, reject) => {
            materialLoader.load(materialUrl, resolve, undefined, reject);
          });
          materials.preload();
          loader.setMaterials(materials);
        } catch (error) {
          console.warn("OBJ material file unavailable; using default materials.", error);
        }
      }

      const object = loader.parse(objText);
      object.traverse((child) => {
        const mesh = child;
        if (mesh.isMesh) {
          mesh.castShadow = true;
          mesh.receiveShadow = true;
          const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          materials.forEach((material) => {
            if (material) {
              material.side = THREE.DoubleSide;
              material.needsUpdate = true;
            }
          });
        }
      });

      const bounds = new THREE.Box3().setFromObject(object);
      const size = bounds.getSize(new THREE.Vector3());
      const center = bounds.getCenter(new THREE.Vector3());
      const maxDimension = Math.max(size.x, size.y, size.z, 0.001);
      object.position.sub(center);
      object.scale.setScalar(2.25 / maxDimension);
      scene.add(object);

      controls.update();
      hint.style.display = "none";
      renderer.setAnimationLoop(() => {
        controls.update();
        renderer.render(scene, camera);
      });
    }

    loadModel().catch((error) => {
      console.error("OBJ viewer error:", error);
      hint.textContent = "This OBJ model could not be displayed.";
    });
  </script>
</body>
</html>`;
}

function buildGltfViewerHtml(modelUrl: string, posterUrl: string | null | undefined, backgroundColor: string, colorScheme: 'light' | 'dark') {
  const src = escapeAttribute(modelUrl);
  const background = escapeAttribute(backgroundColor);
  const isLumoMascotAsset = /\/catalog\/lumo-mascot\//i.test(modelUrl);
  const poster = posterUrl
    ? '<div id="poster"><img src="' + escapeAttribute(posterUrl) + '" alt="" /></div>'
    : '';

  return [
    '<!doctype html>',
    '<html lang="en">',
    '<head>',
    '  <meta charset="utf-8" />',
    '  <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no" />',
    '  <meta name="color-scheme" content="' + colorScheme + '" />',
    '  <style>',
    '    html, body, #stage { width: 100%; height: 100%; margin: 0; padding: 0; overflow: hidden; background: ' + background + '; }',
    '    body { touch-action: pan-y; }',
    '    #stage { position: absolute; inset: 0; }',
    '    canvas { display: block; width: 100%; height: 100%; outline: none; touch-action: none; }',
    '    #poster { position: absolute; inset: 0; z-index: 1; display: grid; place-items: center; background: ' + background + '; transition: opacity .2s ease; pointer-events: none; }',
    '    #poster img { display: block; width: 100%; height: 100%; object-fit: contain; }',
    '    #hint { position: absolute; z-index: 2; left: 50%; bottom: 10px; transform: translateX(-50%); max-width: calc(100% - 24px); padding: 7px 10px; border-radius: 8px; color: rgba(255,255,255,.78); background: rgba(0,0,0,.52); font: 11px -apple-system, BlinkMacSystemFont, sans-serif; text-align: center; pointer-events: none; }',
    '  </style>',
    '  <script type="importmap">',
    '    {"imports":{"three":"https://unpkg.com/three@0.160.0/build/three.module.js","three/addons/":"https://unpkg.com/three@0.160.0/examples/jsm/"}}',
    '  </script>',
    '</head>',
    '<body>',
    '  <div id="stage"></div>',
    poster,
    '  <div id="hint">Loading 3D model…</div>',
    '  <script type="module">',
    '    import * as THREE from "three";',
    '    import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";',
    '    import { OrbitControls } from "three/addons/controls/OrbitControls.js";',
    '    const stage = document.getElementById("stage");',
    '    const hint = document.getElementById("hint");',
    '    const posterElement = document.getElementById("poster");',
    '    const isLumoMascot = ' + (isLumoMascotAsset ? 'true' : 'false') + ';',
    '    const scene = new THREE.Scene();',
    '    scene.background = new THREE.Color("' + background + '");',
    '    const camera = new THREE.PerspectiveCamera(34, 1, 0.01, 1000);',
    '    const renderer = new THREE.WebGLRenderer({ antialias: false, alpha: false, powerPreference: "high-performance" });',
    '    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.15));',
    '    renderer.outputColorSpace = THREE.SRGBColorSpace;',
    '    renderer.toneMapping = THREE.ACESFilmicToneMapping;',
    '    renderer.toneMappingExposure = 1.05;',
    '    renderer.setClearColor("' + background + '", 1);',
    '    stage.appendChild(renderer.domElement);',
    '    scene.add(new THREE.HemisphereLight(0xffffff, 0x777777, 1.7));',
    '    const keyLight = new THREE.DirectionalLight(0xffffff, 2.1);',
    '    keyLight.position.set(4, 6, 5);',
    '    scene.add(keyLight);',
    '    const fillLight = new THREE.DirectionalLight(0xffffff, 0.8);',
    '    fillLight.position.set(-4, 1, -3);',
    '    scene.add(fillLight);',
    '    const controls = new OrbitControls(camera, renderer.domElement);',
    '    controls.enableDamping = true;',
    '    controls.dampingFactor = 0.08;',
    '    controls.enablePan = false;',
    '    controls.enableZoom = false;',
    '    controls.enableRotate = true;',
    '    controls.minPolarAngle = Math.PI / 2;',
    '    controls.maxPolarAngle = Math.PI / 2;',
    '    controls.target.set(0, 0, 0);',
    '    let mixer = null;',
    '    let fittedSize = null;',
    '    const clock = new THREE.Clock();',
    '    function fitCamera() {',
    '      if (!fittedSize) return;',
    '      const halfVerticalFov = THREE.MathUtils.degToRad(camera.fov / 2);',
    '      const halfHorizontalFov = Math.atan(Math.tan(halfVerticalFov) * Math.max(camera.aspect, 0.2));',
    '      const cameraPolarAngle = THREE.MathUtils.degToRad(75);',
    '      const cameraElevation = Math.PI / 2 - cameraPolarAngle;',
    '      const projectedHalfHeight = (fittedSize.y * Math.cos(cameraElevation) + fittedSize.z * Math.sin(cameraElevation)) * 0.5;',
    '      const heightDistance = (isLumoMascot ? projectedHalfHeight : fittedSize.y * 0.5) / Math.tan(halfVerticalFov);',
    '      const widthDistance = (fittedSize.x * 0.5) / Math.tan(halfHorizontalFov);',
    '      const distance = Math.max(heightDistance, widthDistance, fittedSize.z * 0.55) * (isLumoMascot ? 1.25 : 1.2);',
    '      const targetY = fittedSize.y * (isLumoMascot ? 0.19 : 0.07);',
    '      camera.position.set(0, targetY + fittedSize.y * 0.02, Math.max(distance, 1.8));',
    '      camera.lookAt(0, targetY, 0);',
    '      controls.target.set(0, targetY, 0);',
    '      controls.update();',
    '    }',
    '    function resize() {',
    '      const width = Math.max(stage.clientWidth, 1);',
    '      const height = Math.max(stage.clientHeight, 1);',
    '      camera.aspect = width / height;',
    '      camera.updateProjectionMatrix();',
    '      renderer.setSize(width, height, false);',
    '    }',
    '    window.addEventListener("resize", resize);',
    '    resize();',
    '    const loader = new GLTFLoader();',
    '    loader.load("' + src + '", (gltf) => {',
    '      try {',
    '        const object = gltf.scene || gltf.scenes[0];',
    '        if (!object) throw new Error("The GLB file has no scene.");',
    '        object.updateMatrixWorld(true);',
    '        const bounds = new THREE.Box3().setFromObject(object);',
    '        const size = bounds.getSize(new THREE.Vector3());',
    '        const center = bounds.getCenter(new THREE.Vector3());',
    '        const maxDimension = Math.max(size.x, size.y, size.z, 0.001);',
    '        const scale = 2.15 / maxDimension;',
    '        const modelContainer = new THREE.Group();',
    '        modelContainer.add(object);',
    '        modelContainer.position.sub(center);',
    '        modelContainer.scale.setScalar(scale);',
    '        object.traverse((child) => {',
    '          if (child.isMesh) {',
    '            child.frustumCulled = true;',
    '            child.castShadow = true;',
    '            child.receiveShadow = true;',
    '          }',
    '        });',
    '        scene.add(modelContainer);',
    '        fittedSize = size.multiplyScalar(scale);',
    '        fitCamera();',
    '        if (gltf.animations && gltf.animations.length) {',
    '          mixer = new THREE.AnimationMixer(object);',
    '          gltf.animations.forEach((clip) => mixer.clipAction(clip).play());',
    '        }',
    '        hint.style.display = "none";',
    '        if (posterElement) {',
    '          posterElement.style.opacity = "0";',
    '          window.setTimeout(() => posterElement.remove(), 220);',
    '        }',
    '        renderer.setAnimationLoop(() => {',
    '          if (mixer) mixer.update(Math.min(clock.getDelta(), 0.05));',
    '          controls.update();',
    '          renderer.render(scene, camera);',
    '        });',
    '      } catch (error) {',
    '        console.error("GLB scene setup failed:", error);',
    '        hint.textContent = "3D model could not be displayed. " + (error && error.message ? error.message : "Scene setup failed.");',
    '      }',
    '    }, (event) => {',
    '      if (event.lengthComputable && hint) hint.textContent = "Loading 3D model… " + Math.round((event.loaded / event.total) * 100) + "%";',
    '    }, (error) => {',
    '      console.error("GLB viewer load failed:", error);',
    '      hint.textContent = "3D model failed to load. Check the model file or browser graphics support.";',
    '    });',
    '  </script>',
    '</body>',
    '</html>',
  ].join("\n");
}

export function buildGiftViewerHtml(modelUrl: string, posterUrl?: string | null, backgroundColor = '#000000', colorScheme: 'light' | 'dark' = 'dark') {
  if (/\\.obj(?:[?#]|$)/i.test(modelUrl)) {
    return buildObjViewerHtml(modelUrl, backgroundColor, colorScheme);
  }

  return buildGltfViewerHtml(modelUrl, posterUrl, backgroundColor, colorScheme);
}
