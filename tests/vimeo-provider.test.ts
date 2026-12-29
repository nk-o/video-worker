// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from 'vitest';

import VideoWorkerVimeo from '../src/providers/vimeo';
import type { VimeoNamespace, VimeoPlayerEvent, VimeoPlayerOptions } from '../src/types';

const testGlobal = globalThis as typeof globalThis & {
  Vimeo?: VimeoNamespace;
};

function createVimeoPlayerMock() {
  const state = {
    currentTime: 0,
    muted: false,
    paused: true,
    volume: 0.5,
    width: 800,
    height: 450,
  };
  const listeners: Record<string, (event: VimeoPlayerEvent) => void> = {};

  class Player {
    element: HTMLIFrameElement;

    options: VimeoPlayerOptions;

    constructor(element: HTMLIFrameElement, options: VimeoPlayerOptions) {
      this.element = element;
      this.options = options;
    }

    getCurrentTime(): Promise<number> {
      return Promise.resolve(state.currentTime);
    }

    getPaused(): Promise<boolean> {
      return Promise.resolve(state.paused);
    }

    getVideoHeight(): Promise<number> {
      return Promise.resolve(state.height);
    }

    getVideoWidth(): Promise<number> {
      return Promise.resolve(state.width);
    }

    getMuted(): Promise<boolean> {
      return Promise.resolve(state.muted);
    }

    getVolume(): Promise<number> {
      return Promise.resolve(state.volume);
    }

    on(event: string, callback: (event: VimeoPlayerEvent) => void): void {
      listeners[event] = callback;
    }

    pause(): Promise<void> {
      state.paused = true;
      return Promise.resolve();
    }

    play(): Promise<void> {
      state.paused = false;
      return Promise.resolve();
    }

    setCurrentTime(seconds: number): Promise<void> {
      state.currentTime = seconds;
      return Promise.resolve();
    }

    setVolume(volume: number): Promise<void> {
      state.volume = volume;
      state.muted = volume === 0;
      return Promise.resolve();
    }

    destroy(): Promise<void> {
      return Promise.resolve();
    }
  }

  return { Player, listeners, state };
}

