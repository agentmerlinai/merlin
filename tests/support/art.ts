/* The art scene law. Art owns its internal composition, so the page overlap
   law skips [data-art]. This probe reads the declared contract instead: every
   marked part stays inside the scene canvas and clear of every marked focal
   occluder, in the still pose and across deterministic animation samples. */

import { ART_SCENE_MARKERS } from '../../packages/ui/contract.ts';

export interface ArtEscape {
  rule: 'art.escape';
  scene: string;
  part: string;
  over: { top: number; right: number; bottom: number; left: number };
}

export interface ArtOccluded {
  rule: 'art.occluded';
  scene: string;
  part: string;
  occluder: string;
  phase: number;
  overlap: { width: number; height: number; area: number };
}

export interface ArtUnnamed {
  rule: 'art.unnamed';
  scene: string;
  reason: string;
}

export interface ArtCopyEdge {
  rule: 'art.copy';
  scene: string;
  slot: string;
  side: 'start' | 'end';
  offset: number;
}

export type ArtViolation = ArtEscape | ArtOccluded | ArtUnnamed | ArtCopyEdge;
export interface ArtContext { page: string; viewport: string }

const MARKERS = JSON.stringify(ART_SCENE_MARKERS);

export const ART_SCENE_PROBE = `(() => {
  const MARKERS = ${MARKERS};
  const out = [];
  const visible = (el) => {
    const style = getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) return false;
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  };
  const rect = (el) => {
    const r = el.getBoundingClientRect();
    return { top: r.top, right: r.right, bottom: r.bottom, left: r.left, width: r.width, height: r.height };
  };
  const nameOf = (el, attr) => el.getAttribute(attr) || el.textContent?.trim().slice(0, 48) || el.tagName.toLowerCase();
  const within = (el, scene) => el.closest('[' + MARKERS.scene + ']') === scene;
  const outside = (part, box, scene) => {
    const over = {
      top: Math.max(0, scene.top - box.top),
      right: Math.max(0, box.right - scene.right),
      bottom: Math.max(0, box.bottom - scene.bottom),
      left: Math.max(0, scene.left - box.left),
    };
    return Math.max(over.top, over.right, over.bottom, over.left) > 1 ? over : null;
  };
  const intersection = (a, b) => {
    const width = Math.min(a.right, b.right) - Math.max(a.left, b.left);
    const height = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
    return width > 0.5 && height > 0.5 ? { width, height, area: width * height } : null;
  };
  for (const scene of document.querySelectorAll('[' + MARKERS.scene + ']')) {
    if (scene.parentElement?.closest('[' + MARKERS.scene + ']')) continue;
    if (!visible(scene)) continue;
    const label = scene.getAttribute('aria-label')?.trim() || '';
    const role = scene.getAttribute('role') || '';
    const named = (role === 'img' || role === 'group') && label.length > 0 && Boolean(scene.closest('figure'));
    if (!named) {
      out.push({ rule: 'art.unnamed', scene: label || scene.id || 'scene', reason: 'expects a figure, role img or group, and a non-empty aria-label' });
      continue;
    }
    const parts = [...scene.querySelectorAll('[' + MARKERS.part + ']')].filter((el) => within(el, scene) && visible(el));
    const occluders = [...scene.querySelectorAll('[' + MARKERS.occluder + ']')].filter((el) => within(el, scene) && visible(el));
    const sceneBox = rect(scene);
    const figure = scene.closest('figure');
    const copy = figure ? [...figure.querySelectorAll('[data-art-copy]')]
      .find((el) => el.closest('figure') === figure && visible(el)) : null;
    if (copy) {
      const style = getComputedStyle(scene);
      const contentLeft = sceneBox.left + (parseFloat(style.borderLeftWidth) || 0)
        + (parseFloat(style.paddingLeft) || 0);
      const contentRight = sceneBox.right - (parseFloat(style.borderRightWidth) || 0)
        - (parseFloat(style.paddingRight) || 0);
      for (const slot of [...copy.querySelectorAll('[data-art-slot]')].filter(visible)) {
        const box = slot.getBoundingClientRect();
        const start = box.left - contentLeft;
        const end = box.right - contentRight;
        const side = start < -1 ? 'start' : end > 1 ? 'end' : null;
        if (side) {
          out.push({
            rule: 'art.copy',
            scene: label.slice(0, 64),
            slot: slot.getAttribute('data-art-slot') || 'copy',
            side,
            offset: +(side === 'start' ? start : end).toFixed(1),
          });
        }
      }
    }
    const escapes = new Map();
    const occlusions = new Map();
    const measure = (phase) => {
      for (const part of parts) {
        const partBox = rect(part);
        const over = outside(part, partBox, sceneBox);
        if (over) {
          const name = nameOf(part, MARKERS.part);
          const previous = escapes.get(name);
          const worst = Math.max(over.top, over.right, over.bottom, over.left);
          if (!previous || worst > previous.worst) {
            escapes.set(name, { worst, over, phase });
          }
        }
        for (const occluder of occluders) {
          const hit = intersection(partBox, rect(occluder));
          if (!hit) continue;
          const partName = nameOf(part, MARKERS.part);
          const occluderName = nameOf(occluder, MARKERS.occluder);
          const key = partName + '|' + occluderName;
          const previous = occlusions.get(key);
          if (!previous || hit.area > previous.overlap.area) {
            occlusions.set(key, { part: partName, occluder: occluderName, phase, overlap: hit });
          }
        }
      }
    };
    measure(-1);
    const animations = scene.getAnimations({ subtree: true }).filter((animation) => {
      const timing = animation.effect?.getComputedTiming?.();
      const duration = Number(timing?.duration);
      return Number.isFinite(duration) && duration > 0;
    });
    if (animations.length > 0) {
      const saved = animations.map((animation) => ({ animation, currentTime: animation.currentTime, playState: animation.playState }));
      const horizon = Math.max(...animations.map((animation) => {
        const timing = animation.effect?.getComputedTiming?.();
        const duration = Number(timing?.duration) || 0;
        const iterations = Number(timing?.iterations);
        return Number.isFinite(iterations) ? duration * iterations : duration;
      }));
      try {
        for (const { animation } of saved) animation.pause();
        const steps = 36;
        for (let step = 0; step < steps; step += 1) {
          const time = (horizon * step) / steps;
          for (const { animation } of saved) animation.currentTime = time;
          measure(Math.round(time));
        }
      } finally {
        for (const { animation, currentTime, playState } of saved) {
          animation.currentTime = currentTime;
          if (playState === 'running') animation.play();
          else animation.pause();
        }
      }
    }
    const sceneName = label.slice(0, 64);
    for (const [part, found] of escapes) {
      out.push({ rule: 'art.escape', scene: sceneName, part, over: found.over });
    }
    for (const found of occlusions.values()) {
      out.push({ rule: 'art.occluded', scene: sceneName, ...found });
    }
  }
  return out;
})()`;

export function formatArtViolation(found: ArtViolation, at: ArtContext): string {
  const where = `${at.page} ${at.viewport}`;
  if (found.rule === 'art.unnamed') return `${where}: art scene "${found.scene}" is not named (${found.reason})`;
  if (found.rule === 'art.copy') {
    const distance = Math.abs(found.offset).toFixed(1);
    return found.side === 'start'
      ? `${where}: figure copy "${found.slot}" starts ${distance}px before its scene content box`
      : `${where}: figure copy "${found.slot}" extends ${distance}px past its scene content box`;
  }
  if (found.rule === 'art.escape') {
    const edges = (['top', 'right', 'bottom', 'left'] as const)
      .filter((edge) => found.over[edge] > 1)
      .map((edge) => `${edge} ${found.over[edge].toFixed(1)}px`)
      .join(', ');
    return `${where}: art part "${found.part}" leaves its scene (${edges})`;
  }
  return `${where}: art part "${found.part}" overlaps occluder "${found.occluder}" by ${found.overlap.width.toFixed(1)}x${found.overlap.height.toFixed(1)}px at phase ${String(found.phase)}ms`;
}
