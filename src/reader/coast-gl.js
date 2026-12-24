import {
  bedFragment,
  causticFragment,
  causticVertex,
  coastFragment,
  flowFragment,
  foamFragment,
  patternFragment,
  rippleFragment,
  screenVertex,
  surfaceFragment,
} from './coast-shaders.js';
import {
  createGusts,
  createRandom,
  createSwell,
  rippleSpectrum,
  shoreFrame,
  waveSlots,
} from './coast-waves.js';

const cell = 4;
const flowSize = [(shoreFrame.land - shoreFrame.sea) / cell, shoreFrame.length / cell];
const foamSize = flowSize.map((side) => side * 2);
// 640 × 1296 photograph pixels and a margin of 32, at half resolution.
const mapSize = [704, 1360],
  rippleSize = mapSize.map((side) => side / 2);
const patternSize = 1024;
// Solver step. The fastest signal, 330 px/s of flow, stays below one cell per step.
export const flowStep = 1 / 180;
// Seconds one set of lace offsets lives before it restarts, invisible at that moment.
const laceLife = 3.8;

// Corners of the 4 px mesh that carries light to the bed, sea side only.
export function causticMesh() {
  const columns = mapSize[0] / 4 + 1,
    rows = mapSize[1] / 4 + 1,
    [nx, ny] = shoreFrame.landward,
    indices = [];
  for (let y = 0; y < rows - 1; y++) {
    for (let x = 0; x < columns - 1; x++) {
      if ((x * 4 - 32 - shoreFrame.origin[0]) * nx + (y * 4 - 32) * ny > 110) break;
      const at = y * columns + x;
      indices.push(at, at + 1, at + columns, at + 1, at + columns + 1, at + columns);
    }
  }
  return { grid: [columns, rows], indices: new Uint32Array(indices) };
}

