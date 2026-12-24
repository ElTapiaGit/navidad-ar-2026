export interface ChristmasAssets {
  santaHat: HTMLImageElement
  reindeer: HTMLImageElement
  redNose: HTMLImageElement
  elfHat: HTMLImageElement
  grinchHair: HTMLImageElement
  grinchBrows: HTMLImageElement
  tree: HTMLImageElement
}

const ASSET_URLS: Record<keyof ChristmasAssets, string> = {
  santaHat: '/assets/santa-hat.png',
  reindeer: '/assets/reindeer.png',
  redNose: '/assets/red-nose.png',
  elfHat: '/assets/elf-hat.png',
  grinchHair: '/assets/grinch-hair.png',
  grinchBrows: '/assets/grinch-brows.png',
  tree: '/assets/tree.png',
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => resolve(img)
    img.onerror = () => resolve(img)
    img.src = src
  })
}

let cachedAssetsPromise: Promise<ChristmasAssets> | null = null

/**
 * Preloads all transparent PNG accessories and corner tree from `/assets/`.
 */
export function loadChristmasAssets(): Promise<ChristmasAssets> {
  if (!cachedAssetsPromise) {
    const entries = Object.entries(ASSET_URLS) as Array<[keyof ChristmasAssets, string]>
    cachedAssetsPromise = Promise.all(
      entries.map(async ([key, url]) => [key, await loadImage(url)] as const)
    ).then((loaded) => {
      const result = {} as ChristmasAssets
      for (const [key, img] of loaded) {
        result[key] = img
      }
      return result
    })
  }
  return cachedAssetsPromise
}

export function isImageReady(img: HTMLImageElement | undefined): img is HTMLImageElement {
  return Boolean(img && img.complete && img.naturalWidth > 0 && img.naturalHeight > 0)
}
