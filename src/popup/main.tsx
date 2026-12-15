import React, { useEffect } from 'react'
import ReactDOM from 'react-dom/client'
import Application from './App'
import './index.css'
import '@/locales'
import { App, ConfigProvider } from 'antd'
import { usePrefsStore } from './stores/prefs'

function MainApp() {
  const prefs = usePrefsStore()

  useEffect(() => {
    prefs.initLanguage()
  }, [])

  return <ConfigProvider theme={prefs.getThemeConfig()} direction={prefs.language === 'ar-EG' ? 'rtl' : 'ltr'}>
    <App>
      <Application />
    </App>
  </ConfigProvider>
}

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <MainApp />
  </React.StrictMode>,
)
