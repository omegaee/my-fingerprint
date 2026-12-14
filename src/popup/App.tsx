import { Badge, Button, Divider, Layout, Popconfirm, Tabs, type TabsProps, Typography, message } from "antd"
import { useEffect, useMemo, useState } from "react"
import { useTranslation } from "react-i18next"

import {
  GithubOutlined,
} from '@ant-design/icons';

import FConfig from "./config"
import { compareVersions, tryUrl, existParentDomain, selectParentDomains } from "@/utils/base"
import { useStorageStore } from "./stores/storage";
import MoreView from "./more";
import { sendToBackground } from "@/utils/message";
import { NoticePanel } from "./record";
import PoliciesView from "./policies";

import { logManager } from '@/utils/log';
import { IpModulePanel } from "./ip";

function Application() {
  const [t, i18n] = useTranslation()
  const [tab, setTab] = useState<chrome.tabs.Tab>()
  const [hostname, setHostname] = useState<string>()
  const [domainMode, setDomainMode] = useState<'none' | 'self' | 'sub'>('none')
  const [hasNewVersion, setHasNewVersion] = useState(false)
  const [hasAllUrlsPermission, setHasAllUrlsPermission] = useState<boolean | null>(null)
  const [requestingAllUrls, setRequestingAllUrls] = useState(false)

  const [messageApi, contextHolder] = message.useMessage();

  const manifest = useMemo<chrome.runtime.Manifest>(() => chrome.runtime.getManifest(), [])

  const { version, config, policies, loadStorage, saveConfig, savePolicies } = useStorageStore()

  const isShowConfigBadge = !config?.action.fastInject;
  const policyMode = policies?.isBlacklistMode ? 'blacklist' : 'whitelist';

  // Treat the extension as disabled until the required host permission is confirmed.
  const isExtensionEnabled = hasAllUrlsPermission === true && config?.enable === true;

  useEffect(() => {
    loadStorage();
  }, [])

  // A required host permission can still be withheld by browser site-access
  // settings. Check it whenever the popup opens.
  useEffect(() => {
    void chrome.permissions.contains({ origins: ['<all_urls>'] })
      .then(setHasAllUrlsPermission)
      .catch((e) => {
        setHasAllUrlsPermission(false)
      })
  }, [])

  // Do not leave the extension logically enabled while it cannot access sites.
  useEffect(() => {
    if (hasAllUrlsPermission !== false || !config?.enable) return;
    config.enable = false
    saveConfig()
  }, [hasAllUrlsPermission, config?.enable, saveConfig])

  const switchEnable = () => {
    if (!config || hasAllUrlsPermission === null || requestingAllUrls) return;

    // With permission available, the existing switch behaves as before.
    if (hasAllUrlsPermission) {
      config.enable = !config.enable
      saveConfig()
      return
    }

    // Missing host permission: request it directly from this button click,
    // before awaiting anything, to preserve the browser's user gesture.
    let request: Promise<boolean>
    try {
      request = chrome.permissions.request({ origins: ['<all_urls>'] })
    } catch (e) {
      messageApi.error(t('tip.permission.all-sites-denied'))
      return
    }

    setRequestingAllUrls(true)
    void request
      .then(async () => {
        const hasAccess = await chrome.permissions.contains({ origins: ['<all_urls>'] })
        setHasAllUrlsPermission(hasAccess)

        if (hasAccess) {
          config.enable = true
          saveConfig()
        } else {
          config.enable = false
          saveConfig()
          messageApi.warning(t('tip.permission.all-sites-denied'))
        }
      })
      .catch((e) => {
        setHasAllUrlsPermission(false)
        config.enable = false
        saveConfig()
        messageApi.error(t('tip.permission.all-sites-denied'))
      })
      .finally(() => setRequestingAllUrls(false))
  }

  useEffect(() => {
    const level = config?.prefs?.logLevel;
    if (level) {
      logManager.setLevel(level);
    }
  }, [config?.prefs?.logLevel])

  useEffect(() => {
    chrome.tabs.query({ active: true, currentWindow: true }).then(tabs => {
      const tab = tabs[0]
      setTab(tab)
      if (!tab || !tab.url || !tab.id) return;
      const _url = tryUrl(tab.url)
      if (_url && (_url.protocol === 'http:' || _url.protocol === 'https:')) {
        /* 允许白名单 */
        setHostname(_url.hostname)
      }
    })
    sendToBackground({ type: 'version.latest' }).then((version) => {
      if (!version) return
      setHasNewVersion(compareVersions(manifest.version, version) === -1)
    })
  }, [])

  const siteList = useMemo(() => {
    if (!policies) return [];
    return policies.isBlacklistMode ? policies.blacklist : policies.whitelist
  }, [version, policies])

  useEffect(() => {
    if (!policies || !hostname) return;

    if (siteList.includes(hostname)) {
      setDomainMode('self')
    } else if (existParentDomain(siteList, hostname)) {
      setDomainMode('sub')
    } else {
      setDomainMode('none')
    }
  }, [version, policies, hostname])

  const switchSiteList = () => {
    if (!policies || !hostname) return;

    if (domainMode === 'none') {
      /* 添加名单 */
      siteList.push(hostname)
      setDomainMode('self')
    } else if (domainMode === 'self') {
      /* 移除自身 */
      const idx = siteList.indexOf(hostname);
      if (idx !== -1) {
        siteList.splice(idx, 1);
      }
      setDomainMode('none')
    } else if (domainMode === 'sub') {
      /* 移除父域名 */
      const domains = selectParentDomains(siteList, hostname)
      for (const domain of domains) {
        const idx = siteList.indexOf(domain);
        if (idx !== -1) {
          siteList.splice(idx, 1);
        }
      }
      setDomainMode('none')
    }

    savePolicies()
  }

  const tabItems = useMemo<TabsProps['items']>(() => {
    return [
      {
        label: t('e.record'),
        children: <NoticePanel tab={tab} />,
      },
      {
        label: <Badge dot={isShowConfigBadge}>{t('e.config')}</Badge>,
        children: <FConfig />,
      },
      {
        label: t('e.policies'),
        children: <PoliciesView msgApi={messageApi} />,
      },
      {
        label: t('e.ip-module'),
        children: <IpModulePanel />,
      },
      {
        label: t('e.more'),
        children: <MoreView />,
      },
    ].map((item, index) => ({ ...item, key: String(index) }))
  }, [i18n.language, tab, isShowConfigBadge])

  return (
    <Layout className="overflow-y-auto no-scrollbar p-2 w-80 flex flex-col">
      {contextHolder}

      <section className='relative'>
        <Typography.Text className="relative flex justify-center text-xl font-black">
          My Fingerprint
        </Typography.Text>
        <Badge dot={hasNewVersion} offset={[-2, 2]} style={{ width: '8px', height: '8px' }} className="absolute left-0 top-0 cursor-pointer">
          <GithubOutlined className="text-lg" onClick={() => window.open(hasNewVersion ? 'https://github.com/omegaee/my-fingerprint/releases' : 'https://github.com/omegaee/my-fingerprint')} />
        </Badge>
        <Typography.Text className="absolute right-0 bottom-0 text-xs font-mono font-bold">v{manifest.version}</Typography.Text>
      </section>

      <Divider style={{ margin: '8px 0' }} />

      <section className="flex items-stretch gap-2">
        {/* 白名单开关 */}
        <section className="flex-1 min-w-0 flex flex-col items-center gap-1">
          <Popconfirm
            disabled={domainMode !== 'sub'}
            title={t('tip.domain.remove-parent')}
            placement='bottom'
            onConfirm={switchSiteList}
            okText={t('g.confirm')}
            cancelText={t('g.cancel')}
            okType='danger'>
            <Button
              type={domainMode !== 'none' ? 'primary' : 'default'}
              danger={!hostname}
              className="font-mono font-bold truncate w-full"
              title={hostname ?? t('tip.tab.not-support')}
              onClick={domainMode !== 'sub' ? switchSiteList : undefined}>
              <span className="truncate block max-w-full">
                {hostname ?? t('tip.tab.not-support')}
              </span>
            </Button>
          </Popconfirm>
          <Typography.Text className="text-[13px]">{domainMode !== 'none' ? t(`label.${policyMode}.in`) : t(`label.${policyMode}.click-in`)}</Typography.Text>
        </section>

        {/* 插件开关 - 固定宽度 */}
        <section className="shrink-0 flex flex-col items-center gap-1">
          <Button
            type={isExtensionEnabled ? 'primary' : 'default'}
            className="font-bold truncate w-20"
            title={isExtensionEnabled ? t('g.enabled') : t('g.disabled')}
            disabled={!config || hasAllUrlsPermission === null || requestingAllUrls}
            loading={requestingAllUrls}
            onClick={switchEnable}>
            <span className="truncate">
              {isExtensionEnabled ? t('g.enabled') : t('g.disabled')}
            </span>
          </Button>
          <Typography.Text className="text-[13px]">{isExtensionEnabled ? t('e.enabled') : t('e.disabled')}</Typography.Text>
        </section>
      </section>

      <Divider style={{ margin: '8px 0 0 0' }} />

      <Tabs className="h-[450px] grow [&_.ant-tabs-tabpane]:animate-fadeIn"
        type="line" size='small' centered
        items={tabItems}
        tabBarStyle={{ marginBottom: '8px' }} />

    </Layout>
  )
}

export default Application
