/** #RRGGBB 채움 위에서 대비가 더 큰 흑색 또는 백색 글자를 선택한다. */
export function contrastTextColor(color: string): '#000000' | '#ffffff' {
  const luminance = (value: string) => {
    const channels = [1, 3, 5].map(start => {
      const srgb = parseInt(value.slice(start, start + 2), 16) / 255
      return srgb <= .04045 ? srgb / 12.92 : ((srgb + .055) / 1.055) ** 2.4
    })
    return channels[0] * .2126 + channels[1] * .7152 + channels[2] * .0722
  }
  const light = luminance(color)
  return (light + .05) / .05 >= 1.05 / (light + .05) ? '#000000' : '#ffffff'
}
export function contrastRatio(foreground: string, background: string): number {
  const luminance = (value: string) => {
    const channels = [1, 3, 5].map(start => {
      const srgb = parseInt(value.slice(start, start + 2), 16) / 255
      return srgb <= .04045 ? srgb / 12.92 : ((srgb + .055) / 1.055) ** 2.4
    })
    return channels[0] * .2126 + channels[1] * .7152 + channels[2] * .0722
  }
  const [lighter, darker] = [luminance(foreground), luminance(background)].sort((a, b) => b - a)
  return (lighter + .05) / (darker + .05)
}