describe('vimeo provider DOM coverage', () => {
  afterEach(() => {
    document.head.innerHTML = '';
    document.body.innerHTML = '';
    delete testGlobal.Vimeo;
    vi.restoreAllMocks();
  });

  it('returns the Vimeo thumbnail URL from oEmbed', async () => {
    const originalXMLHttpRequest = globalThis.XMLHttpRequest;

    class XMLHttpRequestMock {
      readyState = 0;

      status = 0;

      responseText = '';

      onreadystatechange: null | (() => void) = null;

      open(_method: string, _url: string): void {
        this.readyState = 1;
      }

      send(): void {
        this.status = 200;
        this.responseText = JSON.stringify({
          thumbnail_url: 'https://i.vimeocdn.com/video/test-thumb.jpg',
        });
        this.readyState = 4;

        if (this.onreadystatechange) {
          this.onreadystatechange();
        }
      }
    }

    vi.stubGlobal('XMLHttpRequest', XMLHttpRequestMock);

    try {
      const video = new VideoWorkerVimeo('https://vimeo.com/110138539');

      const thumbnail = await new Promise<string>((resolve) => {
        video.getImageURL(resolve);
      });

      expect(thumbnail).toBe('https://i.vimeocdn.com/video/test-thumb.jpg');
      expect(video.videoImage).toBe('https://i.vimeocdn.com/video/test-thumb.jpg');
      expect(video.imageRequest).toBeUndefined();
    } finally {
      vi.stubGlobal('XMLHttpRequest', originalXMLHttpRequest);
    }
  });

  it('creates an iframe with expected params, accessibility attributes and private hash', async () => {
    const { Player, state } = createVimeoPlayerMock();
    testGlobal.Vimeo = { Player: Player as unknown as VimeoNamespace['Player'] };

    const video = new VideoWorkerVimeo('https://player.vimeo.com/video/110138539?h=1a2b3c4d', {
      accessibilityHidden: true,
      autoplay: true,
      loop: true,
      mute: false,
      showControls: false,
      startTime: 4,
      volume: 30,
    });

    let element: HTMLIFrameElement | undefined;
    video.getVideo((node) => {
      element = node;
    });

    await Promise.resolve();

    expect(element).toBeInstanceOf(HTMLIFrameElement);
    expect(element?.id).toBe(video.playerID);
    expect(element?.getAttribute('tabindex')).toBe('-1');
    expect(element?.getAttribute('aria-hidden')).toBe('true');
    expect(element?.getAttribute('src')).toContain('h=1a2b3c4d');
    expect(element?.getAttribute('src')).toContain('controls=0');
    expect(element?.getAttribute('src')).toContain('background=1');
    // Chrome denies the autoplay permission to a cross-origin iframe without this, and Vimeo
    // then falls back to muted playback.
    expect(element?.getAttribute('allow')).toContain('autoplay');
    expect(state.volume).toBeCloseTo(0.3);
    expect(state.currentTime).toBe(4);
    expect(video.videoWidth).toBe(800);
    expect(video.videoHeight).toBe(450);
  });

  it('forwards vimeo player events and enforces endTime behavior', async () => {
    const { Player, listeners, state } = createVimeoPlayerMock();
    testGlobal.Vimeo = { Player: Player as unknown as VimeoNamespace['Player'] };

    const video = new VideoWorkerVimeo('https://vimeo.com/110138539', {
      endTime: 5,
      loop: false,
      startTime: 2,
    });
    const started = vi.fn();
    const play = vi.fn();
    const pause = vi.fn();
    const ended = vi.fn();
    const ready = vi.fn();
    const volumechange = vi.fn();
    const timeupdate = vi.fn();

    video.on('started', started);
    video.on('play', play);
    video.on('pause', pause);
    video.on('ended', ended);
    video.on('ready', ready);
    video.on('volumechange', volumechange);
    video.on('timeupdate', timeupdate);

    video.getVideo(() => {});
    await Promise.resolve();

    const playSpy = vi.spyOn(video, 'play');
    const pauseSpy = vi.spyOn(video, 'pause');

    listeners.loaded?.({ seconds: 0 });
    expect(ready).toHaveBeenCalled();

    listeners.play?.({ seconds: 0 });
    await Promise.resolve();
    expect(play).toHaveBeenCalled();
    expect(playSpy).toHaveBeenCalledWith(2);

    listeners.timeupdate?.({ seconds: 1 });
    expect(started).toHaveBeenCalled();
    expect(timeupdate).toHaveBeenCalled();

    state.volume = 0.5;
    listeners.volumechange?.({ seconds: 1 });
    await Promise.resolve();
    expect(volumechange).toHaveBeenCalled();
    expect(video.options.volume).toBe(50);

    listeners.timeupdate?.({ seconds: 5 });
    await Promise.resolve();
    expect(pauseSpy).toHaveBeenCalled();

    listeners.pause?.({ seconds: 5 });
    listeners.ended?.({ seconds: 5 });
    expect(pause).toHaveBeenCalled();
    expect(ended).toHaveBeenCalled();

    expect(state.paused).toBe(true);
  });

  it.each([
    [undefined, 'https://player.vimeo.com/video/110138539?'],
    ['https://vimeo.example.com', 'https://vimeo.example.com/video/110138539?'],
    ['https://vimeo.example.com/', 'https://vimeo.example.com/video/110138539?'],
    ['https:vimeo.example.com', 'https://vimeo.example.com/video/110138539?'],
    [' https://vimeo.example.com ', 'https://vimeo.example.com/video/110138539?'],
    [
      'https://vimeo.example.com/player/?a=1#b',
      'https://vimeo.example.com/player/video/110138539?',
    ],
  ])('builds the embed URL from vimeoHost %s', async (vimeoHost, expected) => {
    const { Player } = createVimeoPlayerMock();
    testGlobal.Vimeo = { Player: Player as unknown as VimeoNamespace['Player'] };

    const video = new VideoWorkerVimeo(
      'https://vimeo.com/110138539',
      vimeoHost ? { vimeoHost } : {}
    );

    let element: HTMLIFrameElement | undefined;
    video.getVideo((node) => {
      element = node;
    });

    await Promise.resolve();

    expect(element?.getAttribute('src')).toContain(expected);
  });

  it.each([
    ['http://player.vimeo.com'],
    ['//player.vimeo.com'],
    ['player.vimeo.com'],
    [''],
  ])('falls back to the default vimeoHost when the option is not https (%s)', async (vimeoHost) => {
    const { Player } = createVimeoPlayerMock();
    testGlobal.Vimeo = { Player: Player as unknown as VimeoNamespace['Player'] };

    const video = new VideoWorkerVimeo('https://vimeo.com/110138539', { vimeoHost });

    let element: HTMLIFrameElement | undefined;
    video.getVideo((node) => {
      element = node;
    });

    await Promise.resolve();

    const src = element?.getAttribute('src') ?? '';
    expect(src.startsWith('https://player.vimeo.com/video/110138539?')).toBe(true);
  });

  it('reports the mute state the player holds, not the one implied by the volume', async () => {
    const { Player, state } = createVimeoPlayerMock();
    testGlobal.Vimeo = { Player: Player as unknown as VimeoNamespace['Player'] };

    const video = new VideoWorkerVimeo('https://vimeo.com/110138539');
    video.getVideo(() => {});
    await Promise.resolve();

    // Chrome mutes a player it denied the autoplay permission and leaves the volume alone.
    state.muted = true;
    state.volume = 1;
    const forcedMute = await new Promise<boolean | null>((resolve) => {
      video.getMuted(resolve);
    });

    state.muted = false;
    const unmutedValue = await new Promise<boolean | null>((resolve) => {
      video.getMuted(resolve);
    });

    expect(forcedMute).toBe(true);
    expect(unmutedValue).toBe(false);
  });

  it('keeps mute and unmute in step with the reported mute state', async () => {
    const { Player } = createVimeoPlayerMock();
    testGlobal.Vimeo = { Player: Player as unknown as VimeoNamespace['Player'] };

    const video = new VideoWorkerVimeo('https://vimeo.com/110138539');
    video.getVideo(() => {});
    await Promise.resolve();

    video.mute();
    const afterMute = await new Promise<boolean | null>((resolve) => {
      video.getMuted(resolve);
    });

    video.unmute();
    const afterUnmute = await new Promise<boolean | null>((resolve) => {
      video.getMuted(resolve);
    });

    expect(afterMute).toBe(true);
    expect(afterUnmute).toBe(false);
  });

  it('falls back to the volume when the page supplies a player without getMuted', async () => {
    const { Player, state } = createVimeoPlayerMock();
    // player.js gained getMuted in 2.10.0, and a page may hand us an older one.
    Reflect.deleteProperty(Player.prototype, 'getMuted');
    testGlobal.Vimeo = { Player: Player as unknown as VimeoNamespace['Player'] };

    const video = new VideoWorkerVimeo('https://vimeo.com/110138539');
    video.getVideo(() => {});
    await Promise.resolve();

    state.volume = 0;
    const mutedValue = await new Promise<boolean | null>((resolve) => {
      video.getMuted(resolve);
    });

    state.volume = 0.25;
    const unmutedValue = await new Promise<boolean | null>((resolve) => {
      video.getMuted(resolve);
    });

    expect(mutedValue).toBe(true);
    expect(unmutedValue).toBe(false);
  });
});
