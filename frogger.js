(function () {
  "use strict";

  const COLORS = {
    road:     [0.15, 0.16, 0.20, 1],
    sidewalk: [0.30, 0.32, 0.36, 1],
    laneLine: [0.25, 0.27, 0.32, 1],
    player:   [0.20, 0.90, 0.35, 1],
    cars: [
      [0.85, 0.20, 0.25, 1],
      [0.20, 0.60, 0.85, 1],
      [0.95, 0.75, 0.20, 1],
      [0.30, 0.85, 0.55, 1],
      [0.75, 0.45, 0.90, 1],
      [0.90, 0.30, 0.70, 1],
    ],
  };

  const WORLD = {
    topSidewalkY: 0.85,
    bottomSidewalkY: -0.85,
    roadTopY: 0.6,
    roadBottomY: -0.6,
    lanes: 3,
  };

  const PLAYER = { halfW: 0.06, halfH: 0.08, speed: 0.02 };
  const CAR    = { halfW: 0.14, halfH: 0.09, baseSpeed: 0.004, laneSpeedStep: 0.002 };

  const POINT_SPEED_INC = 0.08;

  const DIFF = {
    easy:   { lanes: 3, base: 0.0035, step: 0.0018 },
    medium: { lanes: 5, base: 0.0040, step: 0.0020 },
    hard:   { lanes: 6, base: 0.0045, step: 0.0024 },
  };

  let difficulty;

  let gl, program, aPosition, uTranslate, uScale, uColor, vbo;

  const UNIT_RECT   = new Float32Array([ -1,-1,  1,-1,  1, 1,   -1,-1,  1, 1,  -1, 1 ]);
  const UNIT_TRI_UP = new Float32Array([ 0, 1,  -1, -1,  1, -1 ]);

  const UI = { scoreEl: null, livesEl: null, btns: {} };
  const player = { x: 0, y: 0, w: PLAYER.halfW, h: PLAYER.halfH, speed: PLAYER.speed, dir: 1, faceDir: 1 };
  const cars = [];
  let score = 0, lives = 3;
  const keys = new Set();
  let last = 0;

  const VS_SRC = `
    attribute vec2 aPosition;
    uniform vec2 uTranslate;
    uniform vec2 uScale;
    void main() {
      vec2 p = aPosition * uScale + uTranslate;
      gl_Position = vec4(p, 0.0, 1.0);
    }
  `;
  const FS_SRC = `
    precision mediump float;
    uniform vec4 uColor;
    void main() { gl_FragColor = uColor; }
  `;


  function compileShader(type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  }

  function createProgram(vsSrc, fsSrc) {
    const vs = compileShader(gl.VERTEX_SHADER, vsSrc);
    const fs = compileShader(gl.FRAGMENT_SHADER, fsSrc);
    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.Link_STATUS) && !gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      throw new Error(gl.getProgramInfoLog(prog));
    }
    return prog;
  }

  function drawGeom(geom, tx, ty, sx, sy, color) {
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, geom, gl.DYNAMIC_DRAW);
    gl.uniform2f(uTranslate, tx, ty);
    gl.uniform2f(uScale, sx, sy);
    gl.uniform4fv(uColor, color);
    gl.drawArrays(gl.TRIANGLES, 0, geom.length / 2);
  }

  function laneCenter(i) {
    const t = (i + 0.5) / WORLD.lanes;
    return WORLD.roadBottomY + t * (WORLD.roadTopY - WORLD.roadBottomY);
  }

  function randCarColor(seed) {
    return COLORS.cars[seed % COLORS.cars.length];
  }

  function resetCars() {
    cars.length = 0;
    for (let i = 0; i < WORLD.lanes; i++) {
      const y = laneCenter(i);
      const base = CAR.baseSpeed + i * CAR.laneSpeedStep;
      const dir  = (i % 2 === 0) ? 1 : -1;
      cars.push({ x: dir < 0 ? 1.2 : -1.2, y, w: CAR.halfW, h: CAR.halfH, baseSpeed: base, dir, color: randCarColor(i) });
    }
  }

  function resetPlayer() {
    player.x = 0;
    player.y = player.dir > 0 ? WORLD.bottomSidewalkY : WORLD.topSidewalkY;
  }

  function updateUI() {
    UI.scoreEl.textContent = String(score);
    UI.livesEl.textContent = String(lives);
  }

  function fullReset() {
    score = 0;
    lives = 3;
    player.dir = 1;
    player.faceDir = 1;
    resetPlayer();
    resetCars();
    updateUI();
  }

  function gameOver() {
    setTimeout(() => {
      alert("Leik lokið! Þú náðir " + score + " stigum.");
      fullReset();
    }, 30);
  }

  function applyDifficulty(preset) {
    difficulty = preset;
    const cfg = DIFF[preset];
    WORLD.lanes = cfg.lanes;
    CAR.baseSpeed = cfg.base;
    CAR.laneSpeedStep = cfg.step;
    fullReset();
  }

  function step(dt) {
    if (keys.has("ArrowLeft"))  player.x -= player.speed;
    if (keys.has("ArrowRight")) player.x += player.speed;

    if (keys.has("ArrowUp"))  { player.y += player.speed; player.faceDir = 1; }
    if (keys.has("ArrowDown")){ player.y -= player.speed; player.faceDir = -1; }

    player.x = Math.max(-0.98, Math.min(0.98, player.x));
    player.y = Math.max(-0.98, Math.min(0.98, player.y));

    const speedScale = 1 + POINT_SPEED_INC * score;

    for (const c of cars) {
      const spd = c.baseSpeed * speedScale;
      c.x += spd * c.dir * dt * 60;
      if (c.dir > 0 && c.x - c.w > 1.2)  c.x = -1.2 - c.w;
      if (c.dir < 0 && c.x + c.w < -1.2) c.x =  1.2 + c.w;
    }

    const pb = { l: player.x - player.w, r: player.x + player.w, b: player.y - player.h, t: player.y + player.h };
    for (const c of cars) {
      const cb = { l: c.x - c.w, r: c.x + c.w, b: c.y - c.h, t: c.y + c.h };
      const hit = !(pb.r < cb.l || pb.l > cb.r || pb.t < cb.b || pb.b > cb.t);
      if (hit) {
        lives--;
        updateUI();
        if (lives <= 0) { gameOver(); return; }
        resetPlayer();
        break;
      }
    }

    if (player.dir > 0 && player.y >= WORLD.topSidewalkY) {
      score++; player.dir = -1; resetPlayer();
    } else if (player.dir < 0 && player.y <= WORLD.bottomSidewalkY) {
      score++; player.dir = 1; resetPlayer();
    }
    updateUI();
  }

  function draw() {
    gl.viewport(0, 0, gl.canvas.width, gl.canvas.height);
    gl.clear(gl.COLOR_BUFFER_BIT);

    drawGeom(UNIT_RECT, 0, (WORLD.topSidewalkY + 1) / 2, 1.0, (1 - WORLD.topSidewalkY), COLORS.sidewalk);
    drawGeom(UNIT_RECT, 0, (-1 + WORLD.bottomSidewalkY) / 2, 1.0, (WORLD.bottomSidewalkY + 1), COLORS.sidewalk);

    drawGeom(UNIT_RECT, 0, (WORLD.roadTopY + WORLD.roadBottomY) / 2, 1.0, (WORLD.roadTopY - WORLD.roadBottomY) / 2, COLORS.road);

    const laneH = (WORLD.roadTopY - WORLD.roadBottomY) / WORLD.lanes;
    for (let i = 1; i < WORLD.lanes; i++) {
      const y = WORLD.roadBottomY + i * laneH;
      drawGeom(UNIT_RECT, 0, y, 1.0, 0.004, COLORS.laneLine);
    }

    for (const c of cars) drawGeom(UNIT_RECT, c.x, c.y, c.w, c.h, c.color);

    const flipY = player.faceDir;
    drawGeom(UNIT_TRI_UP, player.x, player.y, player.w, player.h * flipY, COLORS.player);
  }

  function loop(now) {
    const dt = Math.min(0.05, (now - last) / 1000 || 0);
    last = now;
    step(dt);
    draw();
    requestAnimationFrame(loop);
  }

  function initGL(canvas) {
    gl = canvas.getContext("webgl");
    if (!gl) { alert("WebGL vantar á þessum vafra."); return; }
    program = createProgram(VS_SRC, FS_SRC);
    gl.useProgram(program);
    aPosition = gl.getAttribLocation(program, "aPosition");
    uTranslate = gl.getUniformLocation(program, "uTranslate");
    uScale = gl.getUniformLocation(program, "uScale");
    uColor = gl.getUniformLocation(program, "uColor");
    vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.enableVertexAttribArray(aPosition);
    gl.vertexAttribPointer(aPosition, 2, gl.FLOAT, false, 0, 0);
    gl.clearColor(COLORS.sidewalk[0], COLORS.sidewalk[1], COLORS.sidewalk[2], COLORS.sidewalk[3]);
  }

  function init() {
    const canvas = document.getElementById("frogger");
    initGL(canvas);

    UI.scoreEl = document.getElementById("score");
    UI.livesEl = document.getElementById("lives");
    UI.btns.easy   = document.getElementById("easyButton");
    UI.btns.medium = document.getElementById("mediumButton");
    UI.btns.hard   = document.getElementById("hardButton");

    UI.btns.easy?.addEventListener("click",   () => applyDifficulty("easy"));
    UI.btns.medium?.addEventListener("click", () => applyDifficulty("medium"));
    UI.btns.hard?.addEventListener("click",   () => applyDifficulty("hard"));

    window.addEventListener("keydown", (e) => {
      if (["ArrowUp","ArrowDown","ArrowLeft","ArrowRight"].includes(e.key)) e.preventDefault();
      keys.add(e.key);
    });
    window.addEventListener("keyup", (e) => keys.delete(e.key));

    applyDifficulty("easy");
    last = performance.now();
    requestAnimationFrame(loop);
  }

  window.addEventListener("load", init);
})();
