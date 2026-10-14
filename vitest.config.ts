import { defineConfig, mergeConfig } from 'vitest/config'
import viteConfig from './vite.config'

// SVG 글꼴 선택은 설치된 원본 CSS의 Unicode 범위를 사용한다. raw import를 빈 CSS mock으로 바꾸지 않는다.
export default mergeConfig(viteConfig, defineConfig({
  test: { css: { include: [/pretendardvariable-dynamic-subset\.css\?raw$/] } },
}))
