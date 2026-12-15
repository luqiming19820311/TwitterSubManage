import { defineConfig } from 'wxt';

export default defineConfig({
  srcDir: 'src',
  modules: ['@wxt-dev/module-react'],
  manifest: {
    name: 'TwitterSubManage — X 订阅分组与备注',
    description: '在 X (Twitter) 网页端按自定义文件夹管理关注博主与个人备注，零写操作、本地优先。',
    version: '0.1.6',
    permissions: ['storage'],
    host_permissions: ['https://x.com/*', 'https://twitter.com/*'],
  },
});
