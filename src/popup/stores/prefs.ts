import i18n from "@/locales"
import { theme, type ThemeConfig } from "antd"
import { create } from "zustand"
import { persist, createJSONStorage } from 'zustand/middleware'

type Theme = LocalStorageConfig['prefs']['theme']

type State = {
  theme: Theme
  language: string,
}

type Actions = {
  setTheme: (theme: Theme) => void
  getThemeConfig: () => ThemeConfig

  initLanguage: () => void
  setLanguage: (language: string) => void
}

/**
 * 获取当前系统是否黑暗模式
 */
const isDarkTheme = () => {
  return window.matchMedia("(prefers-color-scheme: dark)").matches
}

const getThemeName = (theme: string) => {
  if (theme === 'system') {
    return isDarkTheme() ? 'dark' : 'light'
  } else {
    return theme
  }
}

export const usePrefsStore = create<State & Actions>()(
  persist((set, get) => {

    /**
     * 获取支持的语言
     */
    const getLanguage = (lang?: string) => {
      if (lang?.startsWith('zh')) {
        return 'zh-CN';
      } else if (lang?.startsWith('ko')) {
        return 'ko-KR';
      } else if (lang?.startsWith('ar')) {
        return 'ar-EG';
      } else {
        return 'en-US';
      }
    }

    /**
     * 同步页面语言与文字方向
     */
    const applyLanguage = (lang: string) => {
      document.documentElement.lang = lang
      document.documentElement.dir = lang === 'ar-EG' ? 'rtl' : 'ltr'
    }

    const darkTheme: ThemeConfig = {
      cssVar: true,
      token: {
        borderRadius: 4,
        wireframe: false,
        // colorBgBase: "#4a4a4a",
        colorPrimary: "#3ddca6",
        colorInfo: "#3ddca6",
      },
      algorithm: theme.darkAlgorithm,
    }

    const lightTheme: ThemeConfig = {
      cssVar: true,
      token: {
        borderRadius: 4,
        wireframe: false,
        colorPrimary: "#1fc18a",
        colorInfo: "#1fc18a",
      },
    }

    return {
      theme: 'system',
      language: getLanguage(navigator.language),

      getThemeName: (theme?: string) => {
        const t = theme ?? get().theme;
        if (t === 'system') {
          return isDarkTheme() ? 'dark' : 'light'
        } else {
          return t
        }
      },
      setTheme: (theme: Theme) => {
        set({ theme })
        const tn = getThemeName(theme)
        document.documentElement.setAttribute('data-theme', tn)
        document.documentElement.classList.toggle('dark', tn === 'dark')
      },
      getThemeConfig: () => {
        switch (get().theme) {
          case 'dark':
            return darkTheme
          case 'light':
            return lightTheme
          default:
            return isDarkTheme() ? darkTheme : lightTheme
        }
      },

      initLanguage: () => {
        const lang = getLanguage(get().language)
        i18n.changeLanguage(lang)
        applyLanguage(lang)
      },
      setLanguage: (language: string) => {
        const lang = getLanguage(language)
        i18n.changeLanguage(lang)
        applyLanguage(lang)
        set({ language: lang })
      },
    }
  }, {
    version: 1,
    name: "prefs",
    storage: createJSONStorage(() => localStorage),
    partialize: (s) => ({
      theme: s.theme,
      language: s.language,
    }) as any,
    onRehydrateStorage: () => (state) => {
      if (!state) return;
      const tn = getThemeName(state.theme)
      document.documentElement.setAttribute('data-theme', tn)
      document.documentElement.classList.toggle('dark', tn === 'dark')
    }
  })
)