import { describe, expect, it } from 'vitest';
import { isDesktopCapable, isSoftwareRenderer, isTouchOnly, readWebGL2Support } from './device.ts';

const laptop = { viewportWidth: 1440, maxTouchPoints: 0, hasFinePointer: true };

describe('desktop gate', () => {
  it('allows a laptop or PC', () => {
    expect(isDesktopCapable(laptop)).toBe(true);
  });

  it('allows a touch-screen laptop that also has a trackpad', () => {
    expect(isDesktopCapable({ ...laptop, maxTouchPoints: 10 })).toBe(true);
  });

  it('blocks viewports narrower than 1024px', () => {
    expect(isDesktopCapable({ ...laptop, viewportWidth: 1023 })).toBe(false);
    expect(isDesktopCapable({ ...laptop, viewportWidth: 1024 })).toBe(true);
  });

  it('blocks touch-only devices even when wide', () => {
    const tablet = { viewportWidth: 1366, maxTouchPoints: 5, hasFinePointer: false };
    expect(isTouchOnly(tablet)).toBe(true);
    expect(isDesktopCapable(tablet)).toBe(false);
  });
});

const SOFTWARE = [
  'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)',
  'Google SwiftShader',
  'ANGLE (Microsoft, Microsoft Basic Render Driver (0x0000008C) Direct3D11 vs_5_0 ps_5_0, D3D11)',
  'ANGLE (Mesa, llvmpipe (LLVM 15.0.7, 256 bits), OpenGL 4.5)',
  'llvmpipe, or similar',
  'softpipe',
  'Software Rasterizer',
  'Apple Software Renderer',
];

/** Cards the scene has to start on, the weakest and the virtual ones among them. */
const HARDWARE = [
  'ANGLE (NVIDIA, NVIDIA GeForce GTX 1050 Ti (0x00001C82) Direct3D11 vs_5_0 ps_5_0, D3D11)',
  'ANGLE (Intel, Intel(R) HD Graphics 3000 Direct3D11 vs_4_1 ps_4_1, D3D11)',
  'ANGLE (Intel, Intel(R) HD Graphics 400 (0x000022B1) Direct3D11 vs_5_0 ps_5_0, D3D11)',
  'ANGLE (Intel, Intel(R) UHD Graphics 620 (0x00003EA0) Direct3D11 vs_5_0 ps_5_0, D3D11)',
  'ANGLE (AMD, AMD Radeon(TM) R2 Graphics (0x00009853) Direct3D11 vs_5_0 ps_5_0, D3D11)',
  'ANGLE (AMD, AMD Radeon RX 580 Series (radeonsi, polaris10, LLVM 15.0.7, DRM 3.49), OpenGL 4.6)',
  'ANGLE (Qualcomm, Snapdragon(R) X Elite - Qualcomm(R) Adreno(TM) GPU Direct3D11 vs_5_0 ps_5_0, D3D11)',
  'ANGLE (VMware, VMware SVGA 3D (0x00000405) Direct3D11 vs_5_0 ps_5_0, D3D11)',
  'ANGLE (Apple, ANGLE Metal Renderer: Apple M1, Unspecified Version)',
  'Mesa Intel(R) HD Graphics 520 (SKL GT2)',
  'Intel(R) HD Graphics, or similar',
  'Apple GPU',
  /* A browser that hides the name. */
  'Mozilla',
  'WebKit WebGL',
];

/** A document whose canvas gives a context with this renderer, or none. */
function documentWith(renderer: { plain: string; unmasked?: string } | null) {
  const RENDERER = 0x1f01;
  const UNMASKED_RENDERER_WEBGL = 0x9246;
  const asked: string[] = [];
  const released = { count: 0 };
  const gl = {
    RENDERER,
    getParameter: (name: number) =>
      name === UNMASKED_RENDERER_WEBGL ? renderer?.unmasked : renderer?.plain,
    getExtension: (name: string) => {
      asked.push(name);
      if (name === 'WEBGL_lose_context') {
        return { loseContext: () => (released.count += 1) };
      }
      return renderer?.unmasked === undefined ? null : { UNMASKED_RENDERER_WEBGL };
    },
  };
  const doc = {
    createElement: () => ({ getContext: () => (renderer === null ? null : gl) }),
  } as unknown as Document;
  return { doc, asked, released };
}

describe('WebGL 2 and the graphics card behind it', () => {
  it('knows the renderers that work without a card', () => {
    for (const name of SOFTWARE) {
      expect(isSoftwareRenderer(name), name).toBe(true);
    }
  });

  it('takes no real card for one of them, however weak', () => {
    for (const name of HARDWARE) {
      expect(isSoftwareRenderer(name), name).toBe(false);
    }
  });

  it('reads the real name behind the one Chromium and Safari give', () => {
    for (const [names, support] of [
      [SOFTWARE, 'software'],
      [HARDWARE, 'hardware'],
    ] as const) {
      for (const unmasked of names) {
        const { doc, released } = documentWith({ plain: 'WebKit WebGL', unmasked });
        expect(readWebGL2Support(doc), unmasked).toBe(support);
        expect(released.count).toBe(1);
      }
    }
  });

  it('takes the name Firefox gives without the extension it warns about', () => {
    const software = documentWith({ plain: 'llvmpipe, or similar' });
    expect(readWebGL2Support(software.doc)).toBe('software');
    const card = documentWith({ plain: 'Intel(R) HD Graphics, or similar' });
    expect(readWebGL2Support(card.doc)).toBe('hardware');
    expect([...software.asked, ...card.asked]).not.toContain('WEBGL_debug_renderer_info');
  });

  it('starts the scene when the browser hides the name', () => {
    expect(readWebGL2Support(documentWith({ plain: 'WebKit WebGL' }).doc)).toBe('hardware');
  });

  it('tells a browser without WebGL 2', () => {
    expect(readWebGL2Support(documentWith(null).doc)).toBe('none');
    const broken = {
      createElement: () => ({
        getContext: () => {
          throw new Error('blocked');
        },
      }),
    } as unknown as Document;
    expect(readWebGL2Support(broken)).toBe('none');
  });
});
