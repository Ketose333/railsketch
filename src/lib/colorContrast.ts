/** #RRGGBB 채움 위에서 대비가 더 큰 흑색 또는 백색 글자를 선택한다. */
export function contrastTextColor(color: string): '#000000' | '#ffffff' {
    const channels = [1, 3, 5].map(start => {
      return srgb <= .04045 ? srgb / 12.92 : ((srgb + .055) / 1.055) ** 2.4
    })
}
