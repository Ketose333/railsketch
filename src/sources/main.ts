import 'pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css'
import '../theme.css'
import './sources.css'
import { loadTheme, saveTheme, type Theme } from '../lib/theme'

/** 출처 페이지는 정적 HTML이다. 대문·편집기와 같은 테마 저장값을 쓰는 전환 버튼만 붙인다(#63). */
export function bindThemeToggle(button: HTMLButtonElement | null, root: HTMLElement = document.documentElement) {
  if (!button) return
  const apply = (theme: Theme) => {
    root.dataset.theme = theme
    const next = theme === 'dark' ? '라이트 모드로 전환' : '다크 모드로 전환'
    button.setAttribute('aria-label', next)
    button.title = theme === 'dark' ? '라이트 모드' : '다크 모드'
  }
  apply(loadTheme())
  button.addEventListener('click', () => {
    const theme: Theme = root.dataset.theme === 'light' ? 'dark' : 'light'
    saveTheme(theme)
    apply(theme)
  })
}

bindThemeToggle(document.getElementById('theme-toggle') as HTMLButtonElement | null)
