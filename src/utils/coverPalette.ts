export const getCoverPalette = (seed: string): string[] => {
  let hash = 0
  for (let i = 0; i < seed.length; i++) hash = (hash * 31 + seed.charCodeAt(i)) % 360
  return Array.from({ length: 5 }, (_, index) => {
    const hue = (hash + index * 43) % 360
    return `hsl(${hue}, 42%, ${index % 2 == 0 ? 48 : 60}%)`
  })
}
