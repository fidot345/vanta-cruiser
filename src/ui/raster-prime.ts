const SVG = 'http://www.w3.org/2000/svg';

export interface RasterPrime {
  dispose: () => void;
}

/**
 * Paints, unseen, the kinds of drawing the overlay of the scroll scene brings that the page
 * has not drawn before: the radial gradient of the parts list's shade, with edges between
 * pixels and aligned to them, and a stroked leader line. The browser builds the GPU
 * pipeline of each kind the first time it rasterizes one; built on the first scroll, they
 * held a frame for up to 390 ms (the gradient) and about 100 ms (the stroke). Here they
 * are built while the loader is up: drawn over it in its own black, they leave the screen
 * as it is. Removed once the scene has loaded.
 */
export function createRasterPrime(parent: HTMLElement): RasterPrime {
  const root = document.createElement('div');
  root.className = 'raster-prime';
  root.setAttribute('aria-hidden', 'true');
  for (const variant of ['aligned', 'between']) {
    const shade = document.createElement('div');
    shade.className = `raster-prime__shade raster-prime__shade--${variant}`;
    root.appendChild(shade);
  }
  const svg = document.createElementNS(SVG, 'svg');
  svg.classList.add('raster-prime__line');
  const line = document.createElementNS(SVG, 'polyline');
  /* A diagonal and a horizontal leg, as a callout's leader line. */
  line.setAttribute('points', '1,1 9,9 19,9');
  svg.appendChild(line);
  root.appendChild(svg);
  parent.appendChild(root);
  return {
    dispose: () => {
      root.remove();
    },
  };
}
