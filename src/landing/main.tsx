import React from 'react'
import { createRoot } from 'react-dom/client'
import 'pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css'
import '../theme.css'
import './landing.css'
import Landing from './Landing'

// 대문은 지도(maplibre)·기준망 자료를 불러오지 않는다(#63).
createRoot(document.getElementById('root')!).render(<React.StrictMode><Landing /></React.StrictMode>)
