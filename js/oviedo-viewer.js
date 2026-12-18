/* Residencial Oviedo · interactive 3D model (three.js r147, non-module build).
   OviedoViewer(canvas, modelUrl, onReady) -> { setFloor(tag|null), setExplode(bool), setView(name), dispose() } */
(function () {
  function OviedoViewer(canvas, modelUrl, onReady) {
    var T = window.THREE;
    var renderer = new T.WebGLRenderer({ canvas: canvas, antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    renderer.outputEncoding = T.sRGBEncoding;
    renderer.toneMapping = T.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.9;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFSoftShadowMap;
    var scene = new T.Scene();
    scene.fog = new T.Fog(0x0e0f13, 90, 230);
    var camera = new T.PerspectiveCamera(38, 1, 0.5, 600);
    var controls = new T.OrbitControls(camera, canvas);
    controls.enableDamping = true; controls.dampingFactor = 0.08;
    controls.minDistance = 12; controls.maxDistance = 120; controls.maxPolarAngle = Math.PI * 0.56;
    controls.enablePan = false;
    if (T.RoomEnvironment) {
      var pm = new T.PMREMGenerator(renderer);
      scene.environment = pm.fromScene(new T.RoomEnvironment(), 0.04).texture;
    }
    scene.add(new T.HemisphereLight(0xdfe8f5, 0x3a3631, 0.55));
    var sun = new T.DirectionalLight(0xffe6c8, 2.2);
    sun.position.set(-45, 40, -30); sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    var sc = sun.shadow.camera; sc.left = -45; sc.right = 45; sc.top = 45; sc.bottom = -45; sc.near = 1; sc.far = 200;
    sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.04;
    sun.target.position.set(10.5, 0, 7); scene.add(sun); scene.add(sun.target);

    var CENTER = new T.Vector3(10.5, 6, 7.5);
    var VIEWS = {
      dron:   { pos: new T.Vector3(48, 40, -34), tgt: new T.Vector3(10.5, 5, 8), rotate: true },
      calle:  { pos: new T.Vector3(31, 1.8, -8.9), tgt: new T.Vector3(8, 6.5, 5), rotate: false },
      frente: { pos: new T.Vector3(10.5, 9, -30), tgt: new T.Vector3(10.5, 7.5, 6), rotate: false },
      despiece: { pos: new T.Vector3(40, 26, -40), tgt: new T.Vector3(10.5, 9, 8), rotate: true }
    };
    var OFFS = { PB: 0, P1: 2.2, P2: 4.4, P3: 6.6, P4: 8.8, ROOF: 11.0 };
    var groups = {}, buildingMeshes = [], contextMeshes = [];
    var explode = 0, explodeTarget = 0, floor = null;
    var anim = null, running = true, visible = true, raf = 0;

    function tagOf(name) {
      var m = /#(PB|P[1-4]|ROOF|SITE)/.exec(name || '');
      return m ? m[1] : null;
    }
    function isBuilding(name) { return (name || '').indexOf('|P') >= 0; }

    var white = new T.MeshStandardMaterial({ color: 0x77736c, roughness: 0.95, envMapIntensity: 0.35 });
    var road = new T.MeshStandardMaterial({ color: 0x232325, roughness: 0.95 });
    var ground = new T.MeshStandardMaterial({ color: 0x1b1b1d, roughness: 1, envMapIntensity: 0.2 });
    var PAL = [[/madera/, 0xa3693a, 0.55], [/porcelanico|ventana_oscura/, 0x3a3835, 0.5], [/aluminio|hierro/, 0x2a2b2d, 0.4], [/render_blanco|forjado|techo/, 0xf1eee8, 0.85],
               [/interior/, 0xd9cfc1, 0.9], [/zocalo|bordillo|acera/, 0xb9b4aa, 0.9], [/tierra_jardin/, 0x5b4a38, 1], [/hoja|hiedra/, 0x4e6b35, 0.85],
               [/placa_solar/, 0x1b2433, 0.3], [/tronco/, 0x4b3b2c, 0.9], [/hormigon|encofrado/, 0xa9a49b, 0.9], [/tierra/, 0x6f6455, 1]];
    function paint(m, mname) {
      for (var i = 0; i < PAL.length; i++) if (PAL[i][0].test(mname)) { m.color = new T.Color(PAL[i][1]); m.roughness = PAL[i][2]; m.metalness = /aluminio|hierro/.test(mname) ? 0.6 : 0; return; }
    }

    var loader = new T.GLTFLoader();
    loader.load(modelUrl, function (gltf) {
      var root = gltf.scene;
      root.traverse(function (o) {
        if (!o.isMesh) return;
        o.castShadow = true; o.receiveShadow = true;
        var nm = o.name || (o.parent && o.parent.name) || '';
        var mat = o.material;
        var mname = (mat && mat.name) || '';
        if (isBuilding(nm) || isBuilding(o.parent && o.parent.name)) {
          var tg = tagOf(nm) || tagOf(o.parent && o.parent.name) || 'SITE';
          var m2 = mat.clone(); paint(m2, mname);
          if (/vidrio/.test(mname)) { m2.transparent = true; m2.opacity = /baranda/.test(mname) ? 0.25 : 0.45; m2.roughness = 0.05; m2.metalness = 0.6; m2.depthWrite = false; o.castShadow = false; }
          if (/luz_interior|farola/.test(mname)) { m2.emissiveIntensity = 0; }
          m2.userData.baseOpacity = m2.opacity; m2.userData.baseTransparent = m2.transparent;
          o.material = m2;
          (groups[tg] = groups[tg] || []).push(o);
          o.userData.tag = tg; o.userData.baseY = o.position.y;
          buildingMeshes.push(o);
        } else {
          if (/hoja|hiedra|tronco/.test(mname)) { var mc = mat.clone(); paint(mc, mname); o.material = mc; } else o.material = /asfalto/.test(mname) ? road : (/tierra$|tierra\.|^tierra/.test(mname) ? ground : white);
          if (/tierra/.test(mname) && o.geometry && o.geometry.boundingBox === null) { o.geometry.computeBoundingBox(); }
          contextMeshes.push(o);
        }
      });
      scene.add(root);
      setView('dron', true);
      if (onReady) onReady();
    }, undefined, function (e) { if (onReady) onReady(e); });

    function resize() {
      var w = canvas.clientWidth, h = canvas.clientHeight;
      if (!w || !h) return;
      if (canvas.width !== Math.floor(w * renderer.getPixelRatio()) || canvas.height !== Math.floor(h * renderer.getPixelRatio())) {
        renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
      }
    }
    function setView(name, instant) {
      var v = VIEWS[name] || VIEWS.dron;
      controls.autoRotate = !!v.rotate; controls.autoRotateSpeed = 0.6;
      if (instant) { camera.position.copy(v.pos); controls.target.copy(v.tgt); controls.update(); return; }
      anim = { start: performance.now(), t: 0, p0: camera.position.clone(), q0: controls.target.clone(), p1: v.pos.clone(), q1: v.tgt.clone() };
      if (name === 'despiece') setExplode(true);
    }
    function setExplode(on) { explodeTarget = on ? 1 : 0; }
    function setFloor(tag) {
      floor = tag;
      buildingMeshes.forEach(function (o) {
        var m = o.material, on = !tag || o.userData.tag === tag || (tag === 'PB' && o.userData.tag === 'SITE');
        m.transparent = on ? m.userData.baseTransparent : true;
        m.opacity = on ? m.userData.baseOpacity : 0.12;
        m.depthWrite = on && !m.userData.baseTransparent;
        m.needsUpdate = true;
      });
      contextMeshes.forEach(function (o) { o.visible = !tag; });
    }
    var ease = function (t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };
    var last = performance.now();
    function frame(now) {
      raf = requestAnimationFrame(frame);
      if (!visible) return;
      var dt = Math.min(0.05, (now - last) / 1000); last = now;
      resize();
      if (anim) {
        anim.t = Math.min(1, (now - anim.start) / 1400); var k = ease(anim.t);
        camera.position.lerpVectors(anim.p0, anim.p1, k); controls.target.lerpVectors(anim.q0, anim.q1, k);
        if (anim.t >= 1) anim = null;
      }
      explode += (explodeTarget - explode) * Math.min(1, ((now - (frame.prev || now)) / 1000) * 4 || 0.05); frame.prev = now;
      if (Math.abs(explodeTarget - explode) > 0.0005 || explode > 0.0005) {
        buildingMeshes.forEach(function (o) { o.position.y = o.userData.baseY + (OFFS[o.userData.tag] || 0) * explode; });
      }
      controls.update();
      renderer.render(scene, camera);
    }
    raf = requestAnimationFrame(frame);
    var io = 'IntersectionObserver' in window ? new IntersectionObserver(function (es) { visible = es[0].isIntersecting; }) : null;
    if (io) io.observe(canvas);
    function stop() { cancelAnimationFrame(raf); if (io) io.disconnect(); controls.dispose(); renderer.dispose(); }
    function renderOnce() { resize(); controls.update(); renderer.render(scene, camera); }
    return { setFloor: setFloor, setExplode: setExplode, setView: setView, dispose: stop, renderOnce: renderOnce,
             _debug: { scene: scene, camera: camera, groups: groups } };
  }
  window.OviedoViewer = OviedoViewer;
})();