export function createCoastRenderer(images, weather, onLoss, seed = Date.now()) {
  const canvas = document.createElement('canvas');
  canvas.className = 'scene-surf';
  canvas.setAttribute('aria-hidden', 'true');
  const gl = canvas.getContext('webgl2', {
    alpha: true,
    premultipliedAlpha: true,
    depth: false,
    stencil: false,
    antialias: false,
    powerPreference: 'low-power',
  });
  if (!gl) throw new Error('WebGL 2 tidak tersedia.');

  const programs = [],
    textures = [],
    targets = [];
  let mesh = null;

  function destroy() {
    canvas.removeEventListener('webglcontextlost', onLoss);
    canvas.remove();
    if (gl.isContextLost()) return;
    for (const target of targets) gl.deleteFramebuffer(target);
    for (const texture of textures) gl.deleteTexture(texture);
    gl.deleteBuffer(mesh);
    gl.useProgram(null);
    for (const program of programs) gl.deleteProgram(program);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  }

  function createProgram(vertex, fragment, samplers = []) {
    const program = gl.createProgram();
    programs.push(program);
    for (const [type, source] of [
      [gl.VERTEX_SHADER, vertex],
      [gl.FRAGMENT_SHADER, fragment],
    ]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
      gl.deleteShader(shader);
    }
    gl.linkProgram(program);
    return { program, samplers };
  }

  // Checking the status only after every link lets the driver compile them side by side.
  function finish(entry) {
    const { program, samplers } = entry;
    if (!gl.getProgramParameter(program, gl.LINK_STATUS))
      throw new Error(
        (gl.getAttachedShaders(program) || [])
          .map((shader) => gl.getShaderInfoLog(shader))
          .concat(gl.getProgramInfoLog(program))
          .join('\n'),
      );
    const uniforms = {};
    const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < count; i++) {
      const name = gl.getActiveUniform(program, i).name.replace('[0]', '');
      uniforms[name] = gl.getUniformLocation(program, name);
    }
    entry.at = uniforms;
    gl.useProgram(program);
    samplers.forEach((name, unit) => gl.uniform1i(uniforms[name], unit));
    if (uniforms.span)
      gl.uniform4f(
        uniforms.span,
        shoreFrame.sea,
        shoreFrame.top,
        shoreFrame.land - shoreFrame.sea,
        shoreFrame.length,
      );
    if (uniforms.axes) gl.uniform4f(uniforms.axes, ...shoreFrame.origin, ...shoreFrame.landward);
    if (uniforms.gravity) gl.uniform1f(uniforms.gravity, weather.gravity);
    if (uniforms.cell) gl.uniform1f(uniforms.cell, cell);
  }

  function createTexture([width, height], format, { filter = gl.LINEAR, wrap, levels = 1 } = {}) {
    const texture = gl.createTexture();
    textures.push(texture);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texStorage2D(gl.TEXTURE_2D, levels, format, width, height);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap ?? gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap ?? gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(
      gl.TEXTURE_2D,
      gl.TEXTURE_MIN_FILTER,
      levels > 1 ? gl.LINEAR_MIPMAP_LINEAR : filter,
    );
    return texture;
  }

  function createTarget(size, ...attachments) {
    const buffer = gl.createFramebuffer();
    targets.push(buffer);
    gl.bindFramebuffer(gl.FRAMEBUFFER, buffer);
    attachments.forEach((texture, i) =>
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, texture, 0),
    );
    gl.drawBuffers(attachments.map((_, i) => gl.COLOR_ATTACHMENT0 + i));
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
      throw new Error('Penyangga pesisir tidak didukung.');
    return { buffer, size };
  }

  function use(entry, target, ...inputs) {
    gl.useProgram(entry.program);
    inputs.forEach((texture, unit) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, texture);
    });
    gl.bindFramebuffer(gl.FRAMEBUFFER, target ? target.buffer : null);
    if (target) gl.viewport(0, 0, target.size[0], target.size[1]);
    else gl.viewport(0, 0, canvas.width, canvas.height);
  }
  const fill = () => gl.drawArrays(gl.TRIANGLES, 0, 3);

  // Everything past compiling. Runs once, on the first draw.
  function prepare({ pattern, bed, flow, surface, foam, ripple, caustic, coast }) {
    // The bed is the dry sand of the photograph itself, so its grain never moves.
    const scratch = new OffscreenCanvas(640, 1296).getContext('2d');
    scratch.drawImage(images.base, 0, 0, 2560, 1440);
    const sandMap = createTexture([640, 1296], gl.RGBA8, { wrap: gl.MIRRORED_REPEAT });
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, scratch.canvas);

    const patternMap = createTexture([patternSize, patternSize], gl.RGBA8, {
        wrap: gl.REPEAT,
        levels: 8,
      }),
      states = [0, 1, 2].map(() => createTexture(flowSize, gl.RGBA32F, { filter: gl.NEAREST })),
      surfaceMap = createTexture(flowSize, gl.RGBA16F),
      matter = [0, 1].map(() => createTexture(foamSize, gl.RGBA16F)),
      carried = [0, 1].map(() => createTexture(foamSize, gl.RGBA16F)),
      rippleMap = createTexture(rippleSize, gl.RGBA16F),
      causticMap = createTexture(rippleSize, gl.RGBA16F);
    const stateTargets = states.map((texture) => createTarget(flowSize, texture)),
      surfaceTarget = createTarget(flowSize, surfaceMap),
      foamTargets = [0, 1].map((i) => createTarget(foamSize, matter[i], carried[i])),
      rippleTarget = createTarget(rippleSize, rippleMap),
      causticTarget = createTarget(rippleSize, causticMap);

    use(pattern, createTarget([patternSize, patternSize], patternMap));
    fill();
    gl.bindTexture(gl.TEXTURE_2D, patternMap);
    gl.generateMipmap(gl.TEXTURE_2D);

    const random = createRandom(seed),
      swell = createSwell(weather, random),
      gusts = createGusts(weather, random),
      spectrum = rippleSpectrum(weather, random),
      shape = new Float32Array(waveSlots * 4),
      bends = new Float32Array(waveSlots * 2),
      gust = new Float32Array(3),
      { grid, indices } = causticMesh();
    mesh = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);

    gl.useProgram(flow.program);
    gl.uniform1f(flow.at.dt, flowStep);
    gl.useProgram(ripple.program);
    gl.uniform4fv(ripple.at.sines, spectrum.waves);
    gl.uniform2fv(ripple.at.sizes, spectrum.sizes);
    gl.useProgram(caustic.program);
    gl.uniform2i(caustic.at.grid, grid[0], grid[1]);
    gl.uniform2f(caustic.at.pixel, 2, 2);
    gl.useProgram(foam.program);
    gl.uniform1f(foam.at.drying, weather.drying);

    let current = 0,
      foamed = 0,
      steps = 0,
      time = 0;

    function copySurface() {
      use(surface, surfaceTarget, states[current]);
      fill();
    }
    use(bed, stateTargets[0]);
    fill();
    copySurface();
    use(foam, foamTargets[0], surfaceMap, matter[1], carried[1], patternMap);
    gl.uniform1f(foam.at.begin, 1);
    fill();
    gl.uniform1f(foam.at.begin, 0);

    // Fixed solver steps. The remainder waits for the next frame.
    function advance(seconds) {
      const count = Math.min(24, Math.floor((seconds - steps * flowStep) / flowStep + 1e-6));
      if (count < 1) return;
      swell.fill(time, shape, bends);
      use(flow, null);
      gl.uniform4fv(flow.at.waves, shape);
      gl.uniform2fv(flow.at.bends, bends);
      for (let i = 0; i < count; i++) {
        steps++;
        gl.uniform1f(flow.at.time, steps * flowStep);
        gl.uniform1i(flow.at.stage, 0);
        use(flow, stateTargets[2], states[current], states[current]);
        fill();
        gl.uniform1i(flow.at.stage, 1);
        use(flow, stateTargets[1 - current], states[2], states[current]);
        fill();
        current = 1 - current;
      }
      const before = time,
        elapsed = count * flowStep;
      time = steps * flowStep;
      copySurface();

      const restarted = (shift) =>
        Math.floor(time / laceLife + shift) > Math.floor(before / laceLife + shift) ? 0 : 1;
      use(foam, foamTargets[1 - foamed], surfaceMap, matter[foamed], carried[foamed], patternMap);
      gl.uniform1f(foam.at.dt, elapsed);
      gl.uniform1f(foam.at.time, time);
      gl.uniform2f(foam.at.renew, restarted(0), restarted(0.5));
      fill();
      foamed = 1 - foamed;
    }

    function light() {
      gusts.fill(time, gust);
      use(ripple, rippleTarget, surfaceMap, patternMap);
      gl.uniform1f(ripple.at.time, time);
      gl.uniform3fv(ripple.at.gust, gust);
      fill();

      use(caustic, causticTarget, surfaceMap, rippleMap);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.drawElements(gl.TRIANGLES, indices.length, gl.UNSIGNED_INT, 0);
      gl.disable(gl.BLEND);
    }

    if (gl.getError() !== gl.NO_ERROR) throw new Error('Tekstur pesisir gagal dimuat.');
    return {
      draw(width, height, seconds) {
        const resized = width !== canvas.width || height !== canvas.height;
        if (resized) {
          canvas.width = width;
          canvas.height = height;
        }
        advance(seconds);
        light();
        use(
          coast,
          null,
          sandMap,
          surfaceMap,
          matter[foamed],
          carried[foamed],
          rippleMap,
          causticMap,
          patternMap,
        );
        const cycle = (time / laceLife) % 1;
        const first = 1 - Math.abs(2 * cycle - 1);
        gl.uniform1f(coast.at.time, time);
        gl.uniform2f(coast.at.phase, first, 1 - first);
        gl.uniform3fv(coast.at.gust, gust);
        fill();
        if (resized && gl.getError() !== gl.NO_ERROR) throw new Error('Render pesisir gagal.');
      },
      // For tests only. Reads the solver state back, never used while animating.
      inspect() {
        const [w, h] = flowSize,
          data = new Float32Array(w * h * 4);
        gl.bindFramebuffer(gl.FRAMEBUFFER, stateTargets[current].buffer);
        gl.readPixels(0, 0, w, h, gl.RGBA, gl.FLOAT, data);
        return { width: w, height: h, data };
      },
    };
  }

  canvas.addEventListener('webglcontextlost', onLoss);
  try {
    if (!gl.getExtension('EXT_color_buffer_float'))
      throw new Error('Tekstur presisi tinggi tidak tersedia.');
    const parallel = gl.getExtension('KHR_parallel_shader_compile');
    const passes = {
      pattern: createProgram(screenVertex, patternFragment),
      bed: createProgram(screenVertex, bedFragment),
      flow: createProgram(screenVertex, flowFragment, ['now', 'start']),
      surface: createProgram(screenVertex, surfaceFragment, ['now']),
      foam: createProgram(screenVertex, foamFragment, ['surface', 'before', 'carried', 'pattern']),
      ripple: createProgram(screenVertex, rippleFragment, ['surface', 'pattern']),
      caustic: createProgram(causticVertex, causticFragment, ['surface', 'ripple']),
      coast: createProgram(screenVertex, coastFragment, [
        'sand',
        'surface',
        'matter',
        'carried',
        'ripple',
        'caustic',
        'pattern',
      ]),
    };
    let scene = null;
    const prepared = () => {
      if (!scene) {
        Object.values(passes).forEach(finish);
        scene = prepare(passes);
      }
      return scene;
    };

    return {
      canvas,
      // Drawing earlier works too, but then the page waits for the compiler.
      ready: () =>
        !parallel ||
        programs.every((program) =>
          gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR),
        ),
      draw: (width, height, seconds) => prepared().draw(width, height, seconds),
      inspect: () => prepared().inspect(),
      destroy,
    };
  } catch (error) {
    destroy();
    throw error;
  }
}
